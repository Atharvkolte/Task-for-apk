"""Index active dated tasks for the calendar."""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade():
    op.create_index(
        "ix_tasks_active_due",
        "tasks",
        ["user_id", "due_date"],
        postgresql_where=sa.text("deleted_at IS NULL AND due_date IS NOT NULL"),
    )


def downgrade():
    op.drop_index("ix_tasks_active_due", table_name="tasks")
