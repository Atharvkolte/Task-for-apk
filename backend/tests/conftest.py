from uuid import uuid4

import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import async_sessionmaker
from starlette.datastructures import State

from app.core.config import settings
from app.db.session import engine_for


@pytest_asyncio.fixture
async def client(monkeypatch):
    from app.main import app

    config = settings()
    monkeypatch.setattr(app, "state", State({"config": config}))
    engine = engine_for(config.direct_database_url)
    try:
        async with engine.connect() as conn:
            outer = await conn.begin()
            monkeypatch.setattr(
                app.state,
                "sessions",
                async_sessionmaker(
                    conn,
                    expire_on_commit=False,
                    join_transaction_mode="create_savepoint",
                ),
                raising=False,
            )
            async with AsyncClient(
                transport=ASGITransport(app=app, client=(uuid4().hex, 123)),
                base_url="https://test/api/v1/",
                headers={"Origin": "http://localhost:5173", "X-Taskly-Client": "web"},
            ) as http:
                yield http
            await outer.rollback()
    finally:
        await engine.dispose()
