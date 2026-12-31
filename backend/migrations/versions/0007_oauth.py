"""Store public client registrations and hashed, revocable grants."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"


def base():
    return [
        sa.Column("id", sa.Uuid(), primary_key=True),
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
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
    ]


def upgrade():
    op.create_table(
        "oauth_clients",
        *base(),
        sa.Column("scope", sa.String(), nullable=False),
        sa.Column("redirect", sa.String(), nullable=False),
    )
    op.create_table(
        "oauth_grants",
        *base(),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id")),
        sa.Column(
            "client_id", sa.Uuid(), sa.ForeignKey("oauth_clients.id"), nullable=False
        ),
        *(
            sa.Column(name, sa.String(), nullable=False)
            for name in ("resource", "scope", "challenge")
        ),
        sa.Column("state", sa.String()),
        *(
            sa.Column(name, sa.String(), unique=True)
            for name in ("flow", "code", "access", "refresh")
        ),
        sa.Column("expires", sa.DateTime(timezone=True), nullable=False),
        sa.Column("access_until", sa.DateTime(timezone=True)),
    )
    op.create_index("ix_oauth_grants_user_id", "oauth_grants", ["user_id"])


def downgrade():
    op.drop_table("oauth_grants")
    op.drop_table("oauth_clients")
