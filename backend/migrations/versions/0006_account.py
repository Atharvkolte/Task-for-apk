"""Add optional profile and one-time email actions without rewriting workspaces."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"


def upgrade():
    op.add_column("users", sa.Column("display_name", sa.String()))
    op.add_column("users", sa.Column("verified_at", sa.DateTime(timezone=True)))
    op.add_column(
        "users",
        sa.Column(
            "reminders_enabled", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
    )
    for action in ("verify", "reset"):
        op.add_column("users", sa.Column(action + "_digest", sa.String()))
        op.create_unique_constraint(
            "users_" + action + "_digest_key", "users", [action + "_digest"]
        )
        op.add_column("users", sa.Column(action + "_until", sa.DateTime(timezone=True)))


def downgrade():
    for name in (
        "verify_until",
        "verify_digest",
        "reset_until",
        "reset_digest",
        "reminders_enabled",
        "verified_at",
        "display_name",
    ):
        op.drop_column("users", name)
