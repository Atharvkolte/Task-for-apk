# Taskly implementation plan

**Status — Phase 12 deployed and verified on staging. ChatGPT client testing, live email delivery and physical phone checks remain open.** The directory trees show the intended layout after implementation. Create files as their features arrive.

## Agreed decisions

- Keep one Git repository and one React + Vite frontend in JavaScript/JSX with the existing CSS. Serve the website on Vercel and package the Android app with Capacitor.
- Keep guest mode and offline editing. Use SQLite on Android and IndexedDB in the browser. Make cloud sync optional through a Taskly account.
- Run one FastAPI service on Render with Python 3.12, uv, SQLAlchemy 2, asyncpg, Alembic and Pydantic. Store shared account data in Neon PostgreSQL.
- Start with email and password. Google login is optional. Add ChatGPT through MCP and OAuth after cross-device sync works.
- Preserve tasks, lists, calendar, habits, streaks, reminders, themes, companion assets and the Android widget. Keep the Android application ID `com.taskly.personal`.

## Target repository

```text
taskly/
├── frontend/                  # Shared web and Android client
├── backend/                   # FastAPI and later MCP
├── docs/
│   ├── architecture.md
│   ├── database.md
│   ├── api.md
│   ├── authentication.md
│   ├── synchronization.md
│   ├── deployment.md
│   └── chatgpt-integration.md
├── .github/
│   └── workflows/
│       ├── frontend.yml
│       ├── backend.yml
│       └── android.yml
├── .gitignore
├── render.yaml
├── PLAN.md
└── README.md
```

### Frontend

```text
frontend/
├── android/                   # Existing native project, widget and resources
├── public/
├── src/
│   ├── api/
│   │   ├── api.js             # Existing interface during migration
│   │   ├── normalize.js
│   │   ├── client.js
│   │   ├── authApi.js
│   │   ├── taskApi.js
│   │   ├── listApi.js
│   │   ├── habitApi.js
│   │   ├── userApi.js
│   │   └── syncApi.js
│   ├── assets/
│   │   └── chopper/
│   ├── components/
│   │   ├── auth/
│   │   ├── calendar/
│   │   ├── common/
│   │   ├── companion/
│   │   ├── layout/
│   │   ├── settings/
│   │   ├── streak/
│   │   └── tasks/
│   ├── context/
│   │   ├── AuthContext.jsx
│   │   ├── TaskContext.jsx
│   │   ├── HabitContext.jsx
│   │   ├── ThemeContext.jsx
│   │   └── SyncContext.jsx
│   ├── database/
│   │   ├── localDatabase.js
│   │   ├── sqlite.js
│   │   ├── indexedDB.js
│   │   └── migrations.js
│   ├── hooks/
│   │   ├── useLocalStorage.js
│   │   └── useReminders.js
│   ├── layouts/
│   │   ├── PublicLayout.jsx
│   │   └── AppLayout.jsx
│   ├── pages/
│   │   ├── LandingPage.jsx
│   │   ├── FeaturesPage.jsx
│   │   ├── DownloadPage.jsx
│   │   ├── LoginPage.jsx
│   │   ├── RegisterPage.jsx
│   │   ├── ForgotPasswordPage.jsx
│   │   ├── ResetPasswordPage.jsx
│   │   ├── TodoPage.jsx
│   │   ├── CalendarPage.jsx
│   │   ├── StreakPage.jsx
│   │   ├── ProfilePage.jsx
│   │   ├── SettingsPage.jsx
│   │   ├── ConnectionsPage.jsx
│   │   ├── PrivacyPage.jsx
│   │   └── TermsPage.jsx
│   ├── platform/
│   │   ├── notifications.js
│   │   ├── secureStorage.js
│   │   ├── widgetPlugin.js
│   │   └── platform.js
│   ├── router/
│   ├── services/
│   │   ├── taskService.js
│   │   ├── habitService.js
│   │   └── authService.js
│   ├── sync/
│   │   ├── syncEngine.js
│   │   ├── syncQueue.js
│   │   └── conflictResolver.js
│   ├── styles/
│   ├── utils/
│   ├── chibi.config.js
│   ├── customTheme.js
│   ├── App.jsx
│   └── main.jsx
├── tests/
│   ├── unit/
│   └── e2e/
├── .env.example
├── capacitor.config.json
├── index.html
├── package.json
├── package-lock.json
├── vite.config.js
└── vercel.json
```

