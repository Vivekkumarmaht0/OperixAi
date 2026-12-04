"""Public, read-only subscription plan catalog."""

from alembic import op

revision = "0002_plan_catalog"
down_revision = "0001_foundation"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.get_bind().exec_driver_sql(
        """
        CREATE TABLE operix.plans (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
            code text NOT NULL CHECK (code ~ '^[a-z][a-z0-9_-]{0,39}$'),
            name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
            interval text NOT NULL CHECK (interval IN ('week', 'month', 'year')),
            price_minor bigint NOT NULL CHECK (price_minor BETWEEN 1 AND 999999999999),
            currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
            provider_plan_id text UNIQUE,
            active boolean NOT NULL DEFAULT false,
            entitlements jsonb NOT NULL,
            version integer NOT NULL CHECK (version > 0),
            created_at timestamptz NOT NULL DEFAULT now(),
            UNIQUE (code, interval, version),
            CHECK (COALESCE(jsonb_typeof(entitlements) = 'object' AND
                jsonb_typeof(entitlements->'agents') = 'number' AND
                jsonb_typeof(entitlements->'team_members') = 'number' AND
                jsonb_typeof(entitlements->'ai_messages') = 'number' AND
                jsonb_typeof(entitlements->'ai_tokens') = 'number' AND
                jsonb_typeof(entitlements->'integrations') = 'number' AND
                jsonb_typeof(entitlements->'knowledge_bytes') = 'number', false)),
            CHECK ((entitlements->>'agents')::bigint BETWEEN 0 AND 9007199254740991 AND
                (entitlements->>'team_members')::bigint BETWEEN 0 AND 9007199254740991 AND
                (entitlements->>'ai_messages')::bigint BETWEEN 0 AND 9007199254740991 AND
                (entitlements->>'ai_tokens')::bigint BETWEEN 0 AND 9007199254740991 AND
                (entitlements->>'integrations')::bigint BETWEEN 0 AND 9007199254740991 AND
                (entitlements->>'knowledge_bytes')::bigint BETWEEN 0 AND 9007199254740991)
        );
        CREATE UNIQUE INDEX plans_active_interval ON operix.plans (code, interval) WHERE active;

        CREATE VIEW operix.public_plans AS
            SELECT id, code, name, interval, price_minor, currency,
                jsonb_build_object(
                    'agents', entitlements->'agents',
                    'team_members', entitlements->'team_members',
                    'ai_messages', entitlements->'ai_messages',
                    'ai_tokens', entitlements->'ai_tokens',
                    'integrations', entitlements->'integrations',
                    'knowledge_bytes', entitlements->'knowledge_bytes'
                ) AS limits
            FROM operix.plans WHERE active;
        REVOKE ALL ON operix.plans, operix.public_plans FROM PUBLIC;
        GRANT SELECT ON operix.public_plans TO operix_runtime;
    """,
        execution_options={"no_parameters": True},
    )


def downgrade() -> None:
    raise RuntimeError("Plan history may contain commercial records. Use a reviewed forward fix.")
