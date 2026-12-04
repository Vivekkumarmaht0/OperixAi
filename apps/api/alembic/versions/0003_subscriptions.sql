CREATE TABLE operix.subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL REFERENCES operix.workspaces(id),
    plan_id uuid NOT NULL REFERENCES operix.plans(id),
    plan_name text NOT NULL,
    interval text NOT NULL CHECK (interval IN ('week', 'month', 'year')),
    provider_plan_id text NOT NULL,
    provider_subscription_id text UNIQUE,
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    currency char(3) NOT NULL CHECK (currency = 'INR'),
    features jsonb NOT NULL CHECK (jsonb_typeof(features) = 'array'),
    mode text NOT NULL CHECK (mode IN ('sandbox', 'razorpay_test')),
    state text NOT NULL DEFAULT 'provisioning' CHECK (state IN (
        'provisioning', 'pending', 'active', 'past_due', 'cancelled', 'completed', 'failed', 'paused'
    )),
    checkout_url text,
    last_event_at timestamptz,
    last_event_rank integer NOT NULL DEFAULT 0,
    period_start timestamptz,
    paid_through timestamptz,
    cancel_requested boolean NOT NULL DEFAULT false,
    cancel_at_period_end boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (workspace_id, id),
    CHECK ((period_start IS NULL AND paid_through IS NULL) OR
           (period_start IS NOT NULL AND paid_through > period_start))
);

CREATE INDEX subscriptions_workspace ON operix.subscriptions(workspace_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX subscriptions_inflight ON operix.subscriptions(workspace_id)
    WHERE state IN ('provisioning', 'pending', 'active', 'past_due', 'paused');

CREATE TABLE operix.billing_events (
    workspace_id uuid NOT NULL,
    subscription_id uuid NOT NULL,
    digest text NOT NULL UNIQUE,
    provider_payment_id text UNIQUE,
    kind text NOT NULL,
    occurred_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (workspace_id, subscription_id) REFERENCES operix.subscriptions(workspace_id, id)
);
CREATE INDEX billing_events_subscription ON operix.billing_events(workspace_id, subscription_id);

ALTER TABLE operix.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE operix.subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE operix.billing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE operix.billing_events FORCE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON operix.subscriptions TO operix_runtime;
GRANT INSERT ON operix.billing_events TO operix_runtime;
GRANT SELECT ON operix.subscriptions TO operix_bootstrap;
CREATE POLICY subscription_members ON operix.subscriptions FOR SELECT TO operix_runtime
    USING (workspace_id = operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() AS member WHERE member.id = workspace_id));
CREATE POLICY subscription_owner_create ON operix.subscriptions FOR INSERT TO operix_runtime
    WITH CHECK (workspace_id = operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() AS member WHERE member.id = workspace_id AND member.role = 'owner'));
CREATE POLICY subscription_owner_update ON operix.subscriptions FOR UPDATE TO operix_runtime
    USING (workspace_id = operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() AS member WHERE member.id = workspace_id AND member.role = 'owner'))
    WITH CHECK (workspace_id = operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() AS member WHERE member.id = workspace_id AND member.role = 'owner'));

CREATE POLICY subscription_webhook_discovery ON operix.subscriptions FOR SELECT TO operix_bootstrap USING (
    provider_subscription_id = current_setting('app.billing_provider', true) OR
    id = nullif(current_setting('app.billing_intent', true), '')::uuid
);

CREATE POLICY subscription_webhook_read ON operix.subscriptions FOR SELECT TO operix_runtime USING (
    workspace_id = operix.tenant() AND id = nullif(current_setting('app.billing_intent', true), '')::uuid AND
    nullif(current_setting('app.billing_provider', true), '') IS NOT NULL
);
CREATE POLICY subscription_webhook_update ON operix.subscriptions FOR UPDATE TO operix_runtime USING (
    workspace_id = operix.tenant() AND id = nullif(current_setting('app.billing_intent', true), '')::uuid AND
    (provider_subscription_id IS NULL OR provider_subscription_id = current_setting('app.billing_provider', true))
) WITH CHECK (
    workspace_id = operix.tenant() AND id = nullif(current_setting('app.billing_intent', true), '')::uuid AND
    provider_subscription_id = current_setting('app.billing_provider', true)
);
CREATE POLICY billing_event_insert ON operix.billing_events FOR INSERT TO operix_runtime WITH CHECK (
    workspace_id = operix.tenant() AND subscription_id = nullif(current_setting('app.billing_intent', true), '')::uuid AND
    nullif(current_setting('app.billing_provider', true), '') IS NOT NULL
);

GRANT CREATE ON SCHEMA operix TO operix_bootstrap;
CREATE FUNCTION operix.billing_scope(provider_id text, intent uuid)
RETURNS TABLE(id uuid, workspace_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, operix, pg_temp AS $$
    SELECT s.id, s.workspace_id FROM operix.subscriptions AS s
    WHERE s.provider_subscription_id = provider_id OR (s.id = intent AND s.provider_subscription_id IS NULL)
    ORDER BY (s.provider_subscription_id IS NOT NULL) DESC LIMIT 1
$$;
ALTER FUNCTION operix.billing_scope(text, uuid) OWNER TO operix_bootstrap;
REVOKE CREATE ON SCHEMA operix FROM operix_bootstrap;
REVOKE ALL ON FUNCTION operix.billing_scope(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION operix.billing_scope(text, uuid) TO operix_runtime;

CREATE VIEW operix.billing_plans AS
    SELECT id, name, interval, price_minor, currency, provider_plan_id,
        CASE WHEN jsonb_typeof(entitlements->'features') = 'array' THEN entitlements->'features'
             ELSE '["dashboard"]'::jsonb END AS features
    FROM operix.plans WHERE active AND provider_plan_id IS NOT NULL;
REVOKE ALL ON operix.billing_plans FROM PUBLIC;
GRANT SELECT ON operix.billing_plans TO operix_runtime;