Keep existing feature components and their CSS together. Move storage logic out of the current `src/api/database.js` behind the local database interface only after testing the migration. Keep native calls behind platform adapters.

### Backend

```text
backend/
├── app/
│   ├── main.py
│   ├── core/
│   │   ├── config.py
│   │   ├── security.py
│   │   ├── exceptions.py
│   │   └── logging.py
│   ├── db/
│   │   ├── base.py
│   │   └── session.py
│   ├── api/
│   │   ├── dependencies.py
│   │   └── v1/
│   │       ├── router.py
│   │       ├── auth.py
│   │       ├── users.py
│   │       ├── tasks.py
│   │       ├── lists.py
│   │       ├── habits.py
│   │       ├── reminders.py
│   │       └── sync.py
│   ├── auth/
│   │   ├── password.py
│   │   ├── tokens.py
│   │   └── sessions.py
│   ├── models/
│   │   ├── user.py
│   │   ├── session.py
│   │   ├── task_list.py
│   │   ├── task.py
│   │   ├── habit.py
│   │   ├── habit_entry.py
│   │   ├── reminder.py
│   │   ├── user_settings.py
│   │   ├── device.py
│   │   └── sync_change.py
│   ├── schemas/
│   │   ├── auth.py
│   │   ├── user.py
│   │   ├── task.py
│   │   ├── task_list.py
│   │   ├── habit.py
│   │   ├── reminder.py
│   │   └── sync.py
│   ├── repositories/
│   │   ├── user_repository.py
│   │   ├── task_repository.py
│   │   ├── habit_repository.py
│   │   └── sync_repository.py
│   ├── services/
│   │   ├── auth_service.py
│   │   ├── task_service.py
│   │   ├── habit_service.py
│   │   ├── reminder_service.py
│   │   └── sync_service.py
│   ├── oauth/
│   │   ├── metadata.py
│   │   ├── scopes.py
│   │   └── security.py
│   ├── mcp/
│   │   ├── server.py
│   │   └── tools/
│   │       ├── tasks.py
│   │       ├── habits.py
│   │       └── schedule.py
│   └── utils/
├── migrations/
│   ├── env.py
│   └── versions/
├── tests/
│   ├── conftest.py
│   ├── test_auth.py
│   ├── test_tasks.py
│   ├── test_habits.py
│   ├── test_sync.py
│   └── test_mcp.py
├── .env.example
├── .python-version
├── alembic.ini
├── pyproject.toml
├── requirements.txt
├── uv.lock
└── README.md
```

REST routes and MCP tools call the same services. Services enforce ownership and business rules. Repositories handle persistence. Only the backend connects to PostgreSQL.

## Phase-by-phase checklist

Complete each verification step before moving on. Add automated tests alongside each feature.

### 1. Preserve and reorganize the current app

- [x] Record current web and Android build steps, storage keys, SQLite schema, widget behavior and feature baseline.
- [ ] Back up representative guest data and verify restoration on a test device and browser profile.
- [x] Move the existing client and Android project into `frontend/` together. Update paths and preserve Capacitor configuration.
- [x] Exclude generated builds, APKs, local secrets, caches, `node_modules` and `.venv` from tracking. Preserve existing local artifacts.
- [ ] **Verify** the web build and an Android upgrade retain tasks, habits, streaks, themes and widget behavior.

#### Phase 1 verification

- [x] Git recognized 147 unchanged files moved into `frontend/`. All three APKs remain on disk and are excluded from tracking.
- [x] Built and compared web assets by SHA-256. Restored a synthetic guest backup in an isolated Edge profile and verified both builds at the same origin. Task, list, habit, completion history and theme values matched. The streak showed one day and the calendar rendered.
- [x] Ran Capacitor sync from `frontend/` with SQLite detected. Habit widget storage uses `taskly_habits` for snapshots and pending operations.
- [x] Rebuilt with Gradle offline. Both APKs passed signature verification with the same signing certificate. All 501 unpacked entries matched by SHA-256, including widget code and bundled assets. The packaged APK hashes differ.
- [x] Tested a desktop SQLite backup using the app's exact schema with synthetic records in all four tables. Reopened the backup read-only, compared every record and passed SQLite integrity checks.
- [ ] Android device check — two disposable emulator boots remained offline in ADB. No device data was backed up or modified. On a working test device, restore synthetic records, install the rebuilt APK over the baseline without clearing data, verify tasks, habit history, theme and both widget snapshots, then check queued actions.

#### Phase 1 baseline

