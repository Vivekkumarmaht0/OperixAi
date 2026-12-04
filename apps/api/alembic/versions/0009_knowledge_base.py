"""Tenant-scoped knowledge sources, immutable revisions, and indexed chunks."""

from alembic import op

revision = "0009_knowledge_base"
down_revision = "0008_agent_studio"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.knowledge_sources (
            workspace_id uuid NOT NULL REFERENCES operix.workspaces(id),
            id uuid NOT NULL,
            kind text NOT NULL CHECK (kind IN ('file','website','faq','product','policy')),
            title text NOT NULL CHECK (length(title) BETWEEN 1 AND 160),
            source_url text,
            content text NOT NULL CHECK (length(content) <= 1000000),
            content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
            byte_size integer NOT NULL CHECK (byte_size BETWEEN 0 AND 1048576),
            state text NOT NULL CHECK (state IN ('ready','failed')),
            error_code text,
            revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
            created_by uuid NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,id),
            FOREIGN KEY (workspace_id,created_by) REFERENCES operix.memberships(workspace_id,user_id),
            CHECK ((kind='website') = (source_url IS NOT NULL))
        );
        CREATE TABLE operix.knowledge_chunks (
            workspace_id uuid NOT NULL,
            source_id uuid NOT NULL,
            ordinal integer NOT NULL CHECK (ordinal>=0),
            content text NOT NULL CHECK (length(content) BETWEEN 1 AND 6000),
            content_sha256 text NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,source_id,ordinal),
            FOREIGN KEY (workspace_id,source_id) REFERENCES operix.knowledge_sources(workspace_id,id) ON DELETE CASCADE
        );
        CREATE INDEX knowledge_source_history ON operix.knowledge_sources(workspace_id,updated_at DESC,id DESC);
        CREATE INDEX knowledge_chunk_source ON operix.knowledge_chunks(workspace_id,source_id,ordinal);
        ALTER TABLE operix.knowledge_sources ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.knowledge_sources FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.knowledge_chunks ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.knowledge_chunks FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE,DELETE ON operix.knowledge_sources TO operix_runtime;
        GRANT SELECT,INSERT,DELETE ON operix.knowledge_chunks TO operix_runtime;
        CREATE POLICY knowledge_sources_operator ON operix.knowledge_sources TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK (workspace_id=operix.tenant() AND created_by=operix.actor() AND EXISTS (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY knowledge_chunks_operator ON operix.knowledge_chunks TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        DROP POLICY audit_manager_agent ON operix.audit_logs;
        CREATE POLICY audit_manager_agent ON operix.audit_logs FOR INSERT TO operix_runtime
            WITH CHECK (workspace_id=operix.tenant() AND actor_id=operix.actor() AND (
                (resource_type='agent' AND action IN ('agent.created','agent.activated','agent.paused','agent.draft_saved','agent.published'))
                OR (resource_type='knowledge' AND action IN ('knowledge.created','knowledge.updated','knowledge.deleted','knowledge.tested'))
            ) AND EXISTS (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='manager')
            AND (resource_type<>'agent' OR EXISTS (SELECT FROM operix.agents a WHERE a.workspace_id=operix.tenant() AND a.id=resource_id))
            AND (resource_type<>'knowledge' OR EXISTS (SELECT FROM operix.knowledge_sources k WHERE k.workspace_id=operix.tenant() AND k.id=resource_id)));
    """)


def downgrade() -> None:
    raise RuntimeError("Use a reviewed forward migration to preserve knowledge revisions.")
