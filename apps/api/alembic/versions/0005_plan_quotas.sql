ALTER TABLE operix.plans ADD COLUMN quota_reset_interval text
    CHECK (quota_reset_interval IN ('week', 'month'));
ALTER TABLE operix.subscriptions
    ADD COLUMN quota_reset_interval text CHECK (quota_reset_interval IN ('week', 'month')),
    ADD COLUMN agent_limit bigint NOT NULL DEFAULT 0 CHECK (agent_limit >= 0),
    ADD COLUMN reply_limit bigint NOT NULL DEFAULT 0 CHECK (reply_limit >= 0),
    ADD COLUMN quota_anchor timestamptz;
ALTER TABLE operix.billing_events
    ADD COLUMN cycle_start timestamptz,
    ADD COLUMN cycle_end timestamptz,
    ADD CONSTRAINT verified_cycle CHECK (
        (cycle_start IS NULL AND cycle_end IS NULL)
        OR (cycle_start IS NOT NULL AND cycle_end IS NOT NULL AND cycle_end > cycle_start)
    );
CREATE INDEX billing_events_cycles ON operix.billing_events(workspace_id, subscription_id, cycle_start DESC)
    WHERE cycle_start IS NOT NULL;

ALTER TABLE operix.subscriptions NO FORCE ROW LEVEL SECURITY;
UPDATE operix.subscriptions AS s
SET quota_reset_interval = CASE WHEN s.interval = 'week' THEN 'week' ELSE 'month' END,
    agent_limit = (p.entitlements->>'agents')::bigint,
    reply_limit = (p.entitlements->>'ai_messages')::bigint,
    quota_anchor = s.period_start
FROM operix.plans p WHERE p.id = s.plan_id;
ALTER TABLE operix.subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE operix.subscriptions ALTER COLUMN quota_reset_interval SET NOT NULL;

CREATE TEMP TABLE approved_plans(
    code text, name text, interval text, price_minor bigint,
    quota_reset_interval text, agents integer, replies integer
) ON COMMIT DROP;
INSERT INTO approved_plans VALUES
    ('starter', 'Starter', 'week', 12900, 'week', 1, 115),
    ('starter', 'Starter', 'month', 49900, 'month', 1, 500),
    ('starter', 'Starter', 'year', 479000, 'month', 1, 500),
    ('growth', 'Growth', 'week', 37900, 'week', 3, 460),
    ('growth', 'Growth', 'month', 149900, 'month', 3, 2000),
    ('growth', 'Growth', 'year', 1439000, 'month', 3, 2000),
    ('professional', 'Professional', 'week', 99900, 'week', 10, 1380),
    ('professional', 'Professional', 'month', 399900, 'month', 10, 6000),
    ('professional', 'Professional', 'year', 3839000, 'month', 10, 6000);

UPDATE operix.plans p SET active=false
FROM approved_plans a
WHERE p.active AND (p.code,p.interval)=(a.code,a.interval)
    AND (p.price_minor,(p.entitlements->>'agents')::bigint,(p.entitlements->>'ai_messages')::bigint)
        IS DISTINCT FROM (a.price_minor,a.agents,a.replies);

UPDATE operix.plans p
SET name=a.name, quota_reset_interval=a.quota_reset_interval,
    entitlements=p.entitlements || jsonb_build_object('features', COALESCE(
        (SELECT jsonb_agg(DISTINCT value)
         FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(p.entitlements->'features')='array'
              THEN p.entitlements->'features' ELSE '[]'::jsonb END
            || '["dashboard","agents"]'::jsonb
         ) AS feature(value)), '[]'::jsonb))
FROM approved_plans a
WHERE p.active AND (p.code,p.interval)=(a.code,a.interval);

INSERT INTO operix.plans(code,name,interval,price_minor,quota_reset_interval,active,entitlements,version)
SELECT a.code,a.name,a.interval,a.price_minor,a.quota_reset_interval,true,
    jsonb_build_object('agents',a.agents,'ai_messages',a.replies,
        'team_members',0,'ai_tokens',0,'integrations',0,'knowledge_bytes',0,
        'features','["dashboard","agents"]'::jsonb),
    COALESCE((SELECT max(p.version) FROM operix.plans p WHERE (p.code,p.interval)=(a.code,a.interval)),0)+1
FROM approved_plans a
WHERE NOT EXISTS (SELECT FROM operix.plans p WHERE p.active AND (p.code,p.interval)=(a.code,a.interval));