- Before moving, run `npm run build` at the root, then `npm run android:sync` to refresh native assets and `.\gradlew.bat assembleDebug` inside `android/`. After moving, start in `frontend/`. Baseline Vite (94 modules) and offline Gradle debug builds passed with matching bundled asset names.
- Browser localStorage uses `taskly.lists`, `taskly.tasks`, `taskly.habits`, `taskly.entries`. Keep the same browser profile, scheme, host and port. Preferences include `taskly-theme`, `taskly-character`, `taskly-custom-colors`, `taskly-pet-size`, `calendar.viewMode` and `streak.view`.
- Android uses `taskly_local` with lists, tasks, habits and entries, each with `id TEXT PRIMARY KEY` and `data TEXT NOT NULL`. Index `entries_habit_date` covers entries(id). Habit history links by habit ID and date. Keep the original package, signing key and HTTPS WebView origin. Never uninstall or clear storage to resolve a signature mismatch.
- Check task completion, list filters, calendar, habit history, streaks, reminders, theme and companion. Task widgets cache lists and tasks in `taskly_widget` and queue additions and toggles for the app. Preserve habit widget configuration and refresh behavior.

### 2. Initialize Python 3.12 and uv

- [x] Initialized with `uv init backend --python 3.12 --bare`, ran `uv python pin 3.12` and set `requires-python` to `>=3.12,<3.13`.
- [x] Added FastAPI, Uvicorn with standard extras and Pydantic Settings with uv. Added pytest, pytest-asyncio, HTTPX and Ruff as development dependencies.
- [x] Managed dependencies in `pyproject.toml`, committed `uv.lock` and generated `requirements.txt` with `uv export --frozen --format requirements-txt --no-dev --no-emit-project -o requirements.txt`.
- [x] **Verified locally** with Python 3.12.16 and uv 0.13.13. A clean `uv sync --locked`, lock check, repeat export comparison, independent hash-checked pip install, runtime imports and `pip check` passed. Development tools were absent from the production environment. Added lock and export checks in `.github/workflows/backend.yml`. First hosted run pending.

### 3. Set up FastAPI and PostgreSQL

- [x] Add SQLAlchemy 2, asyncpg and Alembic. Configure separate development, test and production databases.
- [x] Define environment settings, structured errors, safe logging, allowed origins and `GET /health`.
- [x] Map current local fields to the target models. Define ownership, UUIDs, relationships, indexes, record versions and deletion timestamps.
- [x] **Verify** migrations on a clean database and a populated test database. Rehearse recovery from backup.

Neon project `taskly_app` (Singapore, PostgreSQL 17) has separate branches. Development and test passed database-backed health checks and Alembic schema checks at revision `0002`. Production remains empty until release. Local PostgreSQL 17 recovery tests compared all six tables after restoring a synthetic backup and after upgrading both populated copies. See [database mapping and recovery](docs/database.md).

### 4. Build authentication and guest mode

- [x] Support guest access without a network request. Separate guest and account storage.
- [x] Implement registration, login, refresh, logout and current user under `/api/v1`. Use Argon2id, short-lived access tokens and revocable rotating refresh tokens.
- [x] Protect browser sessions with secure HttpOnly cookies and CSRF controls where applicable. Use OS-backed secure storage on Android.
- [x] **Verify** session expiry, logout, account switching, rate limits and isolation between two users.

Migration 0003 passed on Neon test and development. Five backend tests passed locally. Edge passed the browser session lifecycle and guest regression checks. Android debug compilation passed. Keystore persistence and upgrade behavior still need device verification. See [authentication details](docs/authentication.md). Login screens remain in Phase 6.

### 5. Implement the shared task and habit services

- [x] Add versioned CRUD endpoints for lists, tasks, subtasks, habits and reminders. Support priorities, ordering, completion and bulk creation.
- [x] Record habit entries by local calendar date. Specify time zones, all-day tasks, streak calculations and reminder behavior.
- [x] Validate ownership on reads, writes, parent references and bulk operations.
- [x] **Verify** invalid requests, cross-account access, date boundaries and duplicate retries with API tests.

Phase 5 verification — Neon test and development passed schema checks at revision 0004. Production was left unchanged. The populated migration preserved all six synthetic records. Three simultaneous retries of one two-task batch produced two tasks. The existing frontend build and guest storage regression passed. See [workspace API](docs/api.md) for endpoint contracts, calendar rules and retry keys. Guest data remains on-device.

### 6. Connect the frontend

