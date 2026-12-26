import json
import logging
import secrets
from datetime import UTC, datetime, timedelta
from http.client import HTTPException as MailError
from http.client import HTTPSConnection
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field, SecretStr
from sqlalchemy import select, update
from starlette.concurrency import run_in_threadpool

from app.api.v1.auth import ClientMode, Database, current_user, passwords, profile
from app.auth.limits import throttle
from app.auth.tokens import digest
from app.models import Grant, LoginSession, User

router = APIRouter(prefix="/api/v1", tags=["account"])
Account = Annotated[User, Depends(current_user)]


class Address(BaseModel):
    email: EmailStr = Field(max_length=254)


class Link(BaseModel):
    token: SecretStr = Field(min_length=43, max_length=128)


class Reset(Link):
    password: SecretStr = Field(min_length=15, max_length=128)


class Confirmation(BaseModel):
    password: SecretStr = Field(min_length=1, max_length=128)


class Preferences(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    reminders_enabled: bool | None = None


def send_link(config, address, action, token):
    subject = (
        "Reset your Taskly password"
        if action == "reset"
        else "Verify your Taskly email"
    )
    payload = {
        "from": config.mail_from,
        "to": [address],
        "subject": subject,
        "text": f"{subject} within 30 minutes.\n\n{config.web_origin}/app/tasks#{action}={token}\n\nIf you did not request this, ignore this email.",
    }
    connection = HTTPSConnection("api.resend.com", timeout=12)
    try:
        connection.request(
            "POST",
            "/emails",
            body=json.dumps(payload),
            headers={
                "Authorization": "Bearer " + config.resend_api_key.get_secret_value(),
                "Content-Type": "application/json",
                "User-Agent": "Taskly/1.0",
            },
        )
        if not 200 <= connection.getresponse().status < 300:
            raise MailError("Mail delivery declined")
    except (OSError, ValueError, MailError):
        logging.getLogger("uvicorn.error").error("account_email_delivery_failed")
    finally:
        connection.close()


async def queue_link(db, request, background, address, action):
    config = request.app.state.config
    if not (config.resend_api_key and config.mail_from and config.web_origin):
        raise HTTPException(503)
    await throttle(db, f"mail:{action}:{address}", 2)
    token = secrets.token_urlsafe(32)
    now = datetime.now(UTC)
    stmt = update(User).where(User.email == address, User.deleted_at.is_(None))
    if action == "verify":
        stmt = stmt.where(User.verified_at.is_(None))
    result = await db.scalar(
        stmt.values(
            {
                action + "_digest": digest(token),
                action + "_until": now + timedelta(minutes=30),
            }
        ).returning(User.id)
    )
    await db.commit()
    if result:
        background.add_task(send_link, config, address, action, token)


@router.post("/auth/forgot", status_code=202)
async def forgot(
    body: Address,
    mode: ClientMode,
    db: Database,
    request: Request,
    background: BackgroundTasks,
):
    await queue_link(db, request, background, body.email.casefold(), "reset")


@router.post("/users/me/verify", status_code=202)
async def verification(
    user: Account, db: Database, request: Request, background: BackgroundTasks
):
    await queue_link(db, request, background, user.email, "verify")


async def consume(db, body, action):
    user = await db.scalar(
        select(User)
        .where(
            getattr(User, action + "_digest") == digest(body.token.get_secret_value()),
            getattr(User, action + "_until") > datetime.now(UTC),
            User.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if not user:
        raise HTTPException(400)
    setattr(user, action + "_digest", None)
    setattr(user, action + "_until", None)
    return user


@router.post("/auth/verify", status_code=204)
async def verify(body: Link, mode: ClientMode, db: Database):
    user = await consume(db, body, "verify")
    user.verified_at = datetime.now(UTC)
    await db.commit()


async def revoke(db, user):
    await db.execute(
        update(Grant)
        .where(Grant.user_id == user.id, Grant.deleted_at.is_(None))
        .values(deleted_at=datetime.now(UTC))
    )
    await db.execute(
        update(LoginSession)
        .where(LoginSession.user_id == user.id, LoginSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )


@router.post("/auth/reset", status_code=204)
async def reset(body: Reset, mode: ClientMode, db: Database):
    user = await consume(db, body, "reset")
    user.password_hash = await run_in_threadpool(
        passwords.hash, body.password.get_secret_value()
    )
    user.verify_digest = user.verify_until = None
    user.verified_at = datetime.now(UTC)
    await revoke(db, user)
    await db.commit()


@router.patch("/users/me")
async def preferences(body: Preferences, user: Account, db: Database):
    await db.refresh(user, with_for_update=True)
    if user.deleted_at:
        raise HTTPException(401)
    if body.display_name is not None:
        user.display_name = body.display_name.strip() or None
    if body.reminders_enabled is not None:
        user.reminders_enabled = body.reminders_enabled
    await db.commit()
    return profile(user)


@router.post("/users/me/revoke", status_code=204)
async def sign_out_everywhere(user: Account, db: Database):
    await db.refresh(user, with_for_update=True)
    await revoke(db, user)
    await db.commit()


@router.delete("/users/me", status_code=204)
async def delete_account(body: Confirmation, user: Account, db: Database):
    await throttle(db, f"delete:{user.id}", 5)
    await db.refresh(user, with_for_update=True)
    if user.deleted_at or not await run_in_threadpool(
        passwords.verify, body.password.get_secret_value(), user.password_hash
    ):
        raise HTTPException(403)
    await revoke(db, user)
    user.deleted_at = datetime.now(UTC)
    user.email = f"{user.id}@deleted.invalid"
    user.password_hash = "disabled"
    user.display_name = user.reset_digest = user.verify_digest = None
    user.reset_until = user.verify_until = None
    await db.commit()