CREATE OR REPLACE VIEW operix.public_plans AS
    SELECT id, code, name, interval, price_minor, currency,
        jsonb_build_object('agents',entitlements->'agents','team_members',entitlements->'team_members',
            'ai_messages',entitlements->'ai_messages','ai_tokens',entitlements->'ai_tokens',
            'integrations',entitlements->'integrations','knowledge_bytes',entitlements->'knowledge_bytes') AS limits,
        COALESCE(quota_reset_interval, CASE WHEN interval='week' THEN 'week' ELSE 'month' END) AS quota_reset_interval,
        provider_plan_id IS NOT NULL AS provider_configured
    FROM operix.plans WHERE active;

CREATE OR REPLACE VIEW operix.billing_plans AS
    SELECT id, name, interval, price_minor, currency, provider_plan_id,
        CASE WHEN jsonb_typeof(entitlements->'features') = 'array' THEN entitlements->'features'
             ELSE '["dashboard"]'::jsonb END AS features,
        COALESCE(quota_reset_interval, CASE WHEN interval='week' THEN 'week' ELSE 'month' END) AS quota_reset_interval,
        (entitlements->>'agents')::bigint AS agent_limit,
        (entitlements->>'ai_messages')::bigint AS reply_limit
    FROM operix.plans WHERE active;

CREATE OR REPLACE FUNCTION operix.guard_subscription_payment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, operix, pg_temp AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND
        ROW(NEW.workspace_id,NEW.plan_id,NEW.interval,NEW.amount_minor,NEW.currency,NEW.features,
            NEW.quota_reset_interval,NEW.agent_limit,NEW.reply_limit,NEW.provider_plan_id,NEW.mode)
        IS DISTINCT FROM
        ROW(OLD.workspace_id,OLD.plan_id,OLD.interval,OLD.amount_minor,OLD.currency,OLD.features,
            OLD.quota_reset_interval,OLD.agent_limit,OLD.reply_limit,OLD.provider_plan_id,OLD.mode) THEN
        RAISE EXCEPTION 'Subscription terms are immutable' USING ERRCODE = '42501';
    END IF;
    IF operix.actor() IS NOT NULL THEN
        IF TG_OP = 'INSERT' THEN
            IF NEW.paid_through IS NOT NULL OR NEW.period_start IS NOT NULL
                OR NEW.last_event_at IS NOT NULL OR NEW.last_event_rank <> 0 OR NEW.quota_anchor IS NOT NULL THEN
                RAISE EXCEPTION 'Payment evidence requires webhook context' USING ERRCODE = '42501';
            END IF;
        ELSIF ROW(NEW.period_start,NEW.paid_through,NEW.last_event_at,NEW.last_event_rank,NEW.quota_anchor)
            IS DISTINCT FROM
            ROW(OLD.period_start,OLD.paid_through,OLD.last_event_at,OLD.last_event_rank,OLD.quota_anchor) THEN
            RAISE EXCEPTION 'Payment evidence requires webhook context' USING ERRCODE = '42501';
        END IF;
    END IF;
    RETURN NEW;
END
$$;

GRANT SELECT (workspace_id,subscription_id,cycle_start,cycle_end) ON operix.billing_events TO operix_runtime;
CREATE POLICY billing_cycles_member_read ON operix.billing_events FOR SELECT TO operix_runtime
    USING (cycle_start IS NOT NULL AND workspace_id=operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id));

CREATE TABLE operix.agents (
    id uuid NOT NULL,
    workspace_id uuid NOT NULL REFERENCES operix.workspaces(id),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    active boolean NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (workspace_id,id)
);
CREATE INDEX agents_workspace_active ON operix.agents(workspace_id) WHERE active;
CREATE TABLE operix.reply_usage (
    workspace_id uuid NOT NULL,
    subscription_id uuid NOT NULL,
    generation_id uuid NOT NULL,
    lease_id uuid NOT NULL,
    window_start timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    settled boolean NOT NULL DEFAULT false,
    PRIMARY KEY (workspace_id,generation_id),
    FOREIGN KEY (workspace_id,subscription_id) REFERENCES operix.subscriptions(workspace_id,id)
);
CREATE INDEX reply_usage_window ON operix.reply_usage(workspace_id,subscription_id,window_start);

ALTER TABLE operix.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE operix.agents FORCE ROW LEVEL SECURITY;
ALTER TABLE operix.reply_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE operix.reply_usage FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON operix.agents TO operix_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON operix.reply_usage TO operix_runtime;
CREATE POLICY agents_operator ON operix.agents FOR ALL TO operix_runtime
    USING (workspace_id=operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
    WITH CHECK (workspace_id=operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
CREATE POLICY reply_usage_member ON operix.reply_usage FOR ALL TO operix_runtime
    USING (workspace_id=operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id))
    WITH CHECK (workspace_id=operix.tenant() AND EXISTS (
        SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id));
