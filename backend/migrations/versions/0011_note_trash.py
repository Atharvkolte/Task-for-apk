"""Recoverable groups of deleted note pages."""

import sqlalchemy as sa
from alembic import op

revision = "0011"
down_revision = "0010"


def upgrade():
    op.add_column("note_pages", sa.Column("trash_id", sa.Uuid, nullable=True))


def downgrade():
    op.drop_column("note_pages", "trash_id")
