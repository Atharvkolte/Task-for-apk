import logging
import os
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.session import engine_for
from app.models import Task, TaskList, User


@pytest.mark.asyncio
async def test_health_and_errors(monkeypatch, caplog):
    monkeypatch.setenv("ENVIRONMENT", "test")
    for key in ("DATABASE_URL", "DIRECT_DATABASE_URL"):
        monkeypatch.setenv(key, "postgresql://localhost/taskly_test")
    monkeypatch.setenv("JWT_SECRET_KEY", "test-only-" * 5)
    from app.main import app

    session = AsyncMock()
    session.__aenter__.return_value = session
    monkeypatch.setattr(app.state, "sessions", lambda: session, raising=False)
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/health", headers={"Origin": "https://localhost"})
        assert response.json() == {"status": "ok"}
        assert response.headers["access-control-allow-origin"] == "https://localhost"
        assert response.headers["x-request-id"]
        missing = await client.get(
            "/missing", headers={"Origin": "https://other.invalid"}
        )
        assert missing.status_code == 404
        assert missing.json()["error"]["code"] == "http_404"
        assert "access-control-allow-origin" not in missing.headers
        session.execute.side_effect = RuntimeError("sensitive-value")
        with caplog.at_level(logging.WARNING):
            failure = await client.get("/health")
        assert failure.status_code == 503
        assert failure.json()["error"]["code"] == "database_unavailable"
        assert "sensitive-value" not in failure.text + caplog.text


@pytest.mark.asyncio
@pytest.mark.skipif(
    os.getenv("ENVIRONMENT") != "test", reason="Needs migrated test database"
)
async def test_version_and_list_ownership():
    engine = engine_for(settings().direct_database_url)
    try:
        async with AsyncSession(engine) as db:
            owner, other = [
                User(email=f"{uuid4()}@example.invalid", password_hash="fixture")
                for _ in range(2)
            ]
            db.add_all([owner, other])
            await db.flush()
            tasks = TaskList(user_id=owner.id, name="Work")
            db.add(tasks)
            await db.flush()
            tasks.name = "Updated"
            await db.flush()
            assert tasks.version == 2
            db.add(Task(user_id=other.id, list_id=tasks.id, title="Invalid"))
            with pytest.raises(IntegrityError) as failure:
                await db.flush()
            assert failure.value.orig.sqlstate == "23503"
            await db.rollback()
    finally:
        await engine.dispose()
