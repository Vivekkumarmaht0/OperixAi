"""Private owner assistant history and confirmed action proposals."""

from alembic import op

revision = "0007_owner_assistant"
down_revision = "0006_agent_manager_audit"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.assistant_conversations (
            workspace_id uuid NOT NULL,
            owner_id uuid NOT NULL,
            id uuid NOT NULL,
            title text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,owner_id,id),
            FOREIGN KEY (workspace_id,owner_id) REFERENCES operix.memberships(workspace_id,user_id)
        );
        CREATE TABLE operix.assistant_turns (
            workspace_id uuid NOT NULL,
            owner_id uuid NOT NULL,
            conversation_id uuid NOT NULL,
            id uuid NOT NULL,
            prompt text NOT NULL CHECK (length(prompt) BETWEEN 1 AND 2000),
            answer text,
            state text NOT NULL CHECK (state IN ('pending','completed','failed')),
            proposal jsonb,
            action_completed boolean NOT NULL DEFAULT false,
            lease_id uuid NOT NULL,
            expires_at timestamptz NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,owner_id,id),
            FOREIGN KEY (workspace_id,owner_id,conversation_id)
                REFERENCES operix.assistant_conversations(workspace_id,owner_id,id)
        );
        CREATE INDEX assistant_history ON operix.assistant_turns
            (workspace_id,owner_id,conversation_id,created_at,id);
        ALTER TABLE operix.assistant_conversations ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.assistant_conversations FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.assistant_turns ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.assistant_turns FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE ON operix.assistant_conversations,operix.assistant_turns TO operix_runtime;
        CREATE POLICY owner_assistant_conversations ON operix.assistant_conversations TO operix_runtime
            USING (workspace_id=operix.tenant() AND owner_id=operix.actor() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'))
            WITH CHECK (workspace_id=operix.tenant() AND owner_id=operix.actor() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'));
        CREATE POLICY owner_assistant_turns ON operix.assistant_turns TO operix_runtime
            USING (workspace_id=operix.tenant() AND owner_id=operix.actor() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'))
            WITH CHECK (workspace_id=operix.tenant() AND owner_id=operix.actor() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'));
    """)


def downgrade() -> None:
    raise RuntimeError("Use a reviewed forward migration to preserve owner conversation history.")
