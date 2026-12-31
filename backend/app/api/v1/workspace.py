from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.api.v1.auth import Database, current_user
from app.models import Habit, HabitEntry, Subtask, Task, TaskList, User
from app.schemas import workspace as schema
from app.services.calendar import local_today, streaks
from app.services.workspace import Workspace, record, reminder

router = APIRouter(prefix="/api/v1")


async def workspace(
    request: Request, user: Annotated[User, Depends(current_user)], db: Database
):
    service = Workspace(db, user.id)
    writing = request.method in {"POST", "PATCH", "PUT", "DELETE"}
    if writing:
        await service.lock()
    yield service
    if writing:
        await db.commit()


Store = Annotated[Workspace, Depends(workspace, scope="function")]
Key = Annotated[
    str | None,
    Header(
        alias="Idempotency-Key",
        min_length=1,
        max_length=128,
        pattern=r"^[a-zA-Z0-9._:-]+$",
    ),
]


@router.post("/tasks/bulk", status_code=201, tags=["tasks"])
async def bulk(body: schema.BulkTasks, store: Store, key: Key = None):
    rows = await store.create(Task, body.tasks, key, "tasks/bulk")
    return await store.render(Task, rows)


def resource(name, model, create_schema, patch_schema):
    routes = APIRouter(prefix="/" + name, tags=[name])

    @routes.get("")
    async def collection(store: Store):
        return await store.render(model, await store.rows(model))

    @routes.get("/{identifier}")
    async def detail(identifier: UUID, store: Store):
        row = await store.one(model, identifier)
        return (await store.render(model, [row]))[0]

    @routes.post("", status_code=201)
    async def create(body: create_schema, store: Store, key: Key = None):
        rows = await store.create(model, [body], key, name)
        return (await store.render(model, rows))[0]

    @routes.patch("/{identifier}")
    async def update(identifier: UUID, body: patch_schema, store: Store):
        row = await store.one(model, identifier)
        await store.patch(row, body)
        return (await store.render(model, [row]))[0]

    @routes.delete("/{identifier}", status_code=204)
    async def remove(identifier: UUID, store: Store):
        await store.remove(await store.one(model, identifier))

    router.include_router(routes)


resource("lists", TaskList, schema.ListInput, schema.ListPatch)
resource("tasks", Task, schema.TaskCreate, schema.TaskPatch)
resource("habits", Habit, schema.HabitInput, schema.HabitPatch)

children = APIRouter(prefix="/tasks/{task_id}/subtasks", tags=["subtasks"])


@children.get("")
async def list_children(task_id: UUID, store: Store):
    await store.one(Task, task_id)
    return [
        record(row) for row in await store.rows(Subtask, Subtask.task_id == task_id)
    ]


@children.post("", status_code=201)
async def add_child(
    task_id: UUID, body: schema.SubtaskInput, store: Store, key: Key = None
):
    rows = await store.create(Subtask, [body], key, "subtasks", parent=task_id)
    return record(rows[0])


async def child(task_id: UUID, subtask_id: UUID, store: Store):
    row = await store.one(Subtask, subtask_id)
    if row.task_id != task_id:
        raise HTTPException(404)
    return row


Child = Annotated[Subtask, Depends(child)]


@children.get("/{subtask_id}")
async def get_child(row: Child):
    return record(row)


@children.patch("/{subtask_id}")
async def patch_child(row: Child, body: schema.SubtaskPatch, store: Store):
    await store.patch(row, body)
    return record(row)


@children.delete("/{subtask_id}", status_code=204)
async def delete_child(row: Child, store: Store):
    await store.remove(row)


router.include_router(children)

history = APIRouter(prefix="/habits/{habit_id}", tags=["habit entries"])


@history.get("/entries")
async def entries(habit_id: UUID, store: Store):
    await store.one(Habit, habit_id)
    return [
        record(row)
        for row in await store.rows(HabitEntry, HabitEntry.habit_id == habit_id)
    ]


@history.get("/entries/{day}")
async def entry(habit_id: UUID, day: date, store: Store):
    return record(await store.entry(habit_id, day))


@history.put("/entries/{day}")
async def upsert_entry(
    habit_id: UUID, day: date, body: schema.EntryInput, store: Store
):
    return record(await store.entry(habit_id, day, body))


@history.delete("/entries/{day}", status_code=204)
async def remove_entry(habit_id: UUID, day: date, store: Store):
    await store.remove(await store.entry(habit_id, day))


@history.get("/streaks")
async def habit_streaks(habit_id: UUID, store: Store, timezone: schema.Zone = "UTC"):
    habit = await store.one(Habit, habit_id)
    return streaks(
        habit,
        await store.rows(HabitEntry, HabitEntry.habit_id == habit_id),
        local_today(timezone),
    )


router.include_router(history)

alerts = APIRouter(prefix="/reminders", tags=["reminders"])


@alerts.get("")
async def reminders(store: Store):
    return [
        reminder(row) for row in await store.rows(Task, Task.reminder_at.is_not(None))
    ]


@alerts.post("", status_code=201)
async def add_reminder(body: schema.ReminderCreate, store: Store, key: Key = None):
    rows = await store.create(Task, [body], key, "reminders")
    return reminder(rows[0])


async def scheduled(task_id: UUID, store: Store):
    row = await store.one(Task, task_id)
    if row.reminder_at is None:
        raise HTTPException(404)
    return row


Scheduled = Annotated[Task, Depends(scheduled)]


@alerts.get("/{task_id}")
async def get_reminder(row: Scheduled):
    return reminder(row)


@alerts.patch("/{task_id}")
async def patch_reminder(row: Scheduled, body: schema.ReminderPatch, store: Store):
    await store.patch(row, body)
    return reminder(row)


@alerts.delete("/{task_id}", status_code=204)
async def remove_reminder(row: Scheduled, store: Store):
    await store.patch(row, schema.TaskPatch(reminder_at=None))


router.include_router(alerts)
