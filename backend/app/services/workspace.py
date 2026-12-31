import json
from collections import defaultdict
from datetime import UTC, datetime
from hashlib import sha256
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CreateReceipt, Habit, HabitEntry, Subtask, Task, TaskList, User


def record(row):
    return {
        column.name: getattr(row, column.name)
        for column in row.__table__.columns
        if column.name not in {"user_id", "deleted_at"}
    }


def reminder(task):
    return {
        "id": task.id,
        "task_id": task.id,
        "reminder_at": task.reminder_at,
        "reminded": task.reminded,
        "completed": task.completed,
        "version": task.version,
    }


class Workspace:
    def __init__(self, db: AsyncSession, user_id: UUID):
        self.db = db
        self.owner = user_id

    async def lock(self):
        # Serialize writes for one workspace, including parent deletion and retries.
        await self.db.execute(
            select(User.id).where(User.id == self.owner).with_for_update()
        )

    def query(self, model):
        return select(model).where(
            model.user_id == self.owner, model.deleted_at.is_(None)
        )

    async def one(self, model, identifier):
        row = await self.db.scalar(self.query(model).where(model.id == identifier))
        if row is None:
            raise HTTPException(404)
        return row

    async def rows(self, model, *filters):
        order = [model.created_at, model.id]
        if hasattr(model, "position"):
            order.insert(0, model.position)
        if model is HabitEntry:
            order.insert(0, model.entry_date)
        return (
            await self.db.scalars(self.query(model).where(*filters).order_by(*order))
        ).all()

    async def render(self, model, rows):
        result = [record(row) for row in rows]
        if not rows or model not in (Task, Habit):
            return result
        child, parent, key = (
            (Subtask, "task_id", "subtasks")
            if model is Task
            else (HabitEntry, "habit_id", "entries")
        )
        children = await self.rows(
            child, getattr(child, parent).in_([row.id for row in rows])
        )
        grouped = defaultdict(list)
        for item in children:
            grouped[getattr(item, parent)].append(record(item))
        for data in result:
            data[key] = grouped[data["id"]]
        return result

    async def create(self, model, items, key, operation, *, parent=None):
        fingerprint = sha256(
            json.dumps(
                [operation, str(parent), [v.model_dump(mode="json") for v in items]],
                sort_keys=True,
            ).encode()
        ).hexdigest()
        if key:
            previous = await self.db.scalar(
                self.query(CreateReceipt).where(CreateReceipt.request_key == key)
            )
            if previous:
                if previous.fingerprint != fingerprint:
                    raise HTTPException(409)
                ids = [UUID(value) for value in previous.record_ids]
                found = {
                    row.id: row for row in await self.rows(model, model.id.in_(ids))
                }
                if len(found) != len(ids) or (
                    operation == "reminders" and found[ids[0]].reminder_at is None
                ):
                    raise HTTPException(409)
                return [found[i] for i in ids]

        if model is Task and operation != "reminders":
            lists = {item.list_id for item in items if item.list_id}
            if lists and len(await self.rows(TaskList, TaskList.id.in_(lists))) != len(
                lists
            ):
                raise HTTPException(404)
        if model is Subtask:
            await self.one(Task, parent)

        records = []
        children = []
        for item in items:
            data = item.model_dump()
            if operation == "reminders":
                row = await self.one(Task, data.pop("task_id"))
                if row.reminder_at is not None:
                    raise HTTPException(409)
                self.assign(row, data)
            else:
                row = model(id=uuid4(), user_id=self.owner)
                if model is Task:
                    for index, child in enumerate(item.subtasks):
                        fields = child.model_dump()
                        if "position" not in child.model_fields_set:
                            fields["position"] = index
                        children.append(
                            Subtask(task_id=row.id, user_id=self.owner, **fields)
                        )
                    data.pop("subtasks")
                if model is Subtask:
                    data["task_id"] = parent
                self.assign(row, data)
                self.db.add(row)
            records.append(row)
        await self.db.flush()
        self.db.add_all(children)
        if key:
            self.db.add(
                CreateReceipt(
                    user_id=self.owner,
                    request_key=key,
                    fingerprint=fingerprint,
                    record_ids=[str(row.id) for row in records],
                )
            )
        await self.db.flush()
        return records

    @staticmethod
    def assign(row, values):
        if not values:
            raise HTTPException(422)
        if isinstance(row, Task):
            if "completed" in values and bool(row.completed) != values["completed"]:
                row.completed_at = datetime.now(UTC) if values["completed"] else None
            if "reminder_at" in values and row.reminder_at != values["reminder_at"]:
                row.reminded = False
        for field, value in values.items():
            setattr(row, field, value)
        if isinstance(row, Task) and (
            (row.end_time and not row.start_time)
            or (row.reminded and not row.reminder_at)
        ):
            raise HTTPException(422)
        if isinstance(row, Habit) and row.type == "check" and row.target != 1:
            raise HTTPException(422)

    async def patch(self, row, body):
        data = body.model_dump(exclude_unset=True)
        if isinstance(row, Task) and data.get("list_id"):
            await self.one(TaskList, data["list_id"])
        self.assign(row, data)
        await self.db.flush()

    async def remove(self, row):
        now = datetime.now(UTC)
        tasks = []
        if isinstance(row, TaskList):
            tasks = await self.rows(Task, Task.list_id == row.id)
        if isinstance(row, Task):
            tasks = [row]
        if tasks:
            for task in tasks:
                task.deleted_at = now
            for child in await self.rows(
                Subtask, Subtask.task_id.in_([t.id for t in tasks])
            ):
                child.deleted_at = now
        if isinstance(row, Habit):
            for entry in await self.rows(HabitEntry, HabitEntry.habit_id == row.id):
                entry.deleted_at = now
        row.deleted_at = now
        await self.db.flush()

    async def entry(self, habit_id, day, body=None):
        await self.one(Habit, habit_id)
        row = await self.db.scalar(
            select(HabitEntry).where(
                HabitEntry.user_id == self.owner,
                HabitEntry.habit_id == habit_id,
                HabitEntry.entry_date == day,
            )
        )
        if body is None:
            if row is None or row.deleted_at:
                raise HTTPException(404)
            return row
        if row is None:
            row = HabitEntry(
                user_id=self.owner, habit_id=habit_id, entry_date=day, value=0
            )
            self.db.add(row)
        if row.deleted_at:
            row.deleted_at = None
            row.note = None
            row.value = 0
        self.assign(row, body.model_dump(exclude_unset=True))
        await self.db.flush()
        return row
