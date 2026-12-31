# Taskly authentication

## Workspace entry

New visitors can sign in, create an account or continue as a guest. Existing
guest installations reopen their original workspace. User settings contains
the sign-in and sign-out actions. Guest records stay in the original SQLite
database and browser keys. Signed-in records use a separate store for each
account UUID. A sign-out, session expiry or account switch remounts the
providers. Themes and appearance are device preferences. Widgets and pending
widget operations remain attached to the guest workspace.

Authentication requires a connection. A signed-in local workspace can keep
accepting edits if the connection drops. Reopening a signed-in workspace
after reload requires session verification. Retry or choose guest mode when
offline. Sign-out without connectivity locks the local view but cannot confirm
server revocation. Local data is retained. Account storage is namespaced, not
encrypted. Do not rely on local storage isolation against direct device access.

## Running the client

1. Start FastAPI following the backend README. Run npm run dev from frontend
   and open http://localhost:5173. The default /api/v1 path uses the Vite
   proxy to http://127.0.0.1:8000. TASKLY_PROXY_TARGET overrides this proxy
   for local testing. The proxy is available only on the Vite dev server.
2. Set VITE_API_BASE_URL in frontend/.env.local for a separate API origin.
   Use a full HTTPS URL ending in /api/v1 for Android, then rebuild and run
   npm run android:sync. Without an HTTPS endpoint Android supports guest
   mode and shows a configuration message on login. Production web builds
   need a same-origin reverse proxy or a same-site HTTPS API URL.
3. Leave VITE_TEST_WORKSPACE=false for normal use. Signed-in records sync
   automatically. Guest import requires explicit approval. See the
   [sync guide](synchronization.md).
4. For disposable API testing only, start FastAPI with ENVIRONMENT=test and
   a test database. Set VITE_TEST_WORKSPACE=true before launching Vite.
   Signed-in workspace requests then use the test server instead of the
   local account store. This mode requires connectivity. Requests include
   X-Taskly-Test and the backend rejects them outside its test environment.
   Never place database credentials or signing secrets in frontend files.
5. Run node --test tests/*.test.mjs from frontend. The vault test simulates
   Capacitor and does not verify Android Keystore or device upgrades.

## API contract

All paths begin with `/api/v1`. POST requests require `X-Taskly-Client`
with value `web` or `android`. Use JSON. Never send tokens in URLs.

| Method | Path | Input | Success |
| --- | --- | --- | --- |
| POST | /auth/register | email and password (15–128 characters) | 201 session |
| POST | /auth/login | email and password | 200 session |
| POST | /auth/refresh | refresh credential | 200 rotated session |
| POST | /auth/logout | refresh credential | 204, session revoked |
| GET | /users/me | Authorization bearer access token | 200 id and email |

Passwords use Argon2id. Sessions return a user profile and a 10-minute
access token held in memory. Refresh credentials expire 30 days after sign-in.
PostgreSQL stores a digest of the current credential. Refresh locks the session
row, replaces the digest and rejects reuse by revoking the session. Serialize
refresh across tabs when adding the UI. Logout revokes access immediately.
Use logout before switching users. A lost refresh response can require login.

- Web requests require an allowed Origin, custom header and credentials enabled.
  Refresh uses a Secure, HttpOnly, SameSite=Strict host cookie. Use the Vite
  proxy on localhost. In production use HTTPS and same-site app/API domains
  or a same-origin reverse proxy. Unrelated Vercel and Render domains will
  block this cookie flow.
- Android requests omit cookies and pass refresh_token in JSON. The native
  plugin encrypts the token with an Android Keystore AES-GCM key and stores
  ciphertext in the app's no-backup directory. Set VITE_API_BASE_URL to an
  HTTPS URL including /api/v1. Verify save, restart, refresh, and clear on
  a test device before release. Avoid verbose bridge logging.
- Auth limits per client IP per minute are 10 each for registration and login,
  60 each for refresh and logout. Trust forwarded addresses only from known
  deployment proxies. A 429 response includes Retry-After.

## Environment

Generate a different secret for each environment with
`python -c "import secrets; print(secrets.token_hex(48))"` and set JWT_SECRET_KEY
only in ignored backend env files or the deployment secret store. Restarting
with a different key invalidates existing tokens. Run Alembic upgrade head
before starting the service. Production migrations remain a deployment step.

Run `node --test tests/storage.test.mjs` from frontend and the test suite in
the backend README. Integration tests use rollback-only test transactions.
