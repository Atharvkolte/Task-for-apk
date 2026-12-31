from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import UUID, uuid4

import jwt
from fastapi import HTTPException

ACCESS_TTL = timedelta(minutes=10)
SESSION_TTL = timedelta(days=30)


def digest(value: str):
    return sha256(value.encode()).hexdigest()


def issue(key, session, kind):
    now = datetime.now(UTC)
    expiration = session.expires_at
    if kind == "access":
        expiration = min(now + ACCESS_TTL, expiration)
    return jwt.encode(
        {
            "iss": "taskly",
            "aud": "taskly-api",
            "sub": str(session.user_id),
            "sid": str(session.id),
            "jti": str(uuid4()),
            "kind": kind,
            "iat": now,
            "exp": expiration,
        },
        key,
        algorithm="HS256",
    )


def decode(key, token, kind):
    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=["HS256"],
            issuer="taskly",
            audience="taskly-api",
            options={"require": ["exp", "iat", "jti", "sid", "sub", "kind"]},
        )
        if claims["kind"] != kind:
            raise HTTPException(401)
        return UUID(claims["sid"]), UUID(claims["sub"])
    except (jwt.InvalidTokenError, ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(401) from exc
