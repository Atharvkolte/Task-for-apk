from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import AwareDatetime, Field

from app.api.v1.workspace import Store
from app.schemas.workspace import Input
from app.services.sync import apply_batch, pull_changes

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])


class Operation(Input):
    operation_id: UUID
    entity: Literal["lists", "tasks", "habits", "entries", "pages"]
    id: UUID
    base: int = Field(ge=0, strict=True)
    data: dict | None
    created_at: AwareDatetime | None = None


class Batch(Input):
    operations: list[Operation] = Field(min_length=1, max_length=50)


@router.post("/push")
async def push(body: Batch, store: Store):
    return {"results": await apply_batch(store, body.operations)}


@router.get("/pull")
async def pull(
    store: Store, cursor: Annotated[int, Query(ge=0)] = 0, pages: bool = False
):
    # Same owner lock as REST writes. Never advance beyond uncommitted changes.
    await store.lock()
    return await pull_changes(store, cursor, pages)
