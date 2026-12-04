"""Public website widget sessions and consented leads with scoped RLS."""

from alembic import op

revision = "0013_website_widget"
down_revision = "0012_business_profiles"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.widget_deployments (
            workspace_id uuid NOT NULL,
            agent_id uuid NOT NULL,
            public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
            allowed_origin text NOT NULL CHECK (length(allowed_origin) BETWEEN 8 AND 255),
            enabled boolean NOT NULL DEFAULT true,
            created_at timestamptz NOT NULL DEFAULT now(),
            updated_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(workspace_id,agent_id),
            FOREIGN KEY(workspace_id,agent_id) REFERENCES operix.agents(workspace_id,id)
        );
        CREATE TABLE operix.widget_sessions (
            workspace_id uuid NOT NULL,
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            agent_id uuid NOT NULL,
            token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
            origin text NOT NULL,
            expires_at timestamptz NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(workspace_id,id),
            FOREIGN KEY(workspace_id,agent_id) REFERENCES operix.widget_deployments(workspace_id,agent_id)
        );
        CREATE INDEX widget_sessions_expiry ON operix.widget_sessions(expires_at);
        CREATE TABLE operix.widget_messages (
            workspace_id uuid NOT NULL,
            session_id uuid NOT NULL,
            id uuid NOT NULL,
            kind text NOT NULL CHECK(kind IN ('customer','agent')),
            body text NOT NULL CHECK(length(body) BETWEEN 1 AND 10000),
            reply_to uuid,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(workspace_id,session_id,id),
            FOREIGN KEY(workspace_id,session_id) REFERENCES operix.widget_sessions(workspace_id,id)
        );
        CREATE INDEX widget_messages_history ON operix.widget_messages(workspace_id,session_id,created_at,id);
        CREATE TABLE operix.leads (
            workspace_id uuid NOT NULL,
            id uuid NOT NULL DEFAULT gen_random_uuid(),
            session_id uuid NOT NULL,
            name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
            email text NOT NULL CHECK(length(email) BETWEEN 3 AND 255),
            requirement text NOT NULL DEFAULT '' CHECK(length(requirement)<=1000),
            consented_at timestamptz NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(workspace_id,id),
            UNIQUE(workspace_id,session_id,email),
            FOREIGN KEY(workspace_id,session_id) REFERENCES operix.widget_sessions(workspace_id,id)
        );
        CREATE INDEX leads_recent ON operix.leads(workspace_id,created_at DESC,id);
        ALTER TABLE operix.widget_deployments ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.widget_deployments FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.widget_sessions ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.widget_sessions FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.widget_messages ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.widget_messages FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.leads ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.leads FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE ON operix.widget_deployments TO operix_runtime;
        GRANT SELECT,INSERT ON operix.widget_messages TO operix_runtime;
        GRANT SELECT,INSERT,UPDATE ON operix.leads TO operix_runtime;
        GRANT SELECT ON operix.widget_deployments,operix.widget_sessions,
            operix.agents,operix.agent_versions TO operix_bootstrap;
        GRANT INSERT ON operix.widget_sessions TO operix_bootstrap;
        CREATE POLICY widget_owner ON operix.widget_deployments TO operix_runtime
            USING(workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK(workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY widget_bootstrap_read ON operix.widget_deployments FOR SELECT TO operix_bootstrap USING(true);
        CREATE POLICY widget_session_bootstrap_read ON operix.widget_sessions FOR SELECT TO operix_bootstrap USING(true);
        CREATE POLICY widget_session_bootstrap_insert ON operix.widget_sessions FOR INSERT TO operix_bootstrap
            WITH CHECK(workspace_id=operix.tenant());
        CREATE POLICY widget_agent_bootstrap ON operix.agents FOR SELECT TO operix_bootstrap
            USING(workspace_id=operix.tenant());
        CREATE POLICY widget_version_bootstrap ON operix.agent_versions FOR SELECT TO operix_bootstrap
            USING(workspace_id=operix.tenant());
        GRANT CREATE ON SCHEMA operix TO operix_bootstrap;

        CREATE FUNCTION operix.widget_start(widget_id uuid,site_origin text,token_digest text)
        RETURNS TABLE(session_id uuid,workspace_id uuid,agent_id uuid,agent_name text,greeting text)
        LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,operix,pg_temp AS $$
        DECLARE hit record; published record; session_key uuid;
        BEGIN
            IF token_digest !~ '^[0-9a-f]{64}$' OR length(site_origin)>255 THEN RETURN; END IF;
            SELECT d.workspace_id,d.agent_id INTO hit FROM operix.widget_deployments d
            WHERE d.public_id=widget_id AND d.enabled AND d.allowed_origin=site_origin;
            IF NOT FOUND THEN RETURN; END IF;
            PERFORM set_config('app.workspace_id',hit.workspace_id::text,true);
            SELECT v.config->>'name' AS name,v.config->>'greeting' AS welcome INTO published
            FROM operix.agents a JOIN operix.agent_versions v
              ON v.workspace_id=a.workspace_id AND v.agent_id=a.id AND v.id=a.published_version
            WHERE a.workspace_id=hit.workspace_id AND a.id=hit.agent_id AND a.active;
            IF NOT FOUND THEN RETURN; END IF;
            INSERT INTO operix.widget_sessions(workspace_id,agent_id,token_hash,origin,expires_at)
            VALUES(hit.workspace_id,hit.agent_id,token_digest,site_origin,now()+interval '24 hours')
            RETURNING id INTO session_key;
            RETURN QUERY SELECT session_key,hit.workspace_id,hit.agent_id,published.name,published.welcome;
        END $$;
        ALTER FUNCTION operix.widget_start(uuid,text,text) OWNER TO operix_bootstrap;
        REVOKE ALL ON FUNCTION operix.widget_start(uuid,text,text) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION operix.widget_start(uuid,text,text) TO operix_runtime;

        CREATE FUNCTION operix.widget_resolve(token_digest text)
        RETURNS TABLE(workspace_id uuid,session_id uuid,agent_id uuid,origin text)
        LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,operix,pg_temp AS $$
        DECLARE hit record;
        BEGIN
            IF token_digest !~ '^[0-9a-f]{64}$' THEN RETURN; END IF;
            SELECT s.workspace_id,s.id,s.agent_id,s.origin INTO hit
            FROM operix.widget_sessions s JOIN operix.widget_deployments d
              ON d.workspace_id=s.workspace_id AND d.agent_id=s.agent_id
            WHERE s.token_hash=token_digest AND s.expires_at>now()
              AND d.enabled AND d.allowed_origin=s.origin;
            IF NOT FOUND THEN RETURN; END IF;
            PERFORM set_config('app.workspace_id',hit.workspace_id::text,true);
            IF NOT EXISTS(SELECT FROM operix.agents a WHERE a.workspace_id=hit.workspace_id
                          AND a.id=hit.agent_id AND a.active AND a.published_version IS NOT NULL)
            THEN RETURN; END IF;
            RETURN QUERY SELECT hit.workspace_id,hit.id,hit.agent_id,hit.origin;
        END $$;
        ALTER FUNCTION operix.widget_resolve(text) OWNER TO operix_bootstrap;
        REVOKE ALL ON FUNCTION operix.widget_resolve(text) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION operix.widget_resolve(text) TO operix_runtime;

        CREATE FUNCTION operix.widget_session_id(w uuid) RETURNS uuid
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,operix,pg_temp AS $$
            SELECT s.id FROM operix.widget_sessions s JOIN operix.widget_deployments d
              ON d.workspace_id=s.workspace_id AND d.agent_id=s.agent_id
            WHERE s.workspace_id=w AND s.token_hash=current_setting('app.widget_token_hash',true)
              AND s.expires_at>now() AND d.enabled AND d.allowed_origin=s.origin LIMIT 1
        $$;
        ALTER FUNCTION operix.widget_session_id(uuid) OWNER TO operix_bootstrap;
        REVOKE ALL ON FUNCTION operix.widget_session_id(uuid) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION operix.widget_session_id(uuid) TO operix_runtime;
        CREATE FUNCTION operix.widget_authorized(w uuid) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,operix,pg_temp AS $$
            SELECT operix.widget_session_id(w) IS NOT NULL
        $$;
        ALTER FUNCTION operix.widget_authorized(uuid) OWNER TO operix_bootstrap;
        REVOKE ALL ON FUNCTION operix.widget_authorized(uuid) FROM PUBLIC;
        GRANT EXECUTE ON FUNCTION operix.widget_authorized(uuid) TO operix_runtime;

        CREATE POLICY widget_agents_read ON operix.agents FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_versions_read ON operix.agent_versions FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_knowledge_source_read ON operix.knowledge_sources FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_knowledge_chunk_read ON operix.knowledge_chunks FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_subscription_read ON operix.subscriptions FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_billing_cycles_read ON operix.billing_events FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND cycle_start IS NOT NULL AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_reply_usage ON operix.reply_usage TO operix_runtime
            USING(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id))
            WITH CHECK(workspace_id=operix.tenant() AND operix.widget_authorized(workspace_id));
        CREATE POLICY widget_messages_access ON operix.widget_messages TO operix_runtime
            USING(workspace_id=operix.tenant() AND session_id=operix.widget_session_id(workspace_id))
            WITH CHECK(workspace_id=operix.tenant() AND session_id=operix.widget_session_id(workspace_id));
        CREATE POLICY lead_owner_read ON operix.leads FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY lead_widget_read ON operix.leads FOR SELECT TO operix_runtime
            USING(workspace_id=operix.tenant() AND session_id=operix.widget_session_id(workspace_id));
        CREATE POLICY lead_widget_insert ON operix.leads FOR INSERT TO operix_runtime
            WITH CHECK(workspace_id=operix.tenant() AND session_id=operix.widget_session_id(workspace_id));
        CREATE POLICY lead_widget_update ON operix.leads FOR UPDATE TO operix_runtime
            USING(workspace_id=operix.tenant() AND session_id=operix.widget_session_id(workspace_id))
            WITH CHECK(workspace_id=operix.tenant() AND session_id=operix.widget_session_id(workspace_id));
        REVOKE CREATE ON SCHEMA operix FROM operix_bootstrap;
    """)


def downgrade() -> None:
    raise RuntimeError("Website conversations and leads require a reviewed forward migration.")