- [x] Add login, registration and guest entry. Connect the existing React contexts through shared services and an API client.
- [x] Configure `VITE_API_BASE_URL`. Keep database credentials and signing secrets on the server.
- [x] Preserve local reads and writes while adding loading, error and session-expiry states. Keep cloud writes in testing until sync is verified.
- [x] **Web verification** — existing guest records and preferences survived the upgrade check. Registration, login, reload, logout, expiry, guest return and test-only backend operations passed in isolation.
- [x] **Android build** — Capacitor sync and debug assembly passed. The simulated session vault test passed.
- [ ] **Android device verification** — the disposable emulator remained offline. Verify a signed upgrade, guest records, Keystore persistence, sign-in and sign-out with an HTTPS test API on a working device.

See [Phase 6 configuration](docs/authentication.md). Phase 6 kept signed-in edits on-device during integration testing. Phase 7 enables account sync.

### 7. Migrate local data and implement offline sync

- [x] Test the local schema upgrade. Preserve existing IDs or map legacy IDs consistently across related records.
- [x] Offer an explicit first-login import with a preview and skip option. Keep a recoverable copy until counts and relationships match.
- [x] Save local edits and queue entries atomically. Use stable operation IDs, retry backoff and server-side deduplication.
- [x] Implement `POST /api/v1/sync/push` and cursor-based `GET /api/v1/sync/pull`. Include deletion records and a full refresh path for expired cursors.
- [x] Check record versions before overwriting. Preserve conflicting edits for user resolution. Prevent stale updates from restoring deleted tasks.
- [x] Sync on launch, foreground, reconnect, manual refresh and periodically while active. Show pending changes and failures.
- [x] **Verify** interrupted imports, repeat imports, app restarts, concurrent edits, offline deletion and account switching with unsent changes.

Phase 7 verification — 14 backend and 3 frontend tests passed. Browser checks covered guest import, restart with a pending change, conflict resolution, recovery copies and account switching. A standalone SQLite check preserved original records and queued changes after a failed write. Web and Android debug builds passed. Neon test and development are on revision 0005. Production was left unchanged. See the [sync guide](docs/synchronization.md).

- [ ] Verify signed Android upgrade, native SQLite and cross-device synchronization on a working device with an HTTPS endpoint during release testing.

### 8. Complete the website and Android layouts

- [x] Add public website routes for landing, features, download, privacy and terms. Open Android directly into the app experience.
- [x] Under `/app`, support today, upcoming, tasks, completed, calendar, habits, profile and settings views.
- [x] Adapt desktop sidebar and mobile navigation. Preserve themes, companion behavior and keyboard accessibility.
- [x] Cache the browser app shell for offline reloads. Verify responsive layouts, direct links, browser refresh and offline reloads.
- [x] Build the Android debug APK and check drawer dismissal through the JavaScript Back handler.
- [ ] Verify direct app launch, native Back navigation and offline cold startup on Android. ADB listed no connected devices.

Phase 8 verification — All three frontend tests passed. An isolated Edge profile covered the five public and eight workspace routes at 360px and 1280px, drawer focus and alignment, legacy links and two guest tasks retained after an offline reload. The download page points to the web app until an Android release is published.

### 9. Deploy a staging environment

- [x] Configure Vercel with root `frontend`, install `npm ci`, build `npm run build`, output `dist` and SPA rewrites.
- [x] Configure Render with root `backend`, an available Python 3.12 patch, build `pip install -r requirements.txt`, start `uvicorn app.main:app --host 0.0.0.0 --port $PORT` and health path `/health`.
- [x] Create the isolated Neon staging branch, apply revision `0005` and verify the API role has insert and sequence access.
- [x] Configure deployment secrets, allowed web and native origins, HTTPS, migrations and rollback procedures.
- [x] **Verify** deployed API connectivity, authentication, cookie behavior, deep links and migration status before sharing staging builds.

