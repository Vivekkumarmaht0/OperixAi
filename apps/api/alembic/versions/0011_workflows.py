"""Scoped internal workflow definitions, executions and notifications."""

from alembic import op

revision = "0011_workflows"
down_revision = "0010_inbox"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.workflows (
            workspace_id uuid NOT NULL REFERENCES operix.workspaces(id),
            id uuid NOT NULL,
            name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
            trigger_kind text NOT NULL CHECK (trigger_kind IN ('manual','inbox_created')),
            condition_contains text NOT NULL DEFAULT '' CHECK (length(condition_contains) <= 100),
            notification_text text NOT NULL CHECK (length(notification_text) BETWEEN 1 AND 500),
            requires_approval boolean NOT NULL DEFAULT false,
            enabled boolean NOT NULL DEFAULT false,
            revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
            created_by uuid NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,id),
            FOREIGN KEY (workspace_id,created_by) REFERENCES operix.memberships(workspace_id,user_id)
        );
        CREATE INDEX workflows_trigger ON operix.workflows(workspace_id,trigger_kind,id) WHERE enabled;
        CREATE TABLE operix.workflow_runs (
            workspace_id uuid NOT NULL,
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            workflow_id uuid NOT NULL,
            workflow_revision integer NOT NULL,
            trigger_key uuid NOT NULL,
            input_digest text NOT NULL CHECK (input_digest ~ '^[0-9a-f]{64}$'),
            trigger_kind text NOT NULL CHECK (trigger_kind IN ('manual','inbox_created')),
            state text NOT NULL CHECK (state IN ('completed','skipped','pending_approval','rejected','failed')),
            notification_text text NOT NULL CHECK (length(notification_text) BETWEEN 1 AND 500),
            attempts integer NOT NULL DEFAULT 1 CHECK (attempts BETWEEN 1 AND 5),
            created_at timestamptz NOT NULL DEFAULT now(),
            finished_at timestamptz,
            decided_by uuid,
            PRIMARY KEY (workspace_id,id),
            UNIQUE (workspace_id,workflow_id,trigger_key),
            FOREIGN KEY (workspace_id,workflow_id) REFERENCES operix.workflows(workspace_id,id),
            FOREIGN KEY (workspace_id,decided_by) REFERENCES operix.memberships(workspace_id,user_id)
        );
        CREATE INDEX workflow_runs_recent ON operix.workflow_runs(workspace_id,created_at DESC,id);
        CREATE TABLE operix.workflow_notifications (
            workspace_id uuid NOT NULL,
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            run_id uuid NOT NULL,
            body text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,id),
            UNIQUE (workspace_id,run_id),
            FOREIGN KEY (workspace_id,run_id) REFERENCES operix.workflow_runs(workspace_id,id)
        );
        CREATE INDEX workflow_notifications_recent ON operix.workflow_notifications(workspace_id,created_at DESC,id);
        ALTER TABLE operix.workflows ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.workflows FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.workflow_runs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.workflow_runs FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.workflow_notifications ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.workflow_notifications FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE ON operix.workflows TO operix_runtime;
        GRANT SELECT,INSERT,UPDATE ON operix.workflow_runs TO operix_runtime;
        GRANT SELECT,INSERT ON operix.workflow_notifications TO operix_runtime;
        CREATE POLICY workflows_read ON operix.workflows FOR SELECT TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY workflows_owner_insert ON operix.workflows FOR INSERT TO operix_runtime
            WITH CHECK (workspace_id=operix.tenant() AND created_by=operix.actor() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'));
        CREATE POLICY workflows_owner_update ON operix.workflows FOR UPDATE TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role='owner'))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role='owner'));
        CREATE POLICY workflow_runs_read ON operix.workflow_runs FOR SELECT TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY workflow_runs_create ON operix.workflow_runs FOR INSERT TO operix_runtime
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY workflow_runs_owner_update ON operix.workflow_runs FOR UPDATE TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role='owner'))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role='owner'));
        CREATE POLICY workflow_notifications_read ON operix.workflow_notifications FOR SELECT TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY workflow_notifications_create ON operix.workflow_notifications FOR INSERT TO operix_runtime
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS (SELECT FROM operix.my_workspaces() m
                WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
    """)


def downgrade() -> None:
    raise RuntimeError("Workflow history requires a reviewed forward migration.")
