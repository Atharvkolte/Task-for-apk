"""Optional task-to-page link. Deleting a task never cascades to a page."""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"


def upgrade():
    op.add_column("tasks", sa.Column("note_page_id", sa.Uuid, nullable=True))


def downgrade():
    op.drop_column("tasks", "note_page_id")
