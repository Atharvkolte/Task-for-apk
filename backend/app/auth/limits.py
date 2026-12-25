from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import delete
from sqlalchemy.dialects.postgresql import insert

from app.auth.tokens import digest
from app.models import AuthLimit


async def throttle(db, key, limit):
    # Shared across workers. Commit before credential checks so failures count.
    now = datetime.now(UTC)
    await db.execute(delete(AuthLimit).where(AuthLimit.resets_at <= now))
    stmt = insert(AuthLimit).values(
        id=uuid4(), bucket=digest(key), attempts=1, resets_at=now + timedelta(minutes=1)
    )
    count = await db.scalar(
        stmt.on_conflict_do_update(
            index_elements=[AuthLimit.bucket], set_={"attempts": AuthLimit.attempts + 1}
        ).returning(AuthLimit.attempts)
    )
    await db.commit()
    if count > limit:
        raise HTTPException(429, headers={"Retry-After": "60"})
