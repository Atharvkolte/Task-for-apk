"""Track workspace changes and acknowledged offline operations."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

TABLES = {
    "task_lists": "lists",
    "tasks": "tasks",
    "habits": "habits",
    "habit_entries": "entries",
    "subtasks": "tasks",
}


def upgrade():
    op.create_table(
        "sync_changes",
        sa.Column("seq", sa.BigInteger, primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("entity", sa.String, nullable=False),
        sa.Column("record_id", sa.Uuid, nullable=False),
        sa.UniqueConstraint("user_id", "entity", "record_id"),
    )
    op.create_index("ix_sync_owner_seq", "sync_changes", ["user_id", "seq"])
    op.create_table(
        "sync_receipts",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column("user_id", sa.Uuid, sa.ForeignKey("users.id"), nullable=False),
        sa.Column("operation_id", sa.Uuid, nullable=False),
        sa.Column("fingerprint", sa.String, nullable=False),
        sa.Column("result", JSONB, nullable=False),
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
        sa.UniqueConstraint("user_id", "operation_id"),
    )
    op.create_index("ix_sync_receipts_user_id", "sync_receipts", ["user_id"])
    op.execute("""
    CREATE FUNCTION taskly_mark_change() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target uuid;
    BEGIN
        IF TG_TABLE_NAME = 'subtasks' THEN target := NEW.task_id;
        ELSE target := NEW.id;
        END IF;
        INSERT INTO sync_changes (user_id, entity, record_id)
        VALUES (NEW.user_id, TG_ARGV[0], target)
        ON CONFLICT (user_id,entity,record_id) DO UPDATE SET seq=EXCLUDED.seq;
        RETURN NEW;
    END $$;
    """)
    for table, entity in TABLES.items():
        op.execute(f"""CREATE TRIGGER mark_sync AFTER INSERT OR UPDATE ON {table}
                    FOR EACH ROW EXECUTE FUNCTION taskly_mark_change('{entity}')""")
        if table != "subtasks":
            op.execute(f"""INSERT INTO sync_changes(user_id,entity,record_id)
                          SELECT user_id,'{entity}',id FROM {table}""")


def downgrade():
    for table in TABLES:
        op.execute(f"DROP TRIGGER mark_sync ON {table}")
    op.execute("DROP FUNCTION taskly_mark_change()")
    op.drop_table("sync_changes")
    op.drop_table("sync_receipts")
