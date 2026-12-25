import os
from uuid import uuid4

import pytest

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.skipif(os.getenv("ENVIRONMENT") != "test", reason="test database only"),
]


async def login(client):
    r = await client.post(
        "auth/register",
        json={"email": f"{uuid4()}@example.org", "password": uuid4().hex},
    )
    client.headers["Authorization"] = "Bearer " + r.json()["access_token"]


def change(entity, payload, base=0, identifier=None):
    return {
        "operation_id": str(uuid4()),
        "entity": entity,
        "id": identifier or str(uuid4()),
        "base": base,
        "data": payload,
    }


async def push(client, *ops):
    r = await client.post("sync/push", json={"operations": ops})
    assert r.status_code == 200, r.text
    return r.json()["results"]


async def pull(client, cursor=0):
    r = await client.get("sync/pull", params={"cursor": cursor})
    assert r.status_code == 200, r.text
    return r.json()


async def test_sync_retry_conflicts_and_tombstone(client):
    await login(client)
    a = change("lists", {"name": "Home"})
    b = change(
        "tasks",
        {
            "title": "One",
            "list_id": a["id"],
            "subtasks": [{"id": str(uuid4()), "title": "Part"}],
        },
    )
    first = await push(client, a, b)
    assert [r["status"] for r in first] == ["ok", "ok"]
    assert await push(client, a, b) == first
    changed = {**b, "data": {"title": "Changed"}}
    assert (await push(client, changed))[0]["status"] == "invalid"
    snapshot = await pull(client)
    assert len(snapshot["changes"]) == 2
    assert not (await pull(client, snapshot["cursor"]))["changes"]
    path = "tasks/" + b["id"]
    assert (
        await client.post(path + "/subtasks", json={"title": "New"})
    ).status_code == 201
    delta = await pull(client, snapshot["cursor"])
    assert (
        len(delta["changes"]) == 1 and len(delta["changes"][0]["data"]["subtasks"]) == 2
    )
    stale = change("tasks", {"title": "Old"}, first[1]["version"], b["id"])
    assert (await push(client, stale))[0]["status"] == "conflict"
    delete = change("tasks", None, delta["changes"][0]["version"], b["id"])
    assert (await push(client, delete))[0]["status"] == "ok"
    assert (await pull(client, delta["cursor"]))["changes"][0]["data"] is None
    assert (await push(client, stale))[0]["status"] == "conflict"
    assert (await client.get(path)).status_code == 404
    assert (await pull(client, 99999999))["reset"]


async def test_sync_isolation(client):
    await login(client)
    a = change("lists", {"name": "Private"})
    await push(client, a)
    await login(client)
    assert not (await pull(client))["changes"]
    b = change("tasks", {"title": "Invalid", "list_id": a["id"]})
    assert (await push(client, b))[0]["status"] == "parent"
    assert (await push(client, a))[0]["status"] == "invalid"
    assert not (await pull(client))["changes"]


async def test_sync_versions_and_entries(client):
    await login(client)
    habit = change("habits", {"name": "Walk"})
    payload = {"habit_id": habit["id"], "entry_date": "2028-02-29", "value": 1}
    entry = change("entries", payload)
    result = await push(client, habit, entry)
    assert all(r["status"] == "ok" for r in result)
    update = change(
        "entries", {**payload, "note": "sunny"}, result[1]["version"], entry["id"]
    )
    assert (await push(client, update))[0]["status"] == "ok"
    assert (await push(client, change("entries", payload)))[0]["alternate"] == entry[
        "id"
    ]
    assert (
        await push(client, change("habits", None, result[0]["version"], habit["id"]))
    )[0]["status"] == "children"
    assert (await client.get("habits")).json()[0]["entries"][0]["note"] == "sunny"
