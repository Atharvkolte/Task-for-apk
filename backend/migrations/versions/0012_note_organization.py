"""Sync page favorites and sibling order."""

import sqlalchemy as sa
from alembic import op

revision = "0012"
down_revision = "0011"


def upgrade():
    op.add_column(
        "note_pages",
        sa.Column("favorite", sa.Boolean, nullable=False, server_default="false"),
    )
    op.add_column(
        "note_pages",
        sa.Column("position", sa.Integer, nullable=False, server_default="0"),
    )


def downgrade():
    op.drop_column("note_pages", "position")
    op.drop_column("note_pages", "favorite")
