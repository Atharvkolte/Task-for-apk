import ssl

from fastapi import Request
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool


def engine_for(secret):
    url = make_url(secret.get_secret_value()).set(drivername="postgresql+asyncpg")
    options = {"timeout": 10, "command_timeout": 30}
    if url.host not in {"localhost", "127.0.0.1", "::1"}:
        options["ssl"] = ssl.create_default_context()
    return create_async_engine(
        url.set(query={}),
        connect_args=options,
        poolclass=NullPool,
        hide_parameters=True,
    )


async def get_session(request: Request):
    async with request.app.state.sessions() as session:
        yield session
