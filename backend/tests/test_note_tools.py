import json

from app.services.note_tools import PREFIX, append_text, visible_text


def test_rich_note_append_preserves_attachments_and_hides_file_data():
    doc = {
        "type": "doc",
        "attrs": {"cover": "lake"},
        "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": "Original"}]},
            {"type": "attachment", "attrs": {"name": "draft.txt", "data": "private"}},
        ],
    }
    result = append_text(PREFIX + json.dumps(doc), "New line")
    saved = json.loads(result[len(PREFIX) :])
    assert saved["content"][:2] == doc["content"]
    assert saved["attrs"] == doc["attrs"]
    text = visible_text(result)
    assert "Original" in text and "New line" in text and "draft.txt" in text
    assert "private" not in text
