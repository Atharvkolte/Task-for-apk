"""Independent note pages with owner-scoped change tracking."""

import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"


def upgrade():
    # Soft parent references allow offline children to outlive deleted parents.
    op.create_table(
        "note_pages",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("parent_id", sa.Uuid),
        sa.Column("title", sa.String, nullable=False),
        sa.Column("icon", sa.String, nullable=False),
        sa.Column("body", sa.String, nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
    )
    op.create_index("ix_note_pages_user_id", "note_pages", ["user_id"])
    op.execute("""CREATE TRIGGER mark_sync AFTER INSERT OR UPDATE ON note_pages
                  FOR EACH ROW EXECUTE FUNCTION taskly_mark_change('pages')""")


def downgrade():
    op.drop_table("note_pages")
