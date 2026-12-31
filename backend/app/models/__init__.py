from datetime import date, datetime, time
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    String,
    Table,
    UniqueConstraint,
    Uuid,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, Owned


class User(Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    display_name: Mapped[str | None]
    verified_at: Mapped[datetime | None]
    reminders_enabled: Mapped[bool] = mapped_column(server_default="true")
    reset_digest: Mapped[str | None] = mapped_column(unique=True)
    reset_until: Mapped[datetime | None]
    verify_digest: Mapped[str | None] = mapped_column(unique=True)
    verify_until: Mapped[datetime | None]


class OAuthClient(Base):
    __tablename__ = "oauth_clients"
    scope: Mapped[str]
    redirect: Mapped[str]


class Grant(Base):
    __tablename__ = "oauth_grants"
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"), index=True)
    client_id: Mapped[UUID] = mapped_column(ForeignKey("oauth_clients.id"))
    resource: Mapped[str]
    scope: Mapped[str]
    state: Mapped[str | None]
    challenge: Mapped[str]
    flow: Mapped[str | None] = mapped_column(unique=True)
    code: Mapped[str | None] = mapped_column(unique=True)
    access: Mapped[str | None] = mapped_column(unique=True)
    refresh: Mapped[str | None] = mapped_column(unique=True)
    expires: Mapped[datetime]
    access_until: Mapped[datetime | None]


class NotePage(Owned, Base):
    __tablename__ = "note_pages"
    title: Mapped[str]
    icon: Mapped[str]
    body: Mapped[str]
    parent_id: Mapped[UUID | None]
    source_key: Mapped[str | None]
    trash_id: Mapped[UUID | None]
    favorite: Mapped[bool] = mapped_column(server_default="false")
    position: Mapped[int] = mapped_column(server_default="0")


class TaskList(Owned, Base):
    __tablename__ = "task_lists"
    __table_args__ = (UniqueConstraint("user_id", "id"),)
    name: Mapped[str]
    position: Mapped[int] = mapped_column(server_default="0")


class Task(Owned, Base):
    __tablename__ = "tasks"
    __table_args__ = (
        UniqueConstraint("user_id", "id"),
        ForeignKeyConstraint(
            ["user_id", "list_id"], ["task_lists.user_id", "task_lists.id"]
        ),
        Index(
            "ix_tasks_active_due",
            "user_id",
            "due_date",
            postgresql_where=text("deleted_at IS NULL AND due_date IS NOT NULL"),
        ),
        Index("ix_tasks_owner_list", "user_id", "list_id"),
    )
    list_id: Mapped[UUID | None]
    note_page_id: Mapped[UUID | None]
    title: Mapped[str]
    description: Mapped[str] = mapped_column(server_default="")
    completed: Mapped[bool] = mapped_column(server_default="false")
    completed_at: Mapped[datetime | None]
    starred: Mapped[bool] = mapped_column(server_default="false")
    due_date: Mapped[date | None]
    start_time: Mapped[time | None]
    end_time: Mapped[time | None]
    timezone: Mapped[str | None]
    duration_minutes: Mapped[int | None]
    reminder_at: Mapped[datetime | None]
    reminded: Mapped[bool] = mapped_column(server_default="false")
    repeat: Mapped[str | None]
    position: Mapped[int] = mapped_column(server_default="0")
    priority: Mapped[int] = mapped_column(server_default="0")


class Subtask(Owned, Base):
    __tablename__ = "subtasks"
    __table_args__ = (
        ForeignKeyConstraint(["user_id", "task_id"], ["tasks.user_id", "tasks.id"]),
        Index("ix_subtasks_owner_task", "user_id", "task_id"),
    )
    task_id: Mapped[UUID]
    title: Mapped[str]
    done: Mapped[bool] = mapped_column(server_default="false")
    position: Mapped[int] = mapped_column(server_default="0")


class Habit(Owned, Base):
    __tablename__ = "habits"
    __table_args__ = (UniqueConstraint("user_id", "id"), CheckConstraint("target > 0"))
    name: Mapped[str]
    emoji: Mapped[str | None]
    color: Mapped[str | None]
    type: Mapped[str]
    target: Mapped[float]
    unit: Mapped[str | None]
    schedule: Mapped[str | dict | list] = mapped_column(JSONB, default="daily")


class HabitEntry(Owned, Base):
    __tablename__ = "habit_entries"
    __table_args__ = (
        ForeignKeyConstraint(["user_id", "habit_id"], ["habits.user_id", "habits.id"]),
        UniqueConstraint("habit_id", "entry_date"),
    )
    habit_id: Mapped[UUID]
    entry_date: Mapped[date]
    value: Mapped[float]
    note: Mapped[str | None]


class LoginSession(Owned, Base):
    __tablename__ = "login_sessions"
    refresh_digest: Mapped[str]
    expires_at: Mapped[datetime] = mapped_column(index=True)
    revoked_at: Mapped[datetime | None]


class AuthLimit(Base):
    __tablename__ = "auth_limits"
    bucket: Mapped[str] = mapped_column(unique=True)
    attempts: Mapped[int]
    resets_at: Mapped[datetime] = mapped_column(index=True)


class CreateReceipt(Owned, Base):
    """One creation request per account and client-provided retry key."""

    __tablename__ = "create_receipts"
    __table_args__ = (UniqueConstraint("user_id", "request_key"),)
    request_key: Mapped[str]
    fingerprint: Mapped[str]
    record_ids: Mapped[list[str]] = mapped_column(JSONB)


# One watermark per aggregate, including soft-deleted records.
changes = Table(
    "sync_changes",
    Base.metadata,
    Column("seq", BigInteger, primary_key=True),
    Column("user_id", Uuid, ForeignKey("users.id"), nullable=False),
    Column("entity", String, nullable=False),
    Column("record_id", Uuid, nullable=False),
    UniqueConstraint("user_id", "entity", "record_id"),
    Index("ix_sync_owner_seq", "user_id", "seq"),
)


class SyncReceipt(Owned, Base):
    __tablename__ = "sync_receipts"
    __table_args__ = (UniqueConstraint("user_id", "operation_id"),)
    operation_id: Mapped[UUID]
    fingerprint: Mapped[str]
    result: Mapped[dict] = mapped_column(JSONB)


class HabitTimer(Owned, Base):
    __tablename__ = "habit_timers"
    __table_args__ = (
        ForeignKeyConstraint(["user_id", "habit_id"], ["habits.user_id", "habits.id"]),
        UniqueConstraint("user_id", "habit_id"),
    )
    habit_id: Mapped[UUID]
    started_at: Mapped[datetime | None]
    elapsed_ms: Mapped[int] = mapped_column(BigInteger)
    day: Mapped[date]
    finished: Mapped[bool]
