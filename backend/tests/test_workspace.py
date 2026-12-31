import os
from datetime import UTC, date, datetime, timedelta
from uuid import uuid4

import pytest

from app.services.calendar import local_today

pytestmark = [
    pytest.mark.asyncio,
    pytest.mark.skipif(os.getenv("ENVIRONMENT") != "test", reason="test database only"),
]


async def signed_in(client):
    response = await client.post(
        "auth/register",
        json={"email": f"{uuid4()}@example.org", "password": uuid4().hex},
    )
    assert response.status_code == 201
    client.headers["Authorization"] = "Bearer " + response.json()["access_token"]


async def create(client, path, **data):
    result = await client.post(path, json=data)
    assert result.status_code == 201, result.text
    return result.json()


async def test_task_tree(client):
    assert (await client.get("tasks")).status_code == 401
    await signed_in(client)
    group = await create(client, "lists", name="Learning", position=4)
    lists = "lists/" + group["id"]
    assert (await client.patch(lists, json={"name": "Study"})).json()["version"] == 2
    task = await create(
        client,
        "tasks",
        title="Lesson",
        list_id=group["id"],
        priority=3,
        due_date="2028-02-29",
        subtasks=[{"title": "A"}, {"title": "B"}],
    )
    assert task["start_time"] is None
    assert [s["position"] for s in task["subtasks"]] == [0, 1]
    path = "tasks/" + task["id"]
    completed = (await client.patch(path, json={"completed": True})).json()
    assert completed["completed_at"] and completed["priority"] == 3
    assert (await client.patch(path, json={"completed": False})).json()[
        "completed_at"
    ] is None
    children = path + "/subtasks"
    child = await create(client, children, title="C", position=2)
    sub = children + "/" + child["id"]
    assert (await client.patch(sub, json={"done": True})).json()["done"]
    assert (await client.get(sub)).json()["done"]
    assert (await client.delete(sub)).status_code == 204
    assert len((await client.get(children)).json()) == 2
    assert (await client.delete(lists)).status_code == 204
    assert (await client.get(path)).status_code == 404
    assert (
        await client.get(children + "/" + task["subtasks"][0]["id"])
    ).status_code == 404
    assert (await client.get("tasks")).json() == []


async def test_bulk_and_invalid(client):
    await signed_in(client)
    for data in [
        {"title": " "},
        {"title": "T", "priority": 4},
        {"title": "bad\x00value"},
        {"title": "T", "user_id": str(uuid4())},
        {"title": "T", "due_date": "2027-02-29"},
        {"title": "T", "timezone": "Mars/Olympus"},
        {"title": "T", "reminder_at": "2027-01-01T09:00:00"},
    ]:
        assert (await client.post("tasks", json=data)).status_code == 422
    key = {"Idempotency-Key": "batch-1"}
    body = {
        "tasks": [{"title": "Later", "position": 3}, {"title": "First", "position": 1}]
    }
    first = await client.post("tasks/bulk", json=body, headers=key)
    assert first.status_code == 201
    assert (
        await client.post("tasks/bulk", json=body, headers=key)
    ).json() == first.json()
    assert (
        await client.post("tasks", json={"title": "Other"}, headers=key)
    ).status_code == 409
    assert (
        await client.post(
            "tasks/bulk",
            json={"tasks": [{"title": "ok"}, {"title": "bad", "end_time": "09:00"}]},
        )
    ).status_code == 422
    assert [r["title"] for r in (await client.get("tasks")).json()] == [
        "First",
        "Later",
    ]
    path = "tasks/" + first.json()[0]["id"]
    for invalid in [{"title": None}, {"priority": -1}, {}, {"end_time": "17:00"}]:
        assert (await client.patch(path, json=invalid)).status_code == 422
    assert (await client.delete(path)).status_code == 204
    assert (await client.post("tasks/bulk", json=body, headers=key)).status_code == 409


