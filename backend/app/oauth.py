"""MCP SDK authorization provider. Store digests of one-use flow handles and credentials."""

import re
import secrets
from datetime import UTC, datetime, timedelta
from urllib.parse import urlencode
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request
from mcp.server.auth.provider import (
    AccessToken,
    AuthorizationCode,
    AuthorizeError,
    RefreshToken,
    RegistrationError,
    TokenError,
)
from mcp.shared.auth import OAuthClientInformationFull, OAuthToken
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import select

from app.api.v1.account import Account
from app.api.v1.auth import Database
from app.auth.tokens import digest
from app.models import Grant, OAuthClient, User

router = APIRouter(prefix="/api/v1/connections")
SCOPES = {
    "notes:read": "Read note titles, content and page hierarchy, excluding attachment files",
    "notes:write": "Create, rename and append to note pages",
    "habits:read": "Read habits, timers, entries and streaks",
    "habits:write": "Create habits, control timers and log check-ins, counts and minutes",
    "habits:edit": "Edit habit names, goals, units and settings",
    "lists:write": "Create, rename and reorder task lists",
    "tasks:read": "Read your lists, tasks and schedules",
    "tasks:write": "Create, edit and complete tasks and subtasks, including reminders",
}
ACCESS_SECONDS = 600


def now():
    return datetime.now(UTC)


def secret():
    return secrets.token_urlsafe(32)


def live(resource):
    return select(Grant).where(
        Grant.resource == resource, Grant.expires > now(), Grant.deleted_at.is_(None)
    )


class Provider:
    def __init__(self, app):
        self.app = app
        self.config = app.state.config
        self.resource = self.config.mcp_issuer + "/mcp"

    def session(self):
        return self.app.state.sessions()

    async def register_client(self, client_info):
        if [str(uri) for uri in client_info.redirect_uris or []] != [
            self.config.chatgpt_redirect
        ]:
            raise RegistrationError(
                "invalid_redirect_uri",
                "Only the configured ChatGPT callback is allowed",
            )
        if client_info.token_endpoint_auth_method != "none":
            raise RegistrationError(
                "invalid_client_metadata", "Use a public PKCE client"
            )
        async with self.session() as db:
            db.add(
                OAuthClient(
                    id=UUID(client_info.client_id),
                    scope=client_info.scope or "tasks:read",
                    redirect=self.config.chatgpt_redirect,
                )
            )
            await db.commit()

    async def get_client(self, client_id):
        try:
            key = UUID(client_id)
        except (ValueError, TypeError, AttributeError):
            return None
        async with self.session() as db:
            row = await db.get(OAuthClient, key)
            if (
                row
                and not row.deleted_at
                and row.redirect == self.config.chatgpt_redirect
            ):
                return OAuthClientInformationFull(
                    client_id=str(row.id),
                    client_name="ChatGPT",
                    scope=row.scope,
                    redirect_uris=[row.redirect],
                    token_endpoint_auth_method="none",
                )
        return None

    async def authorize(self, client, params):
        scopes = params.scopes or ["tasks:read"]
        if not set(scopes) <= SCOPES.keys() or not set(scopes) <= set(
            client.scope.split()
        ):
            raise AuthorizeError("invalid_scope")
        if (
            params.resource != self.resource
            or not params.redirect_uri_provided_explicitly
            or not params.state
            or len(params.state) > 2048
            or not re.fullmatch(r"[A-Za-z0-9_-]{43}", params.code_challenge)
        ):
            raise AuthorizeError(
                "invalid_request",
                "Expected state, redirect_uri, S256 and the Taskly MCP resource",
            )
        nonce = secret()
        async with self.session() as db:
            db.add(
                Grant(
                    client_id=UUID(client.client_id),
                    resource=self.resource,
                    scope=" ".join(dict.fromkeys(scopes)),
                    challenge=params.code_challenge,
                    state=params.state,
                    flow=digest(nonce),
                    expires=now() + timedelta(minutes=10),
                )
            )
            await db.commit()
        return self.config.web_origin + "/app/profile#connect=" + nonce

    async def lookup(self, column, token, client=None):
        if not token or len(token) > 128:
            return None
        async with self.session() as db:
            stmt = (
                live(self.resource)
                .join(User)
                .where(User.deleted_at.is_(None), column == digest(token))
            )
            if client:
                stmt = stmt.where(Grant.client_id == UUID(client.client_id))
            return await db.scalar(stmt)

    async def load_authorization_code(self, client, authorization_code):
        row = await self.lookup(Grant.code, authorization_code, client)
        if row:
            return AuthorizationCode(
                code=authorization_code,
                client_id=client.client_id,
                subject=str(row.user_id),
                scopes=row.scope.split(),
                expires_at=row.expires.timestamp(),
                resource=row.resource,
                code_challenge=row.challenge,
                redirect_uri=self.config.chatgpt_redirect,
                redirect_uri_provided_explicitly=True,
            )
        return None

    async def exchange_authorization_code(self, client, authorization_code):
        return await self.issue(
            client, Grant.code, authorization_code.code, authorization_code.scopes
        )

    async def load_refresh_token(self, client, refresh_token):
        row = await self.lookup(Grant.refresh, refresh_token, client)
        if row:
            return RefreshToken(
                token=refresh_token,
                subject=str(row.user_id),
                client_id=client.client_id,
                scopes=row.scope.split(),
                expires_at=int(row.expires.timestamp()),
                resource=row.resource,
            )
        return None

    async def exchange_refresh_token(self, client, refresh_token, scopes):
        return await self.issue(client, Grant.refresh, refresh_token.token, scopes)

    async def issue(self, client, column, token, scopes):
        async with self.session() as db:
            # The SDK validates PKCE before exchange. Recheck and consume under one lock.
            row = await db.scalar(
                live(self.resource)
                .where(
                    column == digest(token), Grant.client_id == UUID(client.client_id)
                )
                .with_for_update()
            )
            if not row or not scopes or not set(scopes) <= set(row.scope.split()):
                raise TokenError("invalid_grant")
            if row.code:
                row.expires = now() + timedelta(days=30)
            row.code = None
            row.scope = " ".join(scopes)
            access, refresh = secret(), secret()
            row.access = digest(access)
            row.refresh = digest(refresh)
            row.access_until = min(
                now() + timedelta(seconds=ACCESS_SECONDS), row.expires
            )
            await db.commit()
            return OAuthToken(
                access_token=access,
                refresh_token=refresh,
                scope=row.scope,
                expires_in=max(0, round((row.access_until - now()).total_seconds())),
            )

    async def load_access_token(self, token):
        row = await self.lookup(Grant.access, token)
        if row and row.access_until > now() and set(row.scope.split()) <= SCOPES.keys():
            return AccessToken(
                token=token,
                subject=str(row.user_id),
                client_id=str(row.client_id),
                resource=row.resource,
                expires_at=int(row.access_until.timestamp()),
                scopes=row.scope.split(),
            )
        return None

    async def revoke_token(self, token):
        async with self.session() as db:
            hashed = digest(token.token)
            row = await db.scalar(
                live(self.resource)
                .where(
                    Grant.client_id == UUID(token.client_id),
                    (Grant.access == hashed) | (Grant.refresh == hashed),
                )
                .with_for_update()
            )
            if row:
                row.deleted_at = now()
                await db.commit()


