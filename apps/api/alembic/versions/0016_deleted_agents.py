"""Retain agent history while disabling deleted agents."""

from alembic import op

revision = "0016_deleted_agents"
down_revision = "0015_website_crawls"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE operix.agents ADD COLUMN deleted_at timestamptz,
        ADD CONSTRAINT deleted_agents_inactive CHECK (deleted_at IS NULL OR NOT active)
    """)


def downgrade() -> None:
    op.execute("""
        ALTER TABLE operix.agents DROP CONSTRAINT deleted_agents_inactive, DROP COLUMN deleted_at
    """)
