from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from fastapi import HTTPException

from app.timers import WebCommand, timer


@pytest.mark.asyncio
@pytest.mark.parametrize("running", [True, False])
async def test_reset_discards_session_without_logging(running):
    habit = SimpleNamespace(id=uuid4(), name="Focus", type="timer", target=30)
    now = datetime.now(UTC)
    row = SimpleNamespace(started_at=now if running else None, elapsed_ms=4000,
                          finished=False, version=3, day=now.date())
    store = AsyncMock()
    store.one.return_value = habit
    store.rows.return_value = [row]
    with pytest.raises(HTTPException) as stale:
        await timer(store, habit.id, WebCommand(action="reset", version=2))
    assert stale.value.status_code == 409
    result = await timer(store, habit.id, WebCommand(action="reset", version=3))
    assert result["state"] == "idle" and result["elapsed_ms"] == 0
    assert row.started_at is None
    store.entry.assert_not_called()
