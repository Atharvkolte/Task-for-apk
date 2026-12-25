# Taskly workspace API

Start FastAPI from `backend/` with `uv run uvicorn app.main:app --no-access-log`.
See [authentication](authentication.md) for environment setup. Run
`uv run alembic upgrade head` using the selected branch's direct endpoint.
Local interactive documentation is at http://127.0.0.1:8000/docs.

Use the prefix `/api/v1` and `Authorization: Bearer <access token>` for every
workspace operation. IDs are UUIDs. Clients cannot assign ownership. A missing,
deleted or foreign resource returns 404. Malformed bodies, unrecognized fields
and empty patches return 422. Collections return arrays. POST returns 201,
GET, PATCH and PUT return 200 and DELETE returns 204.

| Collection | Item | Fields |
| --- | --- | --- |
| /lists | /lists/{id} | name, position |
| /tasks | /tasks/{id} | title, optional list_id, description, priority (0–3), position, starred, completed, calendar fields |
| /tasks/{task_id}/subtasks | /tasks/{task_id}/subtasks/{id} | title, done, position |
| /habits | /habits/{id} | name, type (check/count/timer), target, unit, emoji, color, daily schedule |
| /reminders | /reminders/{task_id} | task_id on create, reminder_at with UTC offset, reminded |

GET and POST on collections. GET, PATCH and DELETE on items. Lower positions
sort first, with creation time and UUID as tie breakers. Tasks include ordered
subtasks. POST /tasks accepts up to 100 nested subtasks. Update them through
their own routes. PATCH completed on a task sets or clears completed_at.
Deleting a list soft-deletes its tasks and subtasks. Deleting a habit
soft-deletes its entries. Deleting a reminder clears only the task's alarm.

## Creating a batch and retrying safely

POST /tasks/bulk accepts 1–100 tasks. One invalid or inaccessible parent
rejects the whole transaction. Results follow input order.

```json
{"tasks":[{"title":"Read chapter","priority":2,"position":0},{"title":"Review","position":1,"subtasks":[{"title":"Summarize"}]}]}
```

Send an **Idempotency-Key** on every workspace POST that may be retried.
Use a fresh UUID per operation and reuse it only for the same request. The
server serializes writes per user and commits the receipt with the rows.
A retry returns the current records. Changed payloads, a different operation
or deleted results return 409. Without a key, another POST is a new request.
Revision 0004 adds only the receipt table. It stores IDs and a payload digest.

## Calendar and reminders

A due_date is a local YYYY-MM-DD. Without a start_time it is all-day.
Local start_time and end_time are wall-clock values. An earlier end can
represent overnight work. The optional timezone is an IANA zone. The server
stores duration_minutes and repeat metadata without generating future tasks.
Choose an explicit offset for reminder_at, including across DST boundaries.
An alarm is independent of the due date. Each task has one reminder. Creating
another returns 409. Changing the instant resets reminded unless overridden.
Clients should notify only when due, incomplete and unacknowledged, then
PATCH reminded to true. These routes do not send notifications.

## Habit history

- GET /habits/{id}/entries lists records by local date. Habit responses also
  include entries. GET, PUT or DELETE /habits/{id}/entries/{YYYY-MM-DD}
  reads, upserts or soft-deletes a day. PUT accepts value, note or both.
  Omitted fields survive an update. Recreating a deleted day reuses its ID.
- GET /habits/{id}/streaks?timezone=Asia/Kolkata returns today, current,
  longest and total. The default is UTC. Dates never shift with the zone.
  Only the definition of today changes. Future days do not count.
- Daily completion needs 1 for check habits, at least the target for count
  and timer habits (minimum one unit or one second in minutes). A streak
  continues through yesterday if today is unfinished. Gaps break the run.

Guest data and notification delivery stay on-device. See the [sync guide](synchronization.md) for
optional import are planned separately.
