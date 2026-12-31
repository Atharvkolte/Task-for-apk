"""Text-only MCP views of Taskly pages, with rich content retained on append."""

import json
import re
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select

from app.models import NotePage
from app.services.sync import PageData

PREFIX = "taskly:rich:v1\n"


def document(body):
    if body.startswith(PREFIX):
        try:
            doc = json.loads(body[len(PREFIX) :])
            if (
                isinstance(doc, dict)
                and doc.get("type") == "doc"
                and isinstance(doc.get("content"), list)
            ):
                return doc
        except (ValueError, RecursionError):
            pass
    return None


def visible_text(body):
    doc = document(body)
    if not doc:
        return body
    parts = []
    stack = [doc]
    while stack:
        node = stack.pop()
        if not isinstance(node, dict):
            continue
        kind = node.get("type")
        attrs = node.get("attrs") or {}
        if kind == "text":
            parts.append(str(node.get("text", "")))
        elif kind in ("pageRef", "taskRef") and isinstance(attrs, dict):
            parts.append(str(attrs.get("label", "")))
        elif kind == "attachment" and isinstance(attrs, dict):
            parts.append("\n[File] " + str(attrs.get("name", "")) + "\n")
        elif kind in (
            "paragraph",
            "heading",
            "hardBreak",
            "codeBlock",
            "detailsSummary",
            "taskItem",
        ):
            parts.append("\n")
            if kind == "taskItem" and isinstance(attrs, dict):
                parts.append("[x] " if attrs.get("checked") else "[ ] ")
        children = node.get("content")
        if isinstance(children, list):
            stack.extend(reversed(children))
    return "".join(parts).strip()


def append_text(body, text):
    if len(text) > 1000000 or "\x00" in text:
        raise HTTPException(422)
    doc = document(body)
    if doc:
        for line in text.split("\n"):
            paragraph = {"type": "paragraph"}
            if line:
                paragraph["content"] = [{"type": "text", "text": line}]
            doc["content"].append(paragraph)
        result = PREFIX + json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    else:
        result = body + ("\n" if body else "") + text
    if len(result.encode("utf-16-le")) > 2000000 or (
        not doc and result.startswith(PREFIX)
    ):
        raise HTTPException(422)
    return result


def summary(row):
    return {
        key: getattr(row, key)
        for key in (
            "id",
            "title",
            "parent_id",
            "icon",
            "favorite",
            "version",
            "updated_at",
        )
    }


async def active_page(store, page_id):
    row = await store.one(NotePage, page_id)
    if row.trash_id:
        raise HTTPException(404)
    return row


def valid_title(value):
    if not value.strip() or len(value.encode("utf-16-le")) > 600 or "\x00" in value:
        raise HTTPException(422)
    return value.strip()


def register_notes(tool, workspace, encode):
    write = ("notes:read", "notes:write")

    @tool(
        "Search active note titles and text. Returns up to 50 pages, without file data.",
        "notes:read",
    )
    async def list_notes(query: str = "", offset: int = 0):
        async with workspace("notes:read") as store:
            if offset < 0:
                raise HTTPException(422)
            statement = (
                select(NotePage)
                .where(
                    NotePage.user_id == store.owner,
                    NotePage.deleted_at.is_(None),
                    NotePage.trash_id.is_(None),
                )
                .order_by(NotePage.updated_at.desc(), NotePage.id)
            )
            term = query.strip().casefold()
            matches = []
            async for row in await store.db.stream_scalars(
                statement.execution_options(yield_per=20)
            ):
                if (
                    term
                    and term not in row.title.casefold()
                    and term not in visible_text(row.body).casefold()
                ):
                    continue
                if offset:
                    offset -= 1
                    continue
                matches.append(summary(row))
                if len(matches) == 51:
                    break
            return encode({"pages": matches[:50], "has_more": len(matches) > 50})

    @tool(
        "Read up to 20,000 characters of note text and its current version. File contents are excluded.",
        "notes:read",
    )
    async def get_note(page_id: UUID, offset: int = 0):
        async with workspace("notes:read") as store:
            if offset < 0:
                raise HTTPException(422)
            page = await active_page(store, page_id)
            text = visible_text(page.body)
            return encode(
                {
                    **summary(page),
                    "text": text[offset : offset + 20000],
                    "has_more": len(text) > offset + 20000,
                }
            )

    @tool(
        "Create a note or subpage from plain text. Reuse the same idempotency key for retries.",
        *write,
    )
    async def create_note(
        title: str, idempotency_key: str, text: str = "", parent_id: UUID | None = None
    ):
        async with workspace(*write) as store:
            if not re.fullmatch(r"[a-zA-Z0-9._:-]{1,100}", idempotency_key):
                raise HTTPException(422)
            if parent_id:
                await active_page(store, parent_id)
            data = PageData(
                title=valid_title(title),
                body=append_text("", text),
                icon="📝",
                parent_id=parent_id,
            )
            rows = await store.create(
                NotePage, [data], "mcp:" + idempotency_key, "notes"
            )
            if rows[0].trash_id:
                raise HTTPException(409)
            return encode(summary(rows[0]))

    @tool(
        "Rename a note or append plain text, preserving existing content. Supply the version returned by get_note.",
        *write,
    )
    async def update_note(
        page_id: UUID, version: int, title: str | None = None, append: str = ""
    ):
        async with workspace(*write) as store:
            page = await active_page(store, page_id)
            if page.version != version:
                raise HTTPException(409)
            if title is None and not append:
                raise HTTPException(422)
            if title is not None:
                page.title = valid_title(title)
            if append:
                page.body = append_text(page.body, append)
            await store.db.flush()
            return encode(summary(page))
