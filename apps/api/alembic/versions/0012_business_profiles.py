"""Resumable owner onboarding profile scoped to one workspace."""

from alembic import op

revision = "0012_business_profiles"
down_revision = "0011_workflows"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.business_profiles (
            workspace_id uuid PRIMARY KEY REFERENCES operix.workspaces(id),
            data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data)='object'),
            step integer NOT NULL DEFAULT 1 CHECK (step BETWEEN 1 AND 4),
            revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
            completed_at timestamptz,
            updated_at timestamptz NOT NULL DEFAULT now()
        );
        ALTER TABLE operix.business_profiles ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.business_profiles FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE ON operix.business_profiles TO operix_runtime;
        CREATE POLICY business_profile_owner ON operix.business_profiles TO operix_runtime
            USING (workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'))
            WITH CHECK (workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role='owner'));
    """)


def downgrade() -> None:
    raise RuntimeError("Business profiles require a reviewed forward migration.")
