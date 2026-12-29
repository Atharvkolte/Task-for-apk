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


async def test_note_pages(client):
    await login(client)
    page = change("pages", {"title": "Ideas", "body": "  Draft\n", "icon": "📚"})
    child = change("pages", {**page["data"], "parent_id": page["id"]})
    result, _ = await push(client, page, child)
    assert not (await pull(client))["changes"]
    response = await client.get("sync/pull?pages=true")
    rows = {r["id"]: r["data"] for r in response.json()["changes"]}
    assert rows[child["id"]]["parent_id"] == page["id"]
    assert rows[page["id"]]["body"] == "  Draft\n"
    delete = change("pages", None, result["version"], page["id"])
    assert (await push(client, delete))[0]["status"] == "ok"
    response = await client.get("sync/pull?pages=true")
    rows = {r["id"]: r["data"] for r in response.json()["changes"]}
    assert rows[page["id"]] is None and rows[child["id"]]


async def test_task_page_links(client):
    await login(client)
    page = change("pages", {"title": "Study", "body": "Keep me", "icon": "📚"})
    task = change("tasks", {"title": "Read", "note_page_id": page["id"]})
    _, saved = await push(client, page, task)
    assert saved["status"] == "ok"
    legacy = change(
        "tasks", {"title": "Read", "completed": True}, saved["version"], task["id"]
    )
    updated = (await push(client, legacy))[0]
    rows = (await pull(client))["changes"]
    assert rows[0]["data"]["note_page_id"] == page["id"]
    delete = change("tasks", None, updated["version"], task["id"])
    assert (await push(client, delete))[0]["status"] == "ok"
    rows = (await client.get("sync/pull?pages=true")).json()["changes"]
    assert next(r for r in rows if r["id"] == page["id"])["data"]["body"] == "Keep me"
    await login(client)
    foreign = change("tasks", task["data"])
    assert (await push(client, foreign))[0]["status"] == "parent"


async def test_trash_protects_linked_pages_and_restores_content(client):
    await login(client)
    page = change("pages", {"title": "Draft", "body": "Keep content", "icon": "📚"})
    task = change("tasks", {"title": "Read", "note_page_id": page["id"]})
    saved, linked = await push(client, page, task)
    trash = change(
        "pages",
        {**page["data"], "trash_id": str(uuid4())},
        saved["version"],
        page["id"],
    )
    assert (await push(client, trash))[0]["status"] == "children"
    purge = change("pages", None, saved["version"], page["id"])
    assert (await push(client, purge))[0]["status"] == "children"
    delete = change("tasks", None, linked["version"], task["id"])
    _, trashed = await push(client, delete, trash)
    assert trashed["status"] == "ok"
    assert (await push(client, change("tasks", task["data"])))[0]["status"] == "parent"
    restore = change(
        "pages", {**page["data"], "trash_id": None}, trashed["version"], page["id"]
    )
    assert (await push(client, restore))[0]["status"] == "ok"
    rows = (await client.get("sync/pull?pages=true")).json()["changes"]
    data = next(r for r in rows if r["id"] == page["id"])["data"]
    assert data["trash_id"] is None and data["body"] == "Keep content"
    stale = change("pages", None, trashed["version"], page["id"])
    assert (await push(client, stale))[0]["status"] == "conflict"


async def test_page_moves_favorites_and_cycles(client):
    await login(client)
    root = change("pages", {"title": "Study", "body": "", "icon": "📚"})
    child = change("pages", {**root["data"], "parent_id": root["id"]})
    other = change("pages", root["data"])
    saved, nested, _ = await push(client, root, child, other)
    cycle = change(
        "pages",
        {**root["data"], "parent_id": child["id"]},
        saved["version"],
        root["id"],
    )
    assert (await push(client, cycle))[0]["status"] == "invalid"
    move = change(
        "pages",
        {**child["data"], "parent_id": other["id"], "favorite": True, "position": 4},
        nested["version"],
        child["id"],
    )
    assert (await push(client, move))[0]["status"] == "ok"
    rows = (await client.get("sync/pull?pages=true")).json()["changes"]
    data = next(r for r in rows if r["id"] == child["id"])["data"]
    assert (
        data["parent_id"] == other["id"] and data["favorite"] and data["position"] == 4
    )


async def test_attachment_sized_note(client):
    await login(client)
    data = {"title": "Files", "icon": "📎", "body": "x" * 700000}
    page = change("pages", data)
    assert (await push(client, page))[0]["status"] == "ok"
    rows = (await client.get("sync/pull?pages=true")).json()["changes"]
    assert rows[0]["data"]["body"] == data["body"]
    oversized = change("pages", {**data, "body": "x" * 1000001})
    assert (await push(client, oversized))[0]["status"] == "invalid"
