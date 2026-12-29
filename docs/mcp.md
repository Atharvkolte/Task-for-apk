# Taskly MCP staging

The Streamable HTTP endpoint is https://taskly-api-staging-spy18.onrender.com/mcp.
Use a synthetic staging account. This service is separate from production.

## Setup

Apply migrations through 0007 before enabling the server. The API role needs SELECT,
INSERT and UPDATE on oauth_clients and oauth_grants. Set MCP_ISSUER to the Render
HTTPS origin without a trailing slash. Set WEB_ORIGIN to the canonical HTTPS frontend
origin in ALLOWED_ORIGINS. With MCP_ISSUER unset the MCP transport is disabled.
Set CHATGPT_REDIRECT to the exact URI from the ChatGPT management screen if it differs
from the default stable callback. Never use wildcard redirects. See
[OpenAI authentication](https://developers.openai.com/apps-sdk/build/auth/).

The official Python MCP SDK provides the protocol and OAuth handlers. Discovery is at
/.well-known/oauth-protected-resource/mcp and /.well-known/oauth-authorization-server.
Register a public client at /register with token_endpoint_auth_method set to none,
the exact callback, authorization_code and refresh_token grants. Use /authorize
with an explicit S256 PKCE challenge, state, redirect_uri, requested scopes and the
full /mcp URL as resource. Review the requested permissions in Taskly before allowing
access. Use /token to exchange a code or rotate refresh tokens. Never include tokens
in chat, logs or Git. The client must verify state and iss on return.

Taskly stores opaque token digests. Consent requests expire in ten minutes, codes
in 90 seconds and access tokens in ten minutes. The grant has a 30-day maximum
lifetime. Disconnect via Profile → Connected apps or POST /revoke with client_id
and token. Password recovery, account deletion and sign-out everywhere revoke grants.

## Permissions

| Scopes | Tools |
|---|---|
| notes:read | list_notes, get_note |
| notes:read notes:write | create_note, update_note |
| tasks:read | list_tasks, list_task_lists, schedule |
| tasks:read lists:write | create_task_list, update_task_list |
| tasks:read tasks:write | create_task, create_tasks, update_task, complete_task, reschedule_task, create_subtask, update_subtask |
| habits:read | list_habits, show_timer |
| habits:read habits:write | create_habit, log_habit, complete_habit, add_habit_progress, control_timer |
| habits:read habits:edit | update_habit |
| tasks:read habits:read | productivity_summary |

Note tools exclude Trash and file contents. Search returns at most 50 pages per call.
Use get_note with a character offset to read long pages. Pass its version to
update_note to rename a page or append text without replacing existing rich content.
Use a stable idempotency key for each create_note request.

Choose permissions when connecting. Selecting a write permission also selects
its required read permission. Profile → Connected apps can reduce access immediately.
Reconnect to grant more. Refresh the ChatGPT tool list after a server upgrade.
If an older registration omits the new scopes, register the staging app again.
Account security, exports and deletion are outside the tools' permissions.

Use add_habit_progress for a new elapsed interval in seconds or repetitions.
Use a fresh key for each interval and the same key for a retry. Timer targets
and absolute daily totals are in minutes. This records time already spent.
For live sessions, call show_timer with a timer habit ID. This returns the
interactive widget and a version. Use control_timer with the same habit ID
and a command containing action, version and timezone. Start, pause, resume
and finish use the latest version. After a conflict read the state again.
Finish adds the elapsed time once to the start date in the chosen time zone,
preserving notes. The goal is a progress indicator, not an automatic cutoff.
Guest timers stay on device. Connected sessions use server time and require
a connection to confirm changes. Clients refresh on return to the foreground.
Use the same account on each client and refresh the ChatGPT tool list.

Use a different idempotency_key for each creation request. Keep the same key and
payload when retrying. Bulk creation accepts a batch containing up to 100 tasks.
Pass a list_id from list_tasks to organize tasks. Rescheduling changes the due date.
Use update_task to explicitly change a reminder timestamp. Supply an IANA timezone
for streaks and summaries. Logging a habit sets an absolute daily value.

Run the backend test suite against isolated PostgreSQL. The MCP tests use real HTTP
request handlers and synthetic accounts. Connecting an actual ChatGPT client,
confirming its callback and running a roadmap through it are Phase 13.

## Phase 13 verification

From the backend directory with its virtual environment active, run
`python scripts/verify_roadmap.py`. This calls the deployed staging services.
Each run leaves one synthetic account and its sample roadmap in staging.
It tests OAuth with only `tasks:read tasks:write`, checks that habit access
fails, replays one batch, compares REST records and verifies HTTP 401 after
disconnect. It handles the redirect locally and never sends credentials to
ChatGPT. Client checks and the actual ChatGPT flow are separate.

### ChatGPT acceptance check

1. Check [workspace eligibility and developer permissions](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).
   On ChatGPT web create a private test app with OAuth at
   `https://taskly-api-staging-spy18.onrender.com/mcp`. Use a fresh staging
   account. Approve only task read and write. Stop if broader access is required.
2. Select the app in a new chat and review the proposed write before approval.

   > Use Taskly staging to call create_tasks once with idempotency_key phase13-chat-01.
   > Create one task per day from January 1 through 7, 2030. Use Scope, Design,
   > Prototype, Integration, Testing, Documentation and Release in order. Set
   > priorities to 1, 2, 3, 1, 2, 3, 1. Give each task two subtasks named Plan
   > and Review followed by the topic. Return the seven IDs.

3. Sign in to the same staging account on web and the staging APK. Skip guest
   import. Sync both, then check the dates, priorities and two subtasks per row.
   Ask ChatGPT to repeat the identical tool arguments including the same key.
   Verify unchanged IDs and seven total tasks on both clients after sync.
4. Disconnect in Taskly. Request a fresh list_tasks call in ChatGPT and confirm
   access fails or requires authorization. Check the roadmap remains in Taskly.
   Record the result separately from the automated staging check.
