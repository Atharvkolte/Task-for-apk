from datetime import date
from hashlib import sha256
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field, StrictBool, ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.models import (
    Habit,
    HabitEntry,
    NotePage,
    Subtask,
    SyncReceipt,
    Task,
    TaskList,
    changes,
)
from app.schemas.workspace import (
    EntryInput,
    HabitInput,
    ListInput,
    SubtaskInput,
    TaskInput,
)
from app.services.workspace import record


class Child(SubtaskInput):
    id: UUID


class TaskData(TaskInput):
    note_page_id: UUID | None = None
    subtasks: list[Child] = Field(default_factory=list, max_length=1000)


class EntryData(EntryInput):
    habit_id: UUID
    entry_date: date


class PageData(BaseModel, extra="forbid"):
    title: str = Field(max_length=300)
    icon: str = Field(max_length=32)
    body: str = Field(max_length=1000000)
    parent_id: UUID | None = None
    source_key: str | None = Field(default=None, max_length=240)
    trash_id: UUID | None = None
    favorite: StrictBool = False
    position: int = Field(default=0, ge=0, le=2147483647, strict=True)


MODELS = {
    "pages": (NotePage, PageData),
    "lists": (TaskList, ListInput),
    "tasks": (Task, TaskData),
    "habits": (Habit, HabitInput),
    "entries": (HabitEntry, EntryData),
}


async def pull_changes(store, cursor, pages=False):
    owner = changes.c.user_id == store.owner
    head = await store.db.scalar(select(func.max(changes.c.seq)).where(owner)) or 0
    reset = cursor == 0 or cursor > head or head - cursor > 50000
    stmt = select(changes).where(owner, changes.c.seq > (0 if reset else cursor))
    versions = {(r.entity, r.record_id): r.seq for r in await store.db.execute(stmt)}
    result = []
    for entity, (model, _) in MODELS.items():
        if model is NotePage and not pages:
            continue
        ids = [key for kind, key in versions if kind == entity]
        for start in range(0, len(ids), 1000):
            rows = (
                await store.db.scalars(
                    select(model).where(
                        model.user_id == store.owner,
                        model.id.in_(ids[start : start + 1000]),
                    )
                )
            ).all()
            data = (
                await store.render(model, rows)
                if model is Task
                else [record(row) for row in rows]
            )
            for row, item in zip(rows, data, strict=True):
                result.append(
                    {
                        "entity": entity,
                        "id": row.id,
                        "version": versions[entity, row.id],
                        "data": None if row.deleted_at else item,
                    }
                )
    return {"cursor": head, "reset": reset, "changes": result}


async def version(store, entity, identifier):
    return (
        await store.db.scalar(
            select(changes.c.seq).where(
                changes.c.user_id == store.owner,
                changes.c.entity == entity,
                changes.c.record_id == identifier,
            )
        )
        or 0
    )


async def set_children(store, task, children):
    existing = {
        row.id: row for row in await store.rows(Subtask, Subtask.task_id == task.id)
    }
    ids = {item["id"] for item in children}
    if len(ids) != len(children):
        raise HTTPException(422)
    for fields in children:
        child_id = fields.pop("id")
        child = existing.pop(child_id, None)
        if child is None:
            child = Subtask(id=child_id, user_id=store.owner, task_id=task.id)
            store.db.add(child)
        store.assign(child, fields)
    for removed in existing.values():
        await store.remove(removed)


