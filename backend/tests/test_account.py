import json
import os
from datetime import UTC, datetime, timedelta
from unittest.mock import Mock
from uuid import uuid4

import pytest
from pydantic import SecretStr
from sqlalchemy import update

from app.models import User

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.skipif(os.getenv("ENVIRONMENT") != "test", reason="test database only"),
]


async def test_account(client, monkeypatch):
    from app.api.v1 import account
    from app.main import app

    config = app.state.config
    config.resend_api_key = None
    unavailable = await client.post(
        "auth/forgot", json={"email": "missing@example.org"}
    )
    assert unavailable.status_code == 503
    sent = []
    monkeypatch.setattr(
        account,
        "send_link",
        lambda _, address, kind, token: sent.append((address, kind, token)),
    )
    config.resend_api_key = SecretStr("synthetic")
    config.mail_from = "test@example.org"
    config.web_origin = "https://test"
    data = {"email": f"{uuid4()}@example.org", "password": "a synthetic password"}

    async def login(action):
        result = await client.post("auth/" + action, json=data)
        return {"Authorization": "Bearer " + result.json()["access_token"]}

    first = await login("register")
    second = await login("login")
    prefs = {"display_name": "A test", "reminders_enabled": False}
    assert (await client.patch("users/me", headers=first, json=prefs)).json()[
        "display_name"
    ] == "A test"
    assert (await client.post("users/me/verify", headers=first)).status_code == 202
    token = {"token": sent[-1][2]}
    assert (
        await client.post("auth/reset", json={**token, "password": data["password"]})
    ).status_code == 400
    assert (await client.post("auth/verify", json=token)).status_code == 204
    assert (await client.post("auth/verify", json=token)).status_code == 400
    me = (await client.get("users/me", headers=first)).json()
    assert me["email_verified"] and not me["reminders_enabled"]
    updated = await client.patch(
        "users/me", headers=second, json={"display_name": "Renamed"}
    )
    assert not updated.json()["reminders_enabled"]
    assert (
        await client.post("auth/forgot", json={"email": "missing@example.org"})
    ).status_code == 202
    assert len(sent) == 1

    async def recover():
        res = await client.post("auth/forgot", json={"email": data["email"]})
        assert res.status_code == 202 and sent[-1][2] not in res.text
        return {"token": sent[-1][2], "password": "new password for testing"}

    expired = await recover()
    async with app.state.sessions() as db:
        await db.execute(
            update(User)
            .where(User.email == data["email"])
            .values(reset_until=datetime.now(UTC) - timedelta(seconds=1))
        )
        await db.commit()
    assert (await client.post("auth/reset", json=expired)).status_code == 400
    valid = await recover()
    assert (await client.post("auth/reset", json=valid)).status_code == 204
    assert (await client.post("auth/reset", json=valid)).status_code == 400
    for headers in (first, second):
        assert (await client.get("users/me", headers=headers)).status_code == 401
    assert (await client.post("auth/refresh")).status_code == 401
    assert (await client.post("auth/login", json=data)).status_code == 401
    data["password"] = valid["password"]
    third = await login("login")
    fourth = await login("login")
    assert (await client.post("users/me/revoke", headers=third)).status_code == 204
    assert (await client.get("users/me", headers=fourth)).status_code == 401
    final = await login("login")

    async def remove(password):
        return await client.request(
            "DELETE", "users/me", headers=final, json={"password": password}
        )

    assert (await remove("wrong")).status_code == 403
    assert (await remove(data["password"])).status_code == 204
    assert (await client.get("users/me", headers=final)).status_code == 401
    assert (await client.post("auth/login", json=data)).status_code == 401
    assert (await login("register")) != final


async def test_mail_transport(client, monkeypatch):
    from app.api.v1 import account
    from app.main import app

    config = app.state.config
    config.resend_api_key = SecretStr("mail-test")
    config.mail_from = "test@example.org"
    config.web_origin = "https://test"
    http = Mock()
    http.return_value.getresponse.return_value.status = 200
    monkeypatch.setattr(account, "HTTPSConnection", http)
    account.send_link(config, "customer@example.org", "reset", "one-time-value")
    http.assert_called_once_with("api.resend.com", timeout=12)
    call = http.return_value.request.call_args
    assert call.args == ("POST", "/emails")
    body = json.loads(call.kwargs["body"])
    assert body["to"] == ["customer@example.org"]
    assert "https://test/app/tasks#reset=one-time-value" in body["text"]
    assert "mail-test" not in body["text"]