[Staging site](https://taskly-staging-spy18.vercel.app) · [API health](https://taskly-api-staging-spy18.onrender.com/health) · [Deployment and rollback](docs/staging.md)

Phase 9 verification — Both HTTPS health checks passed. Browser checks covered registration, secure HttpOnly Strict cookie rotation, sign-out, sign-in, guest mode and deep links. One sample task synced to Neon at revision 0005. CORS accepted the website and Android origins and rejected an unrelated origin.

### 10. Validate cross-device behavior

- [x] Build an Android test APK against staging. Test a fresh install and an upgrade with existing local data.
- [x] Create a task on the web, complete it offline on Android, reconnect and confirm one completed task on both devices.
- [x] Repeat for lists, subtasks, habits, streaks, reminder edits and deletions. Check widget refresh.
- [x] **Verify** a second account cannot see the first account's local or cloud data. Record results and resolve data-loss or duplication issues.

[Phase 10 test results and APK build instructions](docs/cross-device.md). Widget checks covered native guest snapshots. Signed-in offline cold starts require reconnection for session renewal.

### 11. Finish account management and reminders

- [x] Implement email verification, password recovery, session revocation and account deletion. Define what happens to unsynced local records.
- [x] Add profile, appearance and notification settings. Separate device permissions from account preferences.
- [x] Reschedule native reminders after sync. Explain browser notification limitations and handle permission denial.
- [x] **Verify** expired and reused recovery links, timezone changes, duplicate alerts and revoked sessions.

[Phase 11 setup and verification](docs/account-reminders.md). Local tests used synthetic records and mocked email delivery. Migration 0006 is applied on staging. Live mail delivery still requires provider configuration.

### 12. Add OAuth and MCP

- [x] Choose a maintained OAuth provider or library. Configure authorization code flow with PKCE, consent, metadata, token validation and revocation.
- [x] Expose `/mcp` on Render. Start with scoped task reading, creation, bulk creation, updating and completion through existing services.
- [x] Add connected-app settings and disconnect. Extend to habits, schedules, rescheduling and productivity summaries after basic tools pass.
- [x] **Verify** denied consent, missing scopes, expired tokens, wrong audience, account isolation and idempotent bulk retries.

[MCP setup](docs/mcp.md) · [Protected resource metadata](https://taskly-api-staging-spy18.onrender.com/.well-known/oauth-protected-resource/mcp)

Phase 12 verification — Render and Vercel are live on staging at schema 0007. All 17 backend and 5 frontend tests passed. A synthetic MCP client discovered 11 tools, retried bulk creation without duplicating a task and received HTTP 401 after disconnect. The mobile browser check confirmed scoped consent and disconnect. No personal ChatGPT connection was made.
    
### 13. Test the ChatGPT connection

- [x] Review ChatGPT connection requirements and test staging OAuth with task read/write only. Habit access was denied.
- [x] Check a seven-day roadmap through the staging MCP endpoint. Web and Android matched all seven dates, priorities and 14 subtasks.
- [x] Retry the same batch without duplicates and confirm the disconnected token returns HTTP 401.
- [x] Preserve priorities in the shared client and add a regression test. See [verification instructions](docs/mcp.md#phase-13-verification).
- [ ] External ChatGPT check requires sign-in. Confirm workspace eligibility, connect a limited staging account and create the roadmap from ChatGPT. Repeat client, retry and disconnect checks through that connection.

### 13.1. Interactive ChatGPT widgets and cross-device timers

- [x] Review existing timer habits, offline logging and OAuth permissions.
- [x] Add durable account timers and atomic, retry-safe logging to existing habit history.
- [x] Add an interactive ChatGPT timer with scoped read and control tools.
- [x] Connect web and Android with pause, resume, finish and recovery after reopening.
- [x] Test account isolation, concurrent changes, permissions, builds and timer recovery.
- [x] Verify staging widget delivery and web recovery after reload. Checked widget buttons with a simulated host.
- [x] Verify the staging Android APK on Taskly10. Started through MCP, paused on Android, reloaded, resumed and verified that 61.658 seconds were logged once.
- [x] Deploy staging commit `36370de` to Render and Vercel. Neon revision `0008` preserved the existing counts of 190 tasks, 7 habits and 6 entries.
- [ ] Confirm inline rendering in a connected ChatGPT conversation.

### 14. Prepare production and Android release

- [ ] Run frontend, backend and Android CI checks. Rehearse production migration, database restore and deployment rollback.
- [ ] Configure production domains, secrets, monitoring, backup retention and privacy disclosures.
- [ ] Prepare signed Android builds, protect signing keys and test an upgrade through the intended distribution channel.
- [ ] **Verify** production smoke tests, guest migration, account recovery and sync before public rollout. Publish the website and Android release when approved.

## Decisions to revisit before release

- Choose the production domain, email delivery service and OAuth provider during their respective phases.
- Confirm hosting capacity and costs against actual usage before launch.
- Defer optional social login, WebSockets and additional infrastructure until a concrete need arises.
