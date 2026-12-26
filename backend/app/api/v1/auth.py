from datetime import UTC, datetime
from hmac import compare_digest
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from pydantic import BaseModel, EmailStr, Field, SecretStr
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.auth.limits import throttle
from app.auth.tokens import SESSION_TTL, decode, digest, issue
from app.db.session import get_session
from app.models import LoginSession, User

router = APIRouter(prefix="/api/v1", tags=["authentication"])
passwords = PasswordHash.recommended()
dummy_hash = passwords.hash(str(uuid4()))
COOKIE = "__Host-taskly-refresh"


Database = Annotated[AsyncSession, Depends(get_session)]


class Credentials(BaseModel):
    email: EmailStr = Field(max_length=254)
    password: SecretStr = Field(min_length=15, max_length=128)


class Renewal(BaseModel):
    refresh_token: SecretStr | None = Field(default=None, max_length=2048)


def key(request):
    return request.app.state.config.jwt_secret_key.get_secret_value()


async def client(request: Request, db: Database):
    # A browser cannot set this custom header cross-origin without a CORS preflight.
    mode = request.headers.get("x-taskly-client")
    origin = request.headers.get("origin")
    if mode not in {"web", "android"}:
        raise HTTPException(403)
    if mode == "web" and origin not in request.app.state.config.allowed_origins:
        raise HTTPException(403)
    if mode == "android" and (
        origin not in (None, "https://localhost") or COOKIE in request.cookies
    ):
        raise HTTPException(403)
    action = request.url.path.rsplit("/", 1)[-1]
    await throttle(
        db,
        f"{action}:{request.client.host}",
        10 if action in {"login", "register"} else 60,
    )
    return mode


ClientMode = Annotated[str, Depends(client)]


def profile(user):
    return {
        "id": str(user.id),
        "email": user.email,
        "display_name": user.display_name,
        "email_verified": user.verified_at is not None,
        "reminders_enabled": user.reminders_enabled,
    }


async def grant(db, request, response, mode, user, session=None):
    if session is None:
        session = LoginSession(
            id=uuid4(), user_id=user.id, expires_at=datetime.now(UTC) + SESSION_TTL
        )
        db.add(session)
    refresh = issue(key(request), session, "refresh")
    session.refresh_digest = digest(refresh)
    await db.commit()
    result = {
        "user": profile(user),
        "access_token": issue(key(request), session, "access"),
        "token_type": "bearer",
    }
    if mode == "web":
        response.set_cookie(
            COOKIE,
            refresh,
            secure=True,
            httponly=True,
            samesite="strict",
            path="/",
            expires=session.expires_at,
        )
    else:
        result["refresh_token"] = refresh
    return result


@router.post("/auth/register", status_code=201)
async def register(
    body: Credentials,
    request: Request,
    response: Response,
    mode: ClientMode,
    db: Database,
):
    encoded = await run_in_threadpool(passwords.hash, body.password.get_secret_value())
    user = User(email=body.email.casefold(), password_hash=encoded)
    db.add(user)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409) from exc
    return await grant(db, request, response, mode, user)


@router.post("/auth/login")
async def login(
    body: Credentials,
    request: Request,
    response: Response,
    mode: ClientMode,
    db: Database,
):
    user = await db.scalar(
        select(User).where(
            User.email == body.email.casefold(), User.deleted_at.is_(None)
        )
    )
    valid = await run_in_threadpool(
        passwords.verify,
        body.password.get_secret_value(),
        user.password_hash if user else dummy_hash,
    )
    if not user or not valid:
        raise HTTPException(401)
    # A password reset or deletion during password verification invalidates login.
    before = user.password_hash
    await db.refresh(user, with_for_update=True)
    if user.deleted_at or before != user.password_hash:
        raise HTTPException(401)
    return await grant(db, request, response, mode, user)


async def resolve(db, request, token, kind):
    sid, uid = decode(key(request), token, kind)
    stmt = (
        select(LoginSession, User)
        .join(User)
        .where(
            LoginSession.id == sid,
            LoginSession.user_id == uid,
            LoginSession.revoked_at.is_(None),
            LoginSession.expires_at > datetime.now(UTC),
            User.deleted_at.is_(None),
        )
    )
    if kind == "refresh":
        stmt = stmt.with_for_update(of=LoginSession)
    row = (await db.execute(stmt)).one_or_none()
    if not row:
        raise HTTPException(401)
    session, user = row
    if kind == "refresh" and not compare_digest(session.refresh_digest, digest(token)):
        # A previously signed refresh token was replayed. Revoke its entire session.
        session.revoked_at = datetime.now(UTC)
        await db.commit()
        raise HTTPException(401)
    return session, user


async def renewal(
    request: Request,
    mode: ClientMode,
    db: Database,
    body: Renewal | None = None,
):
    if mode == "web":
        token = request.cookies.get(COOKIE)
    else:
        token = (
            body.refresh_token.get_secret_value()
            if body and body.refresh_token
            else None
        )
    if not token:
        raise HTTPException(401)
    return await resolve(db, request, token, "refresh")


@router.post("/auth/refresh")
async def refresh(
    request: Request,
    response: Response,
    mode: ClientMode,
    pair: Annotated[tuple[LoginSession, User], Depends(renewal)],
    db: Database,
):
    session, user = pair
    return await grant(db, request, response, mode, user, session)


@router.post("/auth/logout", status_code=204)
async def logout(
    response: Response,
    mode: ClientMode,
    pair: Annotated[tuple[LoginSession, User], Depends(renewal)],
    db: Database,
):
    session, _ = pair
    session.revoked_at = datetime.now(UTC)
    await db.commit()
    if mode == "web":
        response.delete_cookie(
            COOKIE, path="/", secure=True, httponly=True, samesite="strict"
        )


async def current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(HTTPBearer())],
    db: Database,
):
    _, user = await resolve(db, request, credentials.credentials, "access")
    return user


@router.get("/users/me")
async def me(user: Annotated[User, Depends(current_user)]):
    return profile(user)