async def test_ownership(client):
    await signed_in(client)
    group = await create(client, "lists", name="Private")
    task = await create(client, "tasks", title="Secret", subtasks=[{"title": "Hidden"}])
    habit = await create(client, "habits", name="Private")
    alert = {"task_id": task["id"], "reminder_at": "2028-03-01T01:00:00Z"}
    await create(client, "reminders", **alert)
    entries = "habits/" + habit["id"] + "/entries/2028-02-29"
    await client.put(entries, json={"value": 1})
    await signed_in(client)
    for path in ["tasks", "lists", "habits", "reminders"]:
        assert (await client.get(path)).json() == []
    for path, body in [
        ("lists/" + group["id"], {"name": "B"}),
        ("tasks/" + task["id"], {"title": "B"}),
        (
            "tasks/" + task["id"] + "/subtasks/" + task["subtasks"][0]["id"],
            {"done": True},
        ),
        ("habits/" + habit["id"], {"name": "B"}),
        ("reminders/" + task["id"], {"reminded": True}),
    ]:
        assert (await client.get(path)).status_code == 404
        assert (await client.patch(path, json=body)).status_code == 404
        assert (await client.delete(path)).status_code == 404
    assert (await client.put(entries, json={"value": 0})).status_code == 404
    assert (await client.post("reminders", json=alert)).status_code == 404
    assert (
        await client.post("tasks/" + task["id"] + "/subtasks", json={"title": "bad"})
    ).status_code == 404
    foreign = {"list_id": group["id"], "title": "bad"}
    assert (
        await client.post("tasks/bulk", json={"tasks": [{"title": "ok"}, foreign]})
    ).status_code == 404
    assert (await client.get("tasks")).json() == []
    own = await create(client, "tasks", title="Own")
    assert (await client.patch("tasks/" + own["id"], json=foreign)).status_code == 404


async def test_habit_history(client):
    await signed_in(client)
    habit = await create(client, "habits", name="Reading", type="count", target=2)
    path = "habits/" + habit["id"]
    assert (await client.patch(path, json={"unit": "pages"})).json()["unit"] == "pages"
    day = date(2028, 2, 29)
    url = path + "/entries/" + day.isoformat()
    value = (await client.put(url, json={"value": 2})).json()
    assert (await client.put(url, json={"value": 2})).json() == value
    assert (await client.put(url, json={"note": "done"})).json()["value"] == 2
    assert (await client.get(url)).json()["note"] == "done"
    assert (await client.delete(url)).status_code == 204
    assert (await client.get(url)).status_code == 404
    assert (await client.put(url, json={"value": 0})).json()["id"] == value["id"]
    assert (await client.put(url, json={"value": -1})).status_code == 422
    for offset in (1, 2, 4):
        d = datetime.now(UTC).date() - timedelta(days=offset)
        await client.put(path + "/entries/" + d.isoformat(), json={"value": 2})
    result = (await client.get(path + "/streaks?timezone=UTC")).json()
    assert result["current"] == result["longest"] == 2
    assert result["total"] == 3
    assert (await client.get(path + "/streaks?timezone=Invalid")).status_code == 422
    assert (await client.delete(path)).status_code == 204
    assert (await client.get(url)).status_code == 404


async def test_reminders_and_zones(client):
    instant = datetime(2028, 3, 1, 0, 10, tzinfo=UTC)
    assert local_today("America/Los_Angeles", instant) == date(2028, 2, 29)
    assert local_today("Asia/Kolkata", instant) == date(2028, 3, 1)
    await signed_in(client)
    task = await create(
        client,
        "tasks",
        title="Alarm",
        timezone="America/New_York",
        start_time="23:30",
        end_time="00:15",
    )
    data = {"task_id": task["id"], "reminder_at": "2028-02-29T19:10:00-05:00"}
    alert = await create(client, "reminders", **data)
    path = "reminders/" + alert["id"]
    assert (
        datetime.fromisoformat((await client.get(path)).json()["reminder_at"])
        == instant
    )
    assert (await client.post("reminders", json=data)).status_code == 409
    assert (await client.patch(path, json={"reminded": True})).json()["reminded"]
    assert not (
        await client.patch(path, json={"reminder_at": "2028-03-02T00:00Z"})
    ).json()["reminded"]
    assert (await client.delete(path)).status_code == 204
    assert (await client.get(path)).status_code == 404
    assert (await client.get("tasks/" + task["id"])).json()["reminder_at"] is None


@pytest.mark.asyncio
@pytest.mark.skipif(os.getenv("ENVIRONMENT") != "test", reason="test database only")
async def test_workspace_test_guard(client, monkeypatch):
    from app.main import app

    monkeypatch.setattr(app.state.config, "environment", "development")
    response = await client.post(
        "tasks", headers={"X-Taskly-Test": "1"}, json={"title": "test"}
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "test_mode_disabled"
