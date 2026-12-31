import base64
import hashlib
import os
from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlsplit
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import update

from app.models import Grant

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.skipif(os.getenv("ENVIRONMENT") != "test", reason="test only"),
]
callback = "https://chatgpt.com/connector_platform_oauth_redirect"
resource = "https://test/mcp"
verifier = "x" * 56
challenge = (
    base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
    .decode()
    .rstrip("=")
)


async def test_mcp(client):
    from app.main import app
    from app.mcp_server import install
    from app.oauth import SCOPES

    config = app.state.config
    config.mcp_issuer = "https://test"
    config.web_origin = "https://localhost"
    api = FastAPI()
    api.state = app.state
    server = install(api)
    async with (
        server.session_manager.run(),
        AsyncClient(transport=ASGITransport(app=api), base_url="https://test") as http,
    ):

        async def signup():
            r = await client.post(
                "auth/register",
                json={
                    "email": f"{uuid4()}@example.org",
                    "password": "synthetic test passphrase",
                },
            )
            return {"Authorization": "Bearer " + r.json()["access_token"]}

        first, second = await signup(), await signup()
        assert (await http.post("/mcp")).status_code == 401
        assert (await http.post("/mcp", headers=first)).status_code == 401
        assert (await http.get("/.well-known/oauth-protected-resource/mcp")).json()[
            "resource"
        ] == resource
        meta = (await http.get("/.well-known/oauth-authorization-server")).json()
        assert meta["code_challenge_methods_supported"] == ["S256"]
        reg = {
            "redirect_uris": [callback],
            "token_endpoint_auth_method": "none",
            "scope": " ".join(SCOPES),
        }
        assert (
            await http.post(
                "/register", json={**reg, "redirect_uris": ["https://evil.invalid"]}
            )
        ).status_code == 400
        registered = await http.post("/register", json=reg)
        assert registered.status_code == 201, registered.text
        cid = registered.json()["client_id"]

        async def consent(owner, scope, allow=True, selected=None):
            params = {
                "client_id": cid,
                "resource": resource,
                "response_type": "code",
                "redirect_uri": callback,
                "scope": scope,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "state": "original",
            }
            auth = await http.get("/authorize", params=params)
            assert "#connect=" in auth.headers.get("location", ""), auth.headers
            flow = auth.headers["location"].split("#connect=")[1]
            body = {"flow": flow, "allow": allow, "scopes": scope.split()}
            if selected is not None:
                preview = await client.post(
                    "connections/preview", headers=owner, json={"flow": flow}
                )
                assert preview.json()["scopes"] == scope.split()
                for invalid in [[], ["tasks:write"], ["unknown:read"]]:
                    assert (
                        await client.post(
                            "connections/consent",
                            headers=owner,
                            json={**body, "scopes": invalid},
                        )
                    ).status_code == 400
                body["scopes"] = selected
            decision = await client.post(
                "connections/consent", headers=owner, json=body
            )
            assert decision.status_code == 200, decision.text
            assert (
                await client.post("connections/consent", headers=owner, json=body)
            ).status_code == 400
            result = parse_qs(urlsplit(decision.json()["redirect"]).query)
            assert result["state"] == ["original"] and result["iss"] == [meta["issuer"]]
            if not allow:
                assert result["error"] == ["access_denied"] and "code" not in result
                return None
            return {
                "client_id": cid,
                "code": result["code"][0],
                "code_verifier": verifier,
                "redirect_uri": callback,
                "grant_type": "authorization_code",
                "resource": resource,
            }

        await consent(first, "tasks:read", False)
        form = await consent(first, " ".join(SCOPES), selected=["tasks:read"])
        for change in [
            {"resource": "https://wrong.invalid/mcp"},
            {"code_verifier": "z" * 56},
        ]:
            assert (
                await http.post("/token", data={**form, **change})
            ).status_code == 400

        async def exchange(form):
            result = await http.post("/token", data=form)
            assert result.status_code == 200, result.text
            assert (await http.post("/token", data=form)).status_code == 400
            return result.json()

        readonly = await exchange(form)

        async def rpc(token, name=None, args=None):
            payload = {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/list" if not name else "tools/call",
            }
            if name:
                payload["params"] = {"name": name, "arguments": args}
            return await http.post(
                "/mcp",
                headers={
                    "Authorization": "Bearer " + token["access_token"],
                    "Accept": "application/json, text/event-stream",
                },
                json=payload,
            )

        async def call(token, name, args, error=False):
            res = await rpc(token, name, args)
            assert res.status_code == 200, res.text
            result = res.json()["result"]
            assert result.get("isError", False) == error, result
            return str(result["content"])

        assert "list_tasks" in (await rpc(readonly)).text
        create = {
            "idempotency_key": "roadmap",
            "batch": {
                "tasks": [{"title": "Example task", "subtasks": [{"title": "Step"}]}]
            },
        }
        await call(readonly, "create_tasks", create, True)
        token = await exchange(await consent(first, " ".join(SCOPES)))
        other = await exchange(await consent(second, " ".join(SCOPES)))
        note = {
            "title": "Study journal",
            "text": "Keep this",
            "idempotency_key": "note-one",
        }
        await call(readonly, "list_notes", {}, True)
        await call(readonly, "create_note", note, True)
        created_note = await call(token, "create_note", note)
        assert created_note == await call(token, "create_note", note)
        assert "Study journal" in await call(
            token, "list_notes", {"query": "Keep this"}
        )
        assert "Study journal" not in await call(other, "list_notes", {})
        pages = (await client.get("sync/pull?pages=true", headers=first)).json()[
            "changes"
        ]
        page = next(c["data"] for c in pages if c["entity"] == "pages")
        target = {"page_id": page["id"]}
        await call(other, "get_note", target, True)
        await call(other, "create_note", {**note, "parent_id": page["id"]}, True)
        patch = {**target, "append": "Next step", "version": page["version"]}
        await call(token, "update_note", patch)
        await call(token, "update_note", patch, True)
        assert "Next step" in await call(token, "get_note", target)
        result = await call(token, "create_tasks", create)
        assert result == await call(token, "create_tasks", create)
        tasks = (await client.get("tasks", headers=first)).json()
        assert len(tasks) == 1 and tasks[0]["subtasks"][0]["title"] == "Step"
        task_id = tasks[0]["id"]
        new_list = {"name": "Study", "idempotency_key": "study-list"}
        await call(readonly, "create_task_list", new_list, True)
        created = await call(token, "create_task_list", new_list)
        assert created == await call(token, "create_task_list", new_list)
        assert "Study" in await call(token, "list_task_lists", {})
        lists = (await client.get("lists", headers=first)).json()
        list_id = next(item["id"] for item in lists if item["name"] == "Study")
        rename = {"list_id": list_id, "changes": {"name": "Study plan"}}
        await call(other, "update_task_list", rename, True)
        await call(token, "update_task_list", rename)
        await call(
            token, "update_task", {"task_id": task_id, "changes": {"list_id": list_id}}
        )
        await call(
            token,
            "create_subtask",
            {
                "task_id": task_id,
                "subtask": {"title": "Check"},
                "idempotency_key": "check-step",
            },
        )
        await call(
            token,
            "update_subtask",
            {"subtask_id": tasks[0]["subtasks"][0]["id"], "changes": {"done": True}},
        )
        assert "Example task" not in await call(other, "list_tasks", {})
        await call(other, "complete_task", {"task_id": task_id}, True)
        await call(
            token, "update_task", {"task_id": task_id, "changes": {"title": "Changed"}}
        )
        await call(token, "complete_task", {"task_id": task_id})
        assert "Changed" in await call(token, "list_tasks", {"include_completed": True})
        await call(readonly, "list_habits", {}, True)
        await call(
            token, "reschedule_task", {"task_id": task_id, "due_date": "2030-05-05"}
        )
        assert "Changed" in await call(
            token, "schedule", {"start": "2030-05-05", "end": "2030-05-06"}
        )
        await call(
            token,
            "create_habit",
            {"habit": {"name": "Walk"}, "idempotency_key": "daily"},
        )
        habit_id = (await client.get("habits", headers=first)).json()[0]["id"]
        await call(
            token, "log_habit", {"habit_id": habit_id, "day": "2026-01-03", "value": 1}
        )
        assert "Walk" in await call(token, "list_habits", {})
        assert "Walk" not in await call(other, "list_habits", {})
        assert "overdue" in await call(token, "productivity_summary", {})
        await call(
            token,
            "update_habit",
            {"habit_id": habit_id, "changes": {"type": "timer", "target": 30}},
        )
        log = {"habit_id": habit_id, "day": "2026-01-04", "value": 15}
        await call(token, "log_habit", log)
        await call(token, "log_habit", log)
        entries = (await client.get("habits", headers=first)).json()[0]["entries"]
        assert [e["value"] for e in entries if e["entry_date"] == log["day"]] == [15]
        progress = {
            "habit_id": habit_id,
            "day": log["day"],
            "amount": 90,
            "unit": "seconds",
            "idempotency_key": "session1",
        }
        await call(token, "add_habit_progress", progress)
        await call(token, "add_habit_progress", progress)
        await call(token, "add_habit_progress", {**progress, "amount": 15}, True)
        await call(token, "complete_habit", {"habit_id": habit_id, "day": "2026-01-05"})
        entries = (await client.get("habits", headers=first)).json()[0]["entries"]
        totals = {e["entry_date"]: e["value"] for e in entries}
        assert totals[log["day"]] == 16.5 and totals["2026-01-05"] == 30
        timer_path = "timers/" + habit_id

        def command(action, version):
            return {"action": action, "version": version, "timezone": "Asia/Kolkata"}

        args = {"habit_id": habit_id, "command": command("start", 0)}
        await call(readonly, "control_timer", args, True)
        await call(other, "control_timer", args, True)
        response = (await rpc(token, "control_timer", args)).json()["result"]
        assert "structuredContent" in response, response
        started = response["structuredContent"]
        assert started["state"] == "running" and started["version"] == 1
        assert (await client.get("timers", headers=second)).json() == []
        assert (
            await client.post(timer_path, headers=second, json=command("pause", 1))
        ).status_code == 404
        assert (await client.get("timers", headers=first)).json()[0][
            "state"
        ] == "running"
        paused = (
            await client.post(timer_path, headers=first, json=command("pause", 1))
        ).json()
        assert paused["elapsed_ms"] > 0 and paused["state"] == "paused"
        assert (
            await client.post(timer_path, headers=first, json=command("finish", 1))
        ).status_code == 409
        read = (await rpc(token, "show_timer", {"habit_id": habit_id})).json()[
            "result"
        ]["structuredContent"]
        assert read["elapsed_ms"] == paused["elapsed_ms"]
        await call(token, "control_timer", {**args, "command": command("resume", 2)})
        done = (
            await client.post(timer_path, headers=first, json=command("finish", 3))
        ).json()
        assert done["state"] == "finished" and done["elapsed_ms"] > paused["elapsed_ms"]
        assert (
            await client.post(timer_path, headers=first, json=command("finish", 3))
        ).status_code == 409
        saved = (await client.get("habits", headers=first)).json()[0]["entries"]
        assert [e["value"] for e in saved if e["entry_date"] == done["day"]] == [
            pytest.approx(done["elapsed_ms"] / 60000)
        ]
        refresh = {
            "client_id": cid,
            "grant_type": "refresh_token",
            "refresh_token": token["refresh_token"],
            "resource": resource,
        }
        fresh = await exchange(refresh)
        assert (await rpc(token)).status_code == 401
        assert (await rpc(fresh)).status_code == 200
        connections = (await client.get("connections", headers=first)).json()
        for row in connections:
            path = "connections/" + row["id"]
            if "lists:write" in row["scopes"]:
                selection = {"scopes": ["tasks:read"]}
                assert (
                    await client.patch(path, headers=second, json=selection)
                ).status_code == 404
                assert (
                    await client.patch(path, headers=first, json=selection)
                ).status_code == 200
                await call(fresh, "create_task_list", new_list, True)
                await call(fresh, "list_tasks", {})
                assert (
                    await client.patch(
                        path, headers=first, json={"scopes": list(SCOPES)}
                    )
                ).status_code == 400
            assert (await client.delete(path, headers=second)).status_code == 404
            assert (await client.delete(path, headers=first)).status_code == 204
        assert (await rpc(fresh)).status_code == 401
        async with app.state.sessions() as db:
            await db.execute(
                update(Grant)
                .where(Grant.client_id == UUID(cid))
                .values(access_until=datetime.now(UTC) - timedelta(seconds=60))
            )
            await db.commit()
        assert (await rpc(other)).status_code == 401
        revocable = await exchange(await consent(second, "tasks:read"))
        revoked = await http.post(
            "/revoke", data={"client_id": cid, "token": revocable["refresh_token"]}
        )
        assert revoked.status_code == 200
        assert (await rpc(revocable)).status_code == 401
