"""Workspace billing intents, verified periods and webhook deduplication."""

from pathlib import Path

from alembic import op

revision = "0003_subscriptions"
down_revision = "0002_plan_catalog"
branch_labels = None
depends_on = None


def upgrade() -> None:
    sql = Path(__file__).with_name("0003_subscriptions.sql").read_text(encoding="utf-8")
    op.get_bind().exec_driver_sql(sql, execution_options={"no_parameters": True})


def downgrade() -> None:
    raise RuntimeError("Use a reviewed forward migration to preserve billing evidence.")
