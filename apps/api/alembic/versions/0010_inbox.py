"""Tenant-scoped inbox conversations and messages."""
from alembic import op

revision = "0010_inbox"
down_revision = "0009_knowledge_base"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.inbox_threads (
            workspace_id uuid NOT NULL REFERENCES operix.workspaces(id),
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            channel text NOT NULL CHECK (channel IN ('website','whatsapp','instagram','messenger','email')),
            customer_name text NOT NULL CHECK (length(customer_name) BETWEEN 1 AND 120),
            customer_contact text NOT NULL DEFAULT '' CHECK (length(customer_contact) <= 255),
            subject text NOT NULL DEFAULT '' CHECK (length(subject) <= 200),
            mode text NOT NULL DEFAULT 'human' CHECK (mode IN ('human','ai')),
            status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
            assignee_id uuid,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,id),
            FOREIGN KEY (workspace_id,assignee_id) REFERENCES operix.memberships(workspace_id,user_id)
        );
        CREATE INDEX inbox_threads_recent ON operix.inbox_threads(workspace_id,updated_at DESC,id);
        CREATE TABLE operix.inbox_messages (
            workspace_id uuid NOT NULL,
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            thread_id uuid NOT NULL,
            kind text NOT NULL CHECK (kind IN ('customer','human','note','ai')),
            body text NOT NULL CHECK (length(body) BETWEEN 1 AND 10000),
            actor_id uuid,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY (workspace_id,id),
            FOREIGN KEY (workspace_id,thread_id) REFERENCES operix.inbox_threads(workspace_id,id),
            FOREIGN KEY (workspace_id,actor_id) REFERENCES operix.memberships(workspace_id,user_id)
        );
        CREATE INDEX inbox_messages_history ON operix.inbox_messages(workspace_id,thread_id,created_at,id);
        ALTER TABLE operix.inbox_threads ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.inbox_threads FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.inbox_messages ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.inbox_messages FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE ON operix.inbox_threads TO operix_runtime;
        GRANT SELECT,INSERT ON operix.inbox_messages TO operix_runtime;
        CREATE POLICY inbox_threads_member ON operix.inbox_threads TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id));
        CREATE POLICY inbox_messages_member ON operix.inbox_messages TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id));
    """)


def downgrade() -> None:
    raise RuntimeError("Inbox history requires a reviewed forward migration.")
