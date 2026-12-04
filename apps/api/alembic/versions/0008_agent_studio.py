"""Revisioned agent drafts, immutable published versions and sandbox test metrics."""

from alembic import op

revision = "0008_agent_studio"
down_revision = "0007_owner_assistant"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE operix.agents
            ADD COLUMN draft_config jsonb,
            ADD COLUMN draft_revision integer NOT NULL DEFAULT 1 CHECK (draft_revision>0),
            ADD COLUMN published_version uuid;
        CREATE TABLE operix.agent_versions (
            workspace_id uuid NOT NULL,
            agent_id uuid NOT NULL,
            id uuid NOT NULL,
            version_number integer NOT NULL CHECK (version_number>0),
            source_revision integer NOT NULL CHECK (source_revision>0),
            config jsonb NOT NULL,
            created_by uuid NOT NULL,
            published_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,agent_id,id),
            UNIQUE (workspace_id,id),
            UNIQUE (workspace_id,agent_id,version_number),
            FOREIGN KEY (workspace_id,agent_id) REFERENCES operix.agents(workspace_id,id),
            FOREIGN KEY (workspace_id,created_by) REFERENCES operix.memberships(workspace_id,user_id)
        );
        ALTER TABLE operix.agents ADD CONSTRAINT agent_current_version
            FOREIGN KEY (workspace_id,id,published_version)
            REFERENCES operix.agent_versions(workspace_id,agent_id,id);
        CREATE TABLE operix.agent_test_runs (
            workspace_id uuid NOT NULL,
            agent_id uuid NOT NULL,
            id uuid NOT NULL,
            draft_revision integer NOT NULL,
            prompt text NOT NULL,
            answer text,
            state text NOT NULL CHECK (state IN ('pending','completed','failed')),
            config jsonb NOT NULL,
            handoff_requested boolean NOT NULL DEFAULT false,
            tool_trace jsonb NOT NULL DEFAULT '[]'::jsonb,
            latency_ms integer CHECK (latency_ms>=0),
            input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens>=0),
            output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens>=0),
            expires_at timestamptz NOT NULL DEFAULT now()+interval '2 minutes',
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,id),
            FOREIGN KEY (workspace_id,agent_id) REFERENCES operix.agents(workspace_id,id)
        );
        CREATE INDEX agent_test_history ON operix.agent_test_runs(workspace_id,agent_id,created_at DESC);
        ALTER TABLE operix.agent_versions ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.agent_versions FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.agent_test_runs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.agent_test_runs FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT ON operix.agent_versions TO operix_runtime;
        GRANT SELECT,INSERT,UPDATE ON operix.agent_test_runs TO operix_runtime;
        CREATE POLICY agent_versions_operator ON operix.agent_versions TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK (workspace_id=operix.tenant() AND created_by=operix.actor() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY agent_test_operator ON operix.agent_test_runs TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        DROP POLICY audit_manager_agent ON operix.audit_logs;
        CREATE POLICY audit_manager_agent ON operix.audit_logs FOR INSERT TO operix_runtime
            WITH CHECK (
                workspace_id=operix.tenant() AND actor_id=operix.actor() AND resource_type='agent'
                AND action IN ('agent.created','agent.activated','agent.paused','agent.draft_saved','agent.published')
                AND EXISTS (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='manager')
                AND EXISTS (SELECT FROM operix.agents a WHERE a.workspace_id=operix.tenant() AND a.id=resource_id)
            );
    """)


def downgrade() -> None:
    raise RuntimeError("Use a reviewed forward migration to preserve published agent history.")
