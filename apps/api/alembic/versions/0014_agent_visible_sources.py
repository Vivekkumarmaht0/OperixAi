"""Explicit approval of knowledge sources for customer-facing agents."""

from alembic import op

revision = "0014_agent_visible_sources"
down_revision = "0013_website_widget"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("ALTER TABLE operix.knowledge_sources ADD COLUMN agent_visible boolean NOT NULL DEFAULT false")


def downgrade() -> None:
    raise RuntimeError("Source publication requires a reviewed forward migration.")
