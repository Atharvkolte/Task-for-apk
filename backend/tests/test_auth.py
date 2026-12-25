import os
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import jwt
import pytest

from app.core.config import settings

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.skipif(os.getenv("ENVIRONMENT") != "test", reason="test database only"),
]


def credentials():
    return {"email": f"{uuid4()}@example.com", "password": "my long test passphrase"}


async def me(client, token):
    return await client.get("users/me", headers={"Authorization": "Bearer " + token})


async def test_web(client):
    a, b = credentials(), credentials()
    assert (
        await client.post(
            "auth/register", json=a, headers={"Origin": "https://evil.invalid"}
        )
    ).status_code == 403
    assert (
        await client.post("auth/register", json={**a, "password": "short"})
    ).status_code == 422
    response = await client.post("auth/register", json=a)
    assert response.status_code == 201, response.text
    cookie = response.headers["set-cookie"]
    assert all(flag in cookie for flag in ("HttpOnly", "Secure", "SameSite=strict"))
    assert "refresh_token" not in response.json()
    access = response.json()["access_token"]
    assert (await me(client, access)).json()["email"] == a["email"]
    assert (await client.post("auth/register", json=a)).status_code == 409
    assert (
        await client.post("auth/login", json={**a, "password": "wrong long passphrase"})
    ).status_code == 401
    assert (
        await client.post("auth/refresh", headers={"X-Taskly-Client": ""})
    ).status_code == 403
    original = client.cookies.get("__Host-taskly-refresh")
    rotated = await client.post("auth/refresh")
    assert rotated.status_code == 200
    assert client.cookies.get("__Host-taskly-refresh") != original
    assert (await client.post("auth/logout")).status_code == 204
    assert not client.cookies
    assert (await me(client, access)).status_code == 401
    assert (await client.post("auth/refresh")).status_code == 401
    second = await client.post("auth/register", json=b)
    assert (await me(client, second.json()["access_token"])).json()["email"] == b[
        "email"
    ]
    assert (await client.post("auth/logout")).status_code == 204
    again = await client.post("auth/login", json=a)
    assert again.json()["user"] == response.json()["user"]
    assert (await me(client, second.json()["access_token"])).status_code == 401


async def test_native_replay_and_expiry(client):
    client.headers.update({"Origin": "https://localhost", "X-Taskly-Client": "android"})
    response = await client.post("auth/register", json=credentials())
    assert not client.cookies
    first = response.json()["refresh_token"]
    assert (await me(client, first)).status_code == 401
    key = settings().jwt_secret_key.get_secret_value()
    for field in ["access_token", "refresh_token"]:
        claims = jwt.decode(
            response.json()[field], key, algorithms=["HS256"], audience="taskly-api"
        )
        claims["exp"] = datetime.now(UTC) - timedelta(seconds=1)
        expired = jwt.encode(claims, key, algorithm="HS256")
        if field == "access_token":
            assert (await me(client, expired)).status_code == 401
        else:
            assert (
                await client.post("auth/refresh", json={"refresh_token": expired})
            ).status_code == 401
    second = (await client.post("auth/refresh", json={"refresh_token": first})).json()
    assert second["refresh_token"] != first
    for token in [first, second["refresh_token"]]:
        assert (
            await client.post("auth/refresh", json={"refresh_token": token})
        ).status_code == 401
    assert (await me(client, second["access_token"])).status_code == 401


async def test_rate_limit(client):
    for _ in range(10):
        assert (await client.post("auth/login", json={})).status_code == 422
    result = await client.post("auth/login", json=credentials())
    assert result.status_code == 429
    assert result.headers["retry-after"] == "60"
