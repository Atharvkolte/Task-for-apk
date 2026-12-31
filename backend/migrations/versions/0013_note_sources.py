"""Keep daily, habit and roadmap pages linked to their sources."""

import sqlalchemy as sa
from alembic import op

revision = "0013"
down_revision = "0012"


def upgrade():
    op.add_column("note_pages", sa.Column("source_key", sa.String, nullable=True))


def downgrade():
    op.drop_column("note_pages", "source_key")
