from datetime import date, time
from typing import Annotated, Literal
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    StrictBool,
    StringConstraints,
    create_model,
    field_validator,
)


def check_zone(value: str):
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError) as exc:
        raise ValueError("Expected an IANA time zone") from exc
    return value


def wall_time(value: time):
    if value.tzinfo is not None:
        raise ValueError("Use a local time without offset")
    return value


Zone = Annotated[str, Field(max_length=100), AfterValidator(check_zone)]
Clock = Annotated[time, AfterValidator(wall_time)]
Label = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)
]
Position = Annotated[int, Field(strict=True, ge=0, le=2147483647)]


class Input(BaseModel):
    @field_validator("*", mode="before")
    @classmethod
    def valid_text(cls, value):
        if isinstance(value, str) and "\x00" in value:
            raise ValueError("NUL characters cannot be stored in PostgreSQL")
        return value

    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, str_max_length=10000
    )


class ListInput(Input):
    name: Label
    position: Position = 0


class SubtaskInput(Input):
    title: Label
    done: StrictBool = False
    position: Position = 0


class TaskInput(Input):
    title: Label
    list_id: UUID | None = None
    description: str = ""
    starred: StrictBool = False
    completed: StrictBool = False
    priority: Annotated[int, Field(strict=True, ge=0, le=3)] = 0
    position: Position = 0
    due_date: date | None = None
    start_time: Clock | None = None
    end_time: Clock | None = None
    timezone: Zone | None = None
    duration_minutes: Annotated[int, Field(strict=True, ge=1, le=1440)] | None = None
    repeat: (
        Literal["none", "daily", "weekdays", "weekly", "monthly", "yearly"] | None
    ) = None
    reminder_at: AwareDatetime | None = None
    reminded: StrictBool = False


class TaskCreate(TaskInput):
    subtasks: list[SubtaskInput] = Field(default_factory=list, max_length=100)


class BulkTasks(Input):
    tasks: list[TaskCreate] = Field(min_length=1, max_length=100)


class HabitInput(Input):
    name: Label
    type: Literal["check", "timer", "count"] = "check"
    target: Annotated[FiniteFloat, Field(gt=0, strict=True)] = 1
    schedule: Literal["daily"] = "daily"
    emoji: str | None = None
    color: str | None = None
    unit: str | None = None


class EntryInput(Input):
    value: Annotated[FiniteFloat, Field(ge=0, strict=True)] = 0
    note: str | None = None


class ReminderInput(Input):
    reminder_at: AwareDatetime
    reminded: StrictBool = False


class ReminderCreate(ReminderInput):
    task_id: UUID


def partial(schema):
    # Omitted fields stay unchanged. Explicit null is valid only on nullable fields.
    return create_model(
        schema.__name__ + "Patch",
        __base__=Input,
        **{
            name: (field.rebuild_annotation(), None)
            for name, field in schema.model_fields.items()
        },
    )


ListPatch = partial(ListInput)
TaskPatch = partial(TaskInput)
SubtaskPatch = partial(SubtaskInput)
HabitPatch = partial(HabitInput)
ReminderPatch = partial(ReminderInput)
