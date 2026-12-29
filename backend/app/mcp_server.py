"""Stateless MCP transport backed by the same transactions as Taskly REST."""

import re
from contextlib import asynccontextmanager
from datetime import date
from hashlib import sha256
from pathlib import Path
from typing import Any, Literal
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

from fastapi import Form, HTTPException, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.auth.routes import build_metadata
from mcp.server.auth.settings import (
    AuthSettings,
    ClientRegistrationOptions,
    RevocationOptions,
)
from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import AnyHttpUrl

from app.auth.limits import throttle
from app.auth.tokens import digest
from app.models import CreateReceipt, Grant, Habit, HabitEntry, Subtask, Task, TaskList
from app.oauth import SCOPES, Provider, live, now
from app.schemas.workspace import (
    BulkTasks,
    EntryInput,
    HabitInput,
    HabitPatch,
    ListInput,
    ListPatch,
    SubtaskInput,
    SubtaskPatch,
    TaskCreate,
    TaskPatch,
    Zone,
)
from app.services.calendar import local_today, streaks
from app.services.note_tools import register_notes
from app.services.workspace import Workspace
from app.timers import Command, timer


def install(app):
    provider = Provider(app)
    config = provider.config
    issuer = AnyHttpUrl(config.mcp_issuer)
    registration = ClientRegistrationOptions(
        enabled=True, valid_scopes=list(SCOPES), default_scopes=list(SCOPES)
    )
    revocation = RevocationOptions(enabled=True)
    server = FastMCP(
        "Taskly",
        stateless_http=True,
        json_response=True,
        auth_server_provider=provider,
        auth=AuthSettings(
            issuer_url=issuer,
            resource_server_url=provider.resource,
            validate_token_resource=True,
            client_registration_options=registration,
            revocation_options=revocation,
        ),
        transport_security=TransportSecuritySettings(
            enable_dns_rebinding_protection=True,
            allowed_hosts=[urlsplit(provider.resource).netloc],
            allowed_origins=[config.web_origin, "https://chatgpt.com"],
        ),
    )

    @app.get("/.well-known/oauth-authorization-server", include_in_schema=False)
    async def metadata():
        data = build_metadata(issuer, None, registration, revocation).model_dump(
            mode="json", exclude_none=True
        )
        return {
            **data,
            "token_endpoint_auth_methods_supported": ["none"],
            "revocation_endpoint_auth_methods_supported": ["none"],
            "authorization_response_iss_parameter_supported": True,
        }

    @app.get("/.well-known/oauth-protected-resource/mcp", include_in_schema=False)
    async def resource():
        return {
            "resource": provider.resource,
            "authorization_servers": [str(issuer)],
            "bearer_methods_supported": ["header"],
            "scopes_supported": list(SCOPES),
        }

    # SDK 1.30 requires a client_secret form key even for registered public clients.
    @app.post("/revoke", include_in_schema=False)
    async def revoke_public(client_id: str = Form(...), token: str = Form(...)):
        client = await provider.get_client(client_id)
        if not client:
            return JSONResponse({"error": "invalid_client"}, 401)
        credential = await provider.load_refresh_token(
            client, token
        ) or await provider.load_access_token(token)
        if credential and credential.client_id == client.client_id:
            await provider.revoke_token(credential)
        return Response(status_code=200, headers={"Cache-Control": "no-store"})

    @app.middleware("http")
    async def validate_exchange(request: Request, call_next):
        path = request.url.path
        if path in {"/authorize", "/register"} and request.method != "OPTIONS":
            if path == "/authorize" and (
                request.method != "GET"
                or request.query_params.get("code_challenge_method") != "S256"
                or request.query_params.get("redirect_uri") != config.chatgpt_redirect
            ):
                return JSONResponse({"error": "invalid_request"}, 400)
            try:
                async with provider.session() as db:
                    await throttle(db, f"oauth:{path}:{request.client.host}", 30)
            except HTTPException as exc:
                return JSONResponse(
                    {"error": "temporarily_unavailable"},
                    exc.status_code,
                    headers=exc.headers,
                )
        if path == "/token" and request.method == "POST":
            # SDK validates PKCE and redirects but does not pass resource to exchange.
            if (
                request.headers.get("content-type", "").split(";")[0]
                != "application/x-www-form-urlencoded"
            ):
                return JSONResponse({"error": "invalid_request"}, 400)
            size = request.headers.get("content-length", "")
            if not size.isdecimal() or len(size) > 6 or int(size) > 16384:
                return JSONResponse({"error": "invalid_request"}, 400)
            params = parse_qs(
                (await request.body()).decode("utf-8", "replace"),
                keep_blank_values=True,
            )
            if any(len(values) != 1 for values in params.values()):
                return JSONResponse({"error": "invalid_request"}, 400)
            if params.get("resource", [provider.resource]) != [provider.resource]:
                return JSONResponse({"error": "invalid_target"}, 400)
            if params.get("grant_type") == ["authorization_code"] and not re.fullmatch(
                r"[a-zA-Z0-9._~-]{43,128}", params.get("code_verifier", [""])[0]
            ):
                return JSONResponse({"error": "invalid_request"}, 400)
        response = await call_next(request)
        if path == "/authorize" and response.status_code == 302:
            location = response.headers.get("location", "")
            if location.startswith(config.chatgpt_redirect + "?"):
                from urllib.parse import urlencode

                response.headers["location"] = (
                    location + "&" + urlencode({"iss": str(issuer)})
                )
        return response

    @asynccontextmanager
    async def workspace(*scopes):
        token = get_access_token()
        if not token or not token.subject or not set(scopes) <= set(token.scopes):
            raise ToolError(
                "Additional Taskly permissions required: " + " ".join(scopes)
            )
        async with provider.session() as db:
            store = Workspace(db, UUID(token.subject))
            if any(scope.endswith((":write", ":edit")) for scope in scopes):
                await store.lock()
            grant = await db.scalar(
                live(provider.resource).where(
                    Grant.access == digest(token.token),
                    Grant.user_id == store.owner,
                    Grant.access_until > now(),
                )
            )
            if not grant or not set(scopes) <= set(grant.scope.split()):
                raise ToolError("Authorization expired or disconnected")
            try:
                yield store
                await db.commit()
            except HTTPException as exc:
                raise ToolError(
                    {404: "Record not found", 409: "Retry key or version conflict"}.get(
                        exc.status_code, "Invalid Taskly operation"
                    )
                ) from None

    def tool(description, *scopes):
        write = any(s.endswith((":write", ":edit")) for s in scopes)
        return server.tool(
            description=description,
            annotations=ToolAnnotations(
                readOnlyHint=not write, destructiveHint=False, openWorldHint=False
            ),
            meta={"securitySchemes": [{"type": "oauth2", "scopes": list(scopes)}]},
        )

    register_notes(tool, workspace, jsonable_encoder)

    @tool(
        "Read your tasks with subtasks, list identifiers, priorities and due dates.",
        "tasks:read",
    )
    async def list_tasks(include_completed: bool = False):
        async with workspace("tasks:read") as store:
            rows = await store.rows(
                Task, *([] if include_completed else [Task.completed.is_(False)])
            )
            return jsonable_encoder(
                {
                    "tasks": await store.render(Task, rows),
                    "lists": await store.render(TaskList, await store.rows(TaskList)),
                }
            )

    async def create(model, items, key, operation, scopes, parent=None):
        if not re.fullmatch(r"[a-zA-Z0-9._:-]{1,100}", key):
            raise ToolError(
                "Provide a stable retry key of 1 to 100 letters, digits or ._:-"
            )
        async with workspace(*scopes) as store:
            rows = await store.create(
                model, items, "mcp:" + key, operation, parent=parent
            )
            return jsonable_encoder(await store.render(model, rows))

    task_write = ("tasks:read", "tasks:write")
    list_write = ("tasks:read", "lists:write")
    habit_edit = ("habits:read", "habits:edit")

    async def edit(model, identifier, patch, scopes):
        async with workspace(*scopes) as store:
            row = await store.one(model, identifier)
            await store.patch(row, patch)
            return jsonable_encoder((await store.render(model, [row]))[0])

    @tool("Read task list names and IDs.", "tasks:read")
    async def list_task_lists():
        async with workspace("tasks:read") as store:
            return jsonable_encoder(
                await store.render(TaskList, await store.rows(TaskList))
            )

    @tool(
        "Create a task list. Use the returned ID as list_id for tasks. Reuse the key on retries.",
        *list_write,
    )
    async def create_task_list(name: str, idempotency_key: str):
        return (
            await create(
                TaskList, [ListInput(name=name)], idempotency_key, "lists", list_write
            )
        )[0]

    @tool("Rename or reorder a task list.", *list_write)
    async def update_task_list(list_id: UUID, changes: ListPatch):
        return await edit(TaskList, list_id, changes, list_write)

    @tool("Add a subtask to an existing task. Reuse the key on retries.", *task_write)
    async def create_subtask(
        task_id: UUID, subtask: SubtaskInput, idempotency_key: str
    ):
        return (
            await create(
                Subtask, [subtask], idempotency_key, "subtasks", task_write, task_id
            )
        )[0]

    @tool("Edit a subtask or set done to true or false.", *task_write)
    async def update_subtask(subtask_id: UUID, changes: SubtaskPatch):
        return await edit(Subtask, subtask_id, changes, task_write)

    @tool(
        "Edit habit settings. Timer targets use minutes. Check habits require target 1.",
        *habit_edit,
    )
    async def update_habit(habit_id: UUID, changes: HabitPatch):
        return await edit(Habit, habit_id, changes, habit_edit)

    @tool(
        "Create a task. Use a unique idempotency_key and reuse it for retries.",
        *task_write,
    )
    async def create_task(task: TaskCreate, idempotency_key: str):
        return (await create(Task, [task], idempotency_key, "tasks", task_write))[0]

    @tool(
        "Create up to 100 tasks atomically. Reuse the same idempotency_key on retries.",
        *task_write,
    )
    async def create_tasks(batch: BulkTasks, idempotency_key: str):
        return await create(
            Task, batch.tasks, idempotency_key, "tasks/bulk", task_write
        )

    @tool("Update only the specified fields of one task.", *task_write)
    async def update_task(task_id: UUID, changes: TaskPatch):
        return await edit(Task, task_id, changes, task_write)

    @tool("Mark a task complete without toggling it back on retries.", *task_write)
    async def complete_task(task_id: UUID):
        return await edit(Task, task_id, TaskPatch(completed=True), task_write)

    @tool(
        "Read a date range of scheduled tasks, inclusive of both dates.", "tasks:read"
    )
    async def schedule(start: date, end: date):
        if start > end:
            raise ToolError("End must follow start")
        async with workspace("tasks:read") as store:
            rows = await store.rows(Task, Task.due_date.between(start, end))
            return jsonable_encoder(
                await store.render(Task, sorted(rows, key=lambda r: r.due_date))
            )

    @tool(
        "Change the due date of a task. Existing reminders stay unchanged unless separately edited.",
        *task_write,
    )
    async def reschedule_task(task_id: UUID, due_date: date):
        return await edit(Task, task_id, TaskPatch(due_date=due_date), task_write)

    @tool(
        "Read habits, daily logs and streak lengths for an IANA time zone.",
        "habits:read",
    )
    async def list_habits(timezone: Zone = "UTC"):
        async with workspace("habits:read") as store:
            habits = await store.rows(Habit)
            result = await store.render(Habit, habits)
            entries = await store.rows(HabitEntry)
            for habit, data in zip(habits, result, strict=True):
                data["streaks"] = streaks(
                    habit,
                    [e for e in entries if e.habit_id == habit.id],
                    local_today(timezone),
                )
            return jsonable_encoder(result)

    habit_write = ("habits:read", "habits:write")

    @tool(
        "Create a check, count or timer habit. Timer targets use minutes. Reuse the key on retries.",
        *habit_write,
    )
    async def create_habit(habit: HabitInput, idempotency_key: str):
        return (await create(Habit, [habit], idempotency_key, "habits", habit_write))[0]

    @tool(
        "Set daily total, preserving notes. Use 1 for done or 0 for undone on check habits, total minutes for timers, total repetitions for counts. Read existing progress before adding.",
        *habit_write,
    )
    async def log_habit(habit_id: UUID, day: date, value: float):
        async with workspace(*habit_write) as store:
            await store.entry(habit_id, day, EntryInput(value=value))
            return {"saved": True}

    async def daily_total(store, habit_id, day):
        rows = await store.rows(
            HabitEntry, HabitEntry.habit_id == habit_id, HabitEntry.entry_date == day
        )
        return rows[0].value if rows else 0

    @tool(
        "Mark a habit done for one day without reducing any extra progress.",
        *habit_write,
    )
    async def complete_habit(habit_id: UUID, day: date):
        async with workspace(*habit_write) as store:
            habit = await store.one(Habit, habit_id)
            value = max(await daily_total(store, habit_id, day), habit.target)
            await store.entry(habit_id, day, EntryInput(value=value))
            return {"value": value, "done": True}

    @tool(
        "Add elapsed seconds to a timer habit or repetitions to a count habit. Supply a unique key per session and reuse it on retries.",
        *habit_write,
    )
    async def add_habit_progress(
        habit_id: UUID,
        day: date,
        amount: int,
        unit: Literal["seconds", "repetitions"],
        idempotency_key: str,
    ):
        if not 1 <= amount <= 86400 or not re.fullmatch(
            r"[a-zA-Z0-9._:-]{1,100}", idempotency_key
        ):
            raise ToolError(
                "Provide a positive amount up to 86400 and a stable retry key"
            )
        async with workspace(*habit_write) as store:
            habit = await store.one(Habit, habit_id)
            if (habit.type, unit) not in {
                ("timer", "seconds"),
                ("count", "repetitions"),
            }:
                raise ToolError(
                    "Use seconds for timers or repetitions for count habits"
                )
            key = "mcp:" + idempotency_key
            fingerprint = sha256(
                f"progress:{habit_id}:{day}:{unit}:{amount}".encode()
            ).hexdigest()
            previous = await store.db.scalar(
                store.query(CreateReceipt).where(CreateReceipt.request_key == key)
            )
            if previous:
                if previous.fingerprint != fingerprint:
                    raise ToolError("Retry key already used for different inputs")
                return {"saved": True}
            current = await daily_total(store, habit_id, day)
            value = (
                (round(current * 60) + amount) / 60
                if unit == "seconds"
                else current + amount
            )
            row = await store.entry(habit_id, day, EntryInput(value=value))
            store.db.add(
                CreateReceipt(
                    user_id=store.owner,
                    request_key=key,
                    fingerprint=fingerprint,
                    record_ids=[str(row.id)],
                )
            )
            return {"saved": True}

    @tool(
        "Summarize open, overdue, completed tasks and today's habit progress.",
        "tasks:read",
        "habits:read",
    )
    async def productivity_summary(timezone: Zone = "UTC"):
        async with workspace("tasks:read", "habits:read") as store:
            today = local_today(timezone)
            tasks = await store.rows(Task)
            habits = await store.rows(Habit)
            entries = await store.rows(HabitEntry, HabitEntry.entry_date == today)
            done = sum(t.completed for t in tasks)
            return {
                "date": today.isoformat(),
                "completed": done,
                "open": len(tasks) - done,
                "overdue": sum(
                    1
                    for t in tasks
                    if not t.completed and t.due_date and t.due_date < today
                ),
                "habits": len(habits),
                "habits_done_today": sum(
                    streaks(h, [e for e in entries if e.habit_id == h.id], today)[
                        "current"
                    ]
                    for h in habits
                ),
            }

    uri = "ui://taskly/timer-v3.html"

    @server.resource(
        "ui://taskly/timer-v1.html", mime_type="text/html;profile=mcp-app"
    )
    @server.resource(
        "ui://taskly/timer-v2.html", mime_type="text/html;profile=mcp-app"
    )
    @server.resource(
        uri, mime_type="text/html;profile=mcp-app", meta={"ui": {"prefersBorder": True}}
    )
    def timer_widget() -> str:
        template = Path(__file__).with_name("timer.html").read_text(encoding="utf8")
        bridge = Path(__file__).with_name("timer-bridge.js").read_text(encoding="utf8")
        return template.replace("/* TASKLY_BRIDGE */", bridge)

    @server.tool(
        description="Display the live Taskly stopwatch for a timer habit. Read the version before controlling the timer. Use list_habits to find its ID.",
        annotations=ToolAnnotations(readOnlyHint=True, openWorldHint=False),
        meta={
            "ui": {"resourceUri": uri},
            "openai/outputTemplate": uri,
            "openai/widgetAccessible": True,
            "securitySchemes": [{"type": "oauth2", "scopes": ["habits:read"]}],
        },
    )
    async def show_timer(habit_id: UUID) -> dict[str, Any]:
        async with workspace("habits:read") as store:
            return await timer(store, habit_id)

    @server.tool(
        description="Start, pause, resume or finish a shared stopwatch. Use latest show_timer version and user's IANA timezone. Finish logs elapsed time on the start date. Show timer afterwards.",
        annotations=ToolAnnotations(
            readOnlyHint=False, destructiveHint=False, openWorldHint=False
        ),
        meta={
            "openai/widgetAccessible": True,
            "securitySchemes": [{"type": "oauth2", "scopes": list(habit_write)}],
        },
    )
    async def control_timer(habit_id: UUID, command: Command) -> dict[str, Any]:
        async with workspace(*habit_write) as store:
            return await timer(store, habit_id, command)

    app.mount("/", server.streamable_http_app())
    return server