async def apply_one(store, op):
    db = store.db
    fingerprint = sha256(op.model_dump_json().encode()).hexdigest()
    receipt = await db.scalar(
        select(SyncReceipt).where(
            SyncReceipt.user_id == store.owner,
            SyncReceipt.operation_id == op.operation_id,
        )
    )
    if receipt:
        if receipt.fingerprint != fingerprint:
            raise HTTPException(409)
        return receipt.result

    model, schema = MODELS[op.entity]
    current = await version(store, op.entity, op.id)
    row = await db.scalar(
        select(model).where(model.user_id == store.owner, model.id == op.id)
    )
    if current != op.base or (row is not None and row.deleted_at):
        return {"status": "conflict", "version": current}
    if op.data is None:
        if row is None:
            raise HTTPException(404)
        # Offline deletes are child-first. A new child from another device
        # must not be silently deleted by a stale parent operation.
        if model is TaskList and await store.rows(Task, Task.list_id == row.id):
            return {"status": "children"}
        if model is Habit and await store.rows(
            HabitEntry, HabitEntry.habit_id == row.id
        ):
            return {"status": "children"}
        if model is NotePage:
            if await store.rows(Task, Task.note_page_id == row.id):
                return {"status": "children"}
            # Retain a sync tombstone without the note or its embedded files.
            row.title = row.body = row.icon = ""
            row.parent_id = row.source_key = row.trash_id = None
        await store.remove(row)
    else:
        values = schema.model_validate(op.data).model_dump()
        if model is Task:
            if "note_page_id" not in op.data:
                # Clients predating task notes must preserve existing links.
                values.pop("note_page_id")
            elif values["note_page_id"] and (
                not row or row.note_page_id != values["note_page_id"]
            ):
                page = await store.one(NotePage, values["note_page_id"])
                if page.trash_id:
                    return {"status": "parent"}
        if model is NotePage:
            if "trash_id" not in op.data:
                values.pop("trash_id")
            elif values["trash_id"] and await store.rows(
                Task, Task.note_page_id == op.id
            ):
                # Another device may have linked the page since confirmation.
                return {"status": "children"}
            for key in ("favorite", "position", "source_key"):
                if key not in op.data:
                    values.pop(key)
            parent = values["parent_id"]
            if parent and (not row or row.parent_id != parent):
                # Check the owner's graph, including trashed ancestors that can be restored.
                # Offline children may arrive before their parent.
                ancestors = (
                    select(NotePage.id, NotePage.parent_id)
                    .where(NotePage.user_id == store.owner, NotePage.id == parent)
                    .cte(recursive=True)
                )
                ancestors = ancestors.union(
                    select(NotePage.id, NotePage.parent_id).where(
                        NotePage.user_id == store.owner,
                        NotePage.id == ancestors.c.parent_id,
                    )
                )
                if parent == op.id or await db.scalar(
                    select(ancestors.c.id)
                    .where(ancestors.c.parent_id == op.id)
                    .limit(1)
                ):
                    raise HTTPException(422)
        if model is Task and values["list_id"]:
            await store.one(TaskList, values["list_id"])
        if model is HabitEntry:
            await store.one(Habit, values["habit_id"])
            if row and (
                row.habit_id != values["habit_id"]
                or row.entry_date != values["entry_date"]
            ):
                raise HTTPException(422)
            other = await db.scalar(
                select(HabitEntry).where(
                    HabitEntry.user_id == store.owner,
                    HabitEntry.habit_id == values["habit_id"],
                    HabitEntry.entry_date == values["entry_date"],
                )
            )
            if other and other.id != op.id:
                return {"status": "conflict", "alternate": str(other.id)}
        if row is None:
            row = model(user_id=store.owner, id=op.id)
            if op.created_at:
                row.created_at = op.created_at
            db.add(row)
        children = values.pop("subtasks", [])
        store.assign(row, values)
        await db.flush()
        if model is Task:
            await set_children(store, row, children)
    await db.flush()
    result = {"status": "ok", "version": await version(store, op.entity, op.id)}
    db.add(
        SyncReceipt(
            user_id=store.owner,
            operation_id=op.operation_id,
            fingerprint=fingerprint,
            result=result,
        )
    )
    return result


async def apply_batch(store, operations):
    results = []
    for op in operations:
        try:
            async with store.db.begin_nested():
                result = await apply_one(store, op)
        except (ValidationError, IntegrityError):
            result = {"status": "invalid"}
        except HTTPException as exc:
            result = {"status": "parent" if exc.status_code == 404 else "invalid"}
        results.append({"operation_id": op.operation_id, **result})
    return results
