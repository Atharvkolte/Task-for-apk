# Taskly data mapping

Neon project `taskly_app` has development, test and production branches of the
`taskly` database. Use the pooled URL for requests and the direct endpoint for
Alembic and backups. Each environment needs its own branch credentials.

| Guest storage | PostgreSQL | Mapping |
| --- | --- | --- |
| lists | task_lists | name and position |
| tasks | tasks | list_id, title, description, completed, starred, due_date, start_time, end_time, duration_minutes, reminder_at, reminded, repeat and timestamps |
| tasks[].subtasks | subtasks | task_id, title, done and position |
| habits | habits | name, emoji, color, type, target, unit and JSON schedule |
| entries | habit_entries | habit_id, local entry_date, fractional value and note. One record per habit and date. Derive streaks from history. |

All tables have UUID keys, version numbers and timezone-aware creation, update
and soft deletion timestamps. SQLAlchemy increments the version on ORM flush.
Bulk SQL must implement its own version checks. Use account-scoped queries even
with composite foreign keys, which prevent linking another owner's list, task
or habit. Restore a deleted daily entry by updating its original row.

Phase 7 import must map legacy identifiers (including habit:date keys) to stable
UUIDs before linking children. Preserve local dates and wall times separately
from reminder instants. Keep guest data, widget queues, device settings and
themes local. No client data is imported by migrations.

## Backup rehearsal

Use a direct endpoint via libpq environment variables and a protected password
file. Run `pg_dump -Fc -f taskly.dump` outside the repository. Restore with
`pg_restore --exit-on-error --no-owner --no-acl -d empty_recovery_db taskly.dump`
into a separate empty database. Compare all application rows and the Alembic
revision before upgrading the restored copy. Never restore over the source.
Downgrading through 0001 drops application tables.
