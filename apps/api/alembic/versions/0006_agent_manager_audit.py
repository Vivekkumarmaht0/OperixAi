"""Allow managers to audit their own agent registration and state changes."""

from alembic import op

revision = "0006_agent_manager_audit"
down_revision = "0005_plan_quotas"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE POLICY audit_manager_agent ON operix.audit_logs FOR INSERT TO operix_runtime
        WITH CHECK (
            workspace_id=operix.tenant() AND actor_id=operix.actor()
            AND resource_type='agent' AND action IN ('agent.created','agent.activated','agent.paused')
            AND EXISTS (
                SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='manager'
            )
            AND EXISTS (
                SELECT FROM operix.agents a
                WHERE a.workspace_id=operix.tenant() AND a.id=resource_id
            )
        )
    """)


def downgrade() -> None:
    op.execute("DROP POLICY audit_manager_agent ON operix.audit_logs")
