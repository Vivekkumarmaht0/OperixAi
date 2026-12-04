"""Publish the approved plan matrix and add tenant-scoped quota storage."""

from pathlib import Path

from alembic import op

revision = "0005_plan_quotas"
down_revision = "0004_billing_write_fence"
branch_labels = None
depends_on = None


def upgrade() -> None:
    sql = Path(__file__).with_name("0005_plan_quotas.sql").read_text(encoding="utf-8")
    op.get_bind().exec_driver_sql(sql, execution_options={"no_parameters": True})


def downgrade() -> None:
    raise RuntimeError(
        "Use a reviewed forward migration to preserve subscription and usage history."
    )
