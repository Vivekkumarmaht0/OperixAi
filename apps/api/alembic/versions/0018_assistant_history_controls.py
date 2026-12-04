"""Clear deleted assistant transcripts and keep a replay fence."""

from alembic import op

revision = "0018_assistant_history_controls"
down_revision = "0017_full_website_scans"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE operix.assistant_conversations ADD COLUMN deleted_at timestamptz;
        GRANT DELETE ON operix.assistant_turns TO operix_runtime;
    """)


def downgrade() -> None:
    raise RuntimeError("Use a forward migration to preserve assistant deletion markers.")
