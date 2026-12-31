"""Shared by REST and MCP. The caller owns the transaction and write lock."""

from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import Field

from app.api.v1.account import Account
from app.api.v1.auth import Database
from app.models import Habit, HabitEntry, HabitTimer
from app.schemas.workspace import EntryInput, Input, Zone
from app.services.calendar import local_today
from app.services.workspace import Workspace

router = APIRouter(prefix="/api/v1/timers")


class Command(Input):
    action: Literal["start", "pause", "resume", "finish"]
    version: int = Field(ge=0, strict=True)
    timezone: Zone = "UTC"


class WebCommand(Command):
    action: Literal["start", "pause", "resume", "finish", "reset"]


def elapsed(row, now):
    if not row:
        return 0
    return row.elapsed_ms + (
        max(0, int((now - row.started_at).total_seconds() * 1000))
        if row.started_at
        else 0
    )


def snapshot(habit, row, now):
    state = (
        "idle"
        if not row or (row.finished and row.elapsed_ms == 0)
        else "finished"
        if row.finished
        else "running"
        if row.started_at
        else "paused"
    )
    return {
        "habit_id": str(habit.id),
        "name": habit.name,
        "target_seconds": round(habit.target * 60),
        "version": row.version if row else 0,
        "state": state,
        "elapsed_ms": elapsed(row, now),
        "day": row.day.isoformat() if row else None,
        "server_ms": int(now.timestamp() * 1000),
    }


async def timer(store, habit_id, command=None):
    habit = await store.one(Habit, habit_id)
    if habit.type != "timer":
        raise HTTPException(422, "Choose a timer habit")
    rows = await store.rows(HabitTimer, HabitTimer.habit_id == habit_id)
    row = rows[0] if rows else None
    now = datetime.now(UTC)
    current = snapshot(habit, row, now)
    if command is None:
        return current
    action = command.action
    allowed = {
        "idle": {"start"},
        "finished": {"start"},
        "running": {"pause", "finish", "reset"},
        "paused": {"resume", "finish", "reset"},
    }
    if current["version"] != command.version or action not in allowed[current["state"]]:
        raise HTTPException(409, "Refresh the timer first")
    if action == "start":
        if not row:
            row = HabitTimer(user_id=store.owner, habit_id=habit.id)
            store.db.add(row)
        row.day = local_today(command.timezone, now)
        row.started_at = now
        row.elapsed_ms = 0
        row.finished = False
    elif action == "resume":
        row.started_at = now
    elif action == "reset":
        # Retain the row and version so stale clients cannot finish this session.
        row.started_at = None
        row.elapsed_ms = 0
        row.finished = True
    else:
        row.elapsed_ms = current["elapsed_ms"]
        row.started_at = None
        if action == "finish":
            row.finished = True
            if row.elapsed_ms:
                entries = await store.rows(
                    HabitEntry,
                    HabitEntry.habit_id == habit_id,
                    HabitEntry.entry_date == row.day,
                )
                total = entries[0].value if entries else 0
                await store.entry(
                    habit_id, row.day, EntryInput(value=total + row.elapsed_ms / 60000)
                )
    await store.db.flush()
    return snapshot(habit, row, now)


@router.get("")
async def timers(user: Account, db: Database):
    store = Workspace(db, user.id)
    habits = await store.rows(Habit, Habit.type == "timer")
    rows = {t.habit_id: t for t in await store.rows(HabitTimer)}
    now = datetime.now(UTC)
    return [snapshot(h, rows.get(h.id), now) for h in habits]


@router.post("/{habit_id}")
async def change(habit_id: UUID, body: WebCommand, user: Account, db: Database):
    store = Workspace(db, user.id)
    await store.lock()
    result = await timer(store, habit_id, body)
    await db.commit()
    return result
