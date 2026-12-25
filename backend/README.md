# Taskly backend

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
`python -m pip check`. The API entry point is planned for Phase 3.