class Flow(BaseModel):
    flow: str = Field(pattern=r"^[a-zA-Z0-9_-]{43}$")


class Decision(Flow):
    allow: StrictBool
    scopes: list[str] = Field(default_factory=list)


class Selection(BaseModel):
    scopes: list[str]


def permissions(row):
    scopes = row.scope.split()
    return {"scopes": scopes, "permissions": [SCOPES[s] for s in scopes]}


def narrow(row, selected):
    available = row.scope.split()
    requested = set(selected)
    if not requested or not requested <= set(available):
        raise HTTPException(400, "Choose only requested permissions")
    for scope in requested:
        required = (
            "tasks:read" if scope == "lists:write" else scope.split(":")[0] + ":read"
        )
        if required not in requested:
            raise HTTPException(400, "Read access required")
    row.scope = " ".join(s for s in available if s in requested)


async def pending(body, db, config):
    if not config.mcp_issuer:
        raise HTTPException(404)
    row = await db.scalar(
        live(config.mcp_issuer + "/mcp")
        .join(OAuthClient)
        .where(
            Grant.flow == digest(body.flow),
            Grant.user_id.is_(None),
            OAuthClient.redirect == config.chatgpt_redirect,
        )
        .with_for_update(of=Grant)
    )
    if not row:
        raise HTTPException(400)
    return row


@router.post("/preview")
async def preview(body: Flow, request: Request, user: Account, db: Database):
    row = await pending(body, db, request.app.state.config)
    return permissions(row)


@router.post("/consent")
async def consent(body: Decision, request: Request, user: Account, db: Database):
    config = request.app.state.config
    row = await pending(body, db, config)
    params = {"state": row.state, "iss": config.mcp_issuer + "/"}
    row.flow = row.state = None
    if body.allow:
        narrow(row, body.scopes)
        params["code"] = secret()
        row.code = digest(params["code"])
        row.user_id = user.id
        row.expires = now() + timedelta(seconds=90)
    else:
        row.deleted_at = now()
        params["error"] = "access_denied"
    await db.commit()
    return {"redirect": config.chatgpt_redirect + "?" + urlencode(params)}


@router.get("")
async def connections(user: Account, db: Database):
    rows = await db.scalars(
        select(Grant).where(
            Grant.user_id == user.id, Grant.deleted_at.is_(None), Grant.expires > now()
        )
    )
    return [
        {
            "id": row.id,
            **permissions(row),
            "expires": row.expires,
        }
        for row in rows
    ]


@router.patch("/{identifier}")
async def reduce_permissions(
    identifier: UUID, body: Selection, user: Account, db: Database
):
    row = await db.scalar(
        select(Grant)
        .where(
            Grant.user_id == user.id,
            Grant.id == identifier,
            Grant.deleted_at.is_(None),
            Grant.expires > now(),
        )
        .with_for_update()
    )
    if not row:
        raise HTTPException(404)
    narrow(row, body.scopes)
    result = permissions(row)
    await db.commit()
    return result


@router.delete("/{identifier}", status_code=204)
async def disconnect(identifier: UUID, user: Account, db: Database):
    row = await db.scalar(
        select(Grant)
        .where(Grant.user_id == user.id, Grant.id == identifier)
        .with_for_update()
    )
    if not row:
        raise HTTPException(404)
    row.deleted_at = now()
    await db.commit()
