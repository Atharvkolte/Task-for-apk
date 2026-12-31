"""Run explicitly against Taskly staging only. Creates a synthetic user and seven tasks."""

import base64
import hashlib
import secrets
import uuid
from urllib.parse import parse_qs, urlsplit

import httpx

api = "https://taskly-api-staging-spy18.onrender.com"
web = "https://taskly-staging-spy18.vercel.app"
callback = "https://chatgpt.com/connector_platform_oauth_redirect"
resource = api + "/mcp"


def check(res, status=200):
    if res.status_code != status:
        raise RuntimeError(
            (res.request.url.path, res.status_code, res.headers.get("content-type"))
        )
    return res


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    with httpx.Client(timeout=70, follow_redirects=False) as c:

        def get(url):
            return check(c.get(url)).json()

        assert get(api + "/health") == get(web + "/health") == {"status": "ok"}
        assert "frame-ancestors" in check(c.get(web + "/app/profile")).headers.get(
            "content-security-policy", ""
        )
        meta = get(api + "/.well-known/oauth-authorization-server")
        scopes = "tasks:read tasks:write"
        assert (
            get(api + "/.well-known/oauth-protected-resource/mcp")["resource"]
            == resource
        )
        assert (
            "resource_metadata"
            in check(c.post(resource), 401).headers["www-authenticate"]
        )
        print("PASS health, profile headers, metadata and bearer challenge", flush=True)
        cid = check(
            c.post(
                api + "/register",
                json={
                    "redirect_uris": [callback],
                    "scope": scopes,
                    "token_endpoint_auth_method": "none",
                },
            ),
            201,
        ).json()["client_id"]
        verifier = secrets.token_urlsafe(48)
        challenge = (
            base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .decode()
            .rstrip("=")
        )

        def start():
            state = secrets.token_urlsafe()
            params = {
                "client_id": cid,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "redirect_uri": callback,
                "resource": resource,
                "response_type": "code",
                "state": state,
                "scope": scopes,
            }
            dest = check(c.get(api + "/authorize", params=params), 302).headers[
                "location"
            ]
            assert dest.startswith(web + "/app/profile#connect=")
            return state, dest.split("#connect=")[1]

        state, flow = start()
        print("PASS public registration, PKCE start", flush=True)
        headers = {"Origin": web, "X-Taskly-Client": "web"}
        url = web + "/api/v1/"
        account = {
            "email": f"phase13-{uuid.uuid4()}@example.org",
            "password": secrets.token_urlsafe(),
        }
        token = check(
            c.post(url + "auth/register", headers=headers, json=account), 201
        ).json()["access_token"]
        auth = {"Authorization": "Bearer " + token}

        def decision(flow, allow):
            assert (
                len(
                    check(
                        c.post(
                            url + "connections/preview",
                            headers=auth,
                            json={"flow": flow},
                        )
                    ).json()["permissions"]
                )
                == 2
            )
            target = check(
                c.post(
                    url + "connections/consent",
                    headers=auth,
                    json={"flow": flow, "allow": allow, "scopes": scopes.split()},
                )
            ).json()["redirect"]
            assert target.startswith(callback + "?")
            return parse_qs(urlsplit(target).query)

        try:
            assert decision(flow, False)["error"] == ["access_denied"]
            state, flow = start()
            res = decision(flow, True)
            assert res["state"] == [state] and res["iss"] == [meta["issuer"]]
            form = {
                "grant_type": "authorization_code",
                "resource": resource,
                "code_verifier": verifier,
                "code": res["code"][0],
                "client_id": cid,
                "redirect_uri": callback,
            }
            check(
                c.post(
                    api + "/token",
                    data={**form, "resource": "https://wrong.invalid/mcp"},
                ),
                400,
            )
            access = check(c.post(api + "/token", data=form)).json()["access_token"]
            check(c.post(api + "/token", data=form), 400)
            print(
                "PASS consent, denial, audience rejection and single-use code",
                flush=True,
            )

            def rpc(method, params=None, status=200, expect_error=False):
                r = check(
                    c.post(
                        resource,
                        headers={
                            "Accept": "application/json, text/event-stream",
                            "Authorization": "Bearer " + access,
                        },
                        json={
                            "jsonrpc": "2.0",
                            "method": method,
                            "id": 1,
                            "params": params or {},
                        },
                    ),
                    status,
                )
                if status == 200:
                    result = r.json()["result"]
                    assert bool(result.get("isError")) == expect_error
                    return result

            rpc(
                "initialize",
                {
                    "protocolVersion": "2025-06-18",
                    "capabilities": {},
                    "clientInfo": {"name": "Taskly staging checks", "version": "1"},
                },
            )
            names = [t["name"] for t in rpc("tools/list")["tools"]]
            print("PASS tools", names, flush=True)
            rpc(
                "tools/call",
                {"name": "list_habits", "arguments": {}},
                expect_error=True,
            )
            roadmap = [
                {
                    "title": f"Day {day} - {topic}",
                    "due_date": f"2030-01-0{day}",
                    "priority": 1 + (day - 1) % 3,
                    "subtasks": [
                        {"title": f"{step} {topic}", "position": i}
                        for i, step in enumerate(("Plan", "Review"))
                    ],
                }
                for day, topic in enumerate(
                    (
                        "Scope",
                        "Design",
                        "Prototype",
                        "Integration",
                        "Testing",
                        "Documentation",
                        "Release",
                    ),
                    1,
                )
            ]
            args = {
                "name": "create_tasks",
                "arguments": {
                    "batch": {"tasks": roadmap},
                    "idempotency_key": "phase13-roadmap",
                },
            }
            first = rpc("tools/call", args)
            second = rpc("tools/call", args)
            assert first == second
            tasks = check(c.get(url + "tasks", headers=auth)).json()
            assert len(tasks) == len({t["id"] for t in tasks}) == 7
            for task, expected in zip(
                sorted(tasks, key=lambda t: t["due_date"]), roadmap, strict=True
            ):
                for field in ("title", "due_date", "priority"):
                    assert task[field] == expected[field]
                assert sorted(s["title"] for s in task["subtasks"]) == sorted(
                    s["title"] for s in expected["subtasks"]
                )
            print(
                "PASS task-only access, seven dates, priorities, 14 subtasks and replay",
                flush=True,
            )
        finally:
            for row in check(c.get(url + "connections", headers=auth)).json():
                check(c.delete(url + "connections/" + row["id"], headers=auth), 204)
            check(c.post(url + "auth/logout", headers=headers), 204)
        rpc("tools/list", status=401)
        print("PASS disconnect and sign out")
