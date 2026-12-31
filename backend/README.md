# Taskly backend

See [authentication setup](../docs/authentication.md) for the required JWT_SECRET_KEY and client contract.

See [workspace API](../docs/api.md) for task, list, subtask, reminder and habit endpoints and retry rules.

Run these commands from `backend/` using uv and Python 3.12.

```sh
uv sync --locked
uv run python --version
```

Use `uv add` for runtime packages and `uv add --dev` for development tools.
After changing dependencies, regenerate the production export and commit it
alongside `pyproject.toml` and `uv.lock`.

```sh
uv lock --check
uv export --frozen --format requirements-txt --no-dev --no-emit-project -o requirements.txt
```

For a production installation in an empty Python 3.12 virtual environment,
run `python -m pip install --require-hashes -r requirements.txt` followed by
`python -m pip check`.

## Start the API

Use the ignored `.env` for development and `.env.test` for testing. For a new
checkout copy `.env.example` into each and supply the corresponding Neon
branch's pooled and direct URLs. Process environment variables take precedence.
Clear any inherited connection variables before switching environments.

```powershell
$env:ENVIRONMENT = "development"
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --no-access-log
```

Open http://127.0.0.1:8000/docs or GET http://127.0.0.1:8000/health.
Health checks query PostgreSQL and return 503 on connection failure.
Keep access logging disabled to avoid recording query strings.

## Run checks in a separate PowerShell session

```powershell
$env:ENVIRONMENT = "test"
uv run alembic upgrade head
uv run alembic check
uv run python -m pytest -q
uv run ruff check app migrations tests
```

For production set `ENVIRONMENT=production` and inject both URLs and
`ALLOWED_ORIGINS` (JSON array of explicit website and Android origins)
through the deployment environment. No dotenv file is loaded in production.
Run migrations separately before serving traffic. See [data mapping](../docs/database.md).
