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
| tasks:read | list_tasks, schedule |
| tasks:read tasks:write | create_task, create_tasks, update_task, complete_task, reschedule_task |
| habits:read | list_habits |
| habits:read habits:write | create_habit, log_habit |
| tasks:read habits:read | productivity_summary |

Use a different idempotency_key for each creation request. Keep the same key and
payload when retrying. Bulk creation accepts a batch containing up to 100 tasks.
Pass a list_id from list_tasks to organize tasks. Rescheduling changes the due date.
Use update_task to explicitly change a reminder timestamp. Supply an IANA timezone
for streaks and summaries. Logging a habit sets an absolute daily value.

Run the backend test suite against isolated PostgreSQL. The MCP tests use real HTTP
request handlers and synthetic accounts. Connecting an actual ChatGPT client,
confirming its callback and running a roadmap through it are Phase 13.
