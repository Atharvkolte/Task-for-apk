# Taskly staging

Use synthetic data only. Registration is open. The canonical web origin is
[Taskly staging](https://taskly-staging-spy18.vercel.app). Other preview aliases
are outside the API origin allowlist. Use the dedicated staging projects only.

## Deployment

The first release used commit `0cde3b1` on `online_plugins` in
`Atharvkolte/Task-for-apk`. Record the current commit, service deployment IDs
and Alembic revision before each subsequent release.

- [Render](https://dashboard.render.com/web/srv-dcn654ivcj2c73cmlnbg) runs the API on the free Singapore plan. Auto-deploy is off. Deploy the reviewed commit manually. The root Blueprint documents the configuration. Do not apply it to create a duplicate service.
- Vercel project `taskly-staging-spy18` in team `spy18` builds the same Git SHA from `frontend`. Deploy explicitly to this project's stable alias. The project is dedicated to staging. Its default deployment target does not serve Taskly production.
- Keep the web API base at `/api/v1` and test workspace disabled. The staging rewrites in `frontend/vercel.json` proxy the API and health check over HTTPS. Replace these destinations before a production release. Android test builds use `https://taskly-api-staging-spy18.onrender.com/api/v1` directly.
- Render uses `ENVIRONMENT=production` for deployed safeguards, a staging-only JWT secret and exact origins for the canonical website and `https://localhost`. The pooled and direct URLs both reference the staging API role. Keep credentials in Render. Never put server credentials in Vite variables.
- Check [direct health](https://taskly-api-staging-spy18.onrender.com/health) and [proxied health](https://taskly-staging-spy18.vercel.app/health). Allow time for a free service to wake up. Test sign-in, refresh, logout and a synced task on the canonical origin.

## Migrations and recovery

Neon project `taskly_app`, branch `staging` (`br-sweet-feather-brz1x85k`),
database `taskly`. Initial revision `0005` was installed from Alembic's offline
SQL in one transaction. The runtime role is `taskly_staging_api`.

1. Confirm the staging branch ID and both endpoint hosts in Neon. Take a recovery branch and a [verified backup](database.md) before schema changes. Rehearse migrations on a separate copy first.
2. From `backend` in an isolated shell, inject staging settings including matching pooled and direct URLs for the migration owner. Run `uv run alembic current`, review the upgrade and run `uv run alembic upgrade head` once. Check `uv run alembic current`, `uv run alembic check` and runtime grants for new tables and sequences. Keep owner credentials out of the service.
3. Roll out compatible API changes first, then the frontend. Repeat the checks above. Close old staging tabs and reopen to activate the updated offline shell. Preserve browser storage and pending edits.
4. For an app regression, restore the prior compatible Vercel deployment and Render commit. On the first release, suspend a faulty service if no known-good release exists. Preserve the database. For a schema issue, pause writes, snapshot current state and repair forward on a recovery branch. Reconcile newer writes and verify record counts before switching both database URLs together. Never reset a live branch or blindly downgrade.

