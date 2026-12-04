SET LOCAL search_path = operix, pg_catalog;
REVOKE ALL ON SCHEMA operix FROM PUBLIC;
GRANT USAGE ON SCHEMA operix TO operix_runtime;
GRANT USAGE, CREATE ON SCHEMA operix TO operix_bootstrap;

CREATE FUNCTION actor() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.actor_id', true), '')::uuid $$;
CREATE FUNCTION tenant() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.workspace_id', true), '')::uuid $$;

CREATE TABLE users (
    id uuid PRIMARY KEY, email text NOT NULL, display_name text,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE workspaces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slug text NOT NULL UNIQUE,
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    timezone text NOT NULL DEFAULT 'Asia/Kolkata', currency char(3) NOT NULL DEFAULT 'INR',
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
    settings jsonb NOT NULL DEFAULT '{}', created_by uuid NOT NULL REFERENCES users,
    creation_key uuid NOT NULL, initial_name text NOT NULL, UNIQUE(created_by,creation_key),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE memberships (
    workspace_id uuid NOT NULL REFERENCES workspaces, user_id uuid NOT NULL REFERENCES users,
    role text NOT NULL CHECK (role IN ('owner','manager','support','viewer')),
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','removed')),
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY(workspace_id,user_id)
);
CREATE INDEX membership_user ON memberships(user_id,workspace_id);
CREATE TABLE invitations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces,
    email text NOT NULL, role text NOT NULL CHECK (role IN ('manager','support','viewer')),
    token_hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, accepted_at timestamptz,
    invited_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(workspace_id,id), FOREIGN KEY(workspace_id,invited_by) REFERENCES memberships
);
CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL REFERENCES workspaces,
    actor_type text NOT NULL DEFAULT 'user', actor_id uuid NOT NULL, action text NOT NULL,
    resource_type text NOT NULL, resource_id uuid NOT NULL, safe_metadata jsonb NOT NULL DEFAULT '{}',
    request_id uuid NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(workspace_id,id), FOREIGN KEY(workspace_id,actor_id) REFERENCES memberships
);
CREATE INDEX audit_recent ON audit_logs(workspace_id,occurred_at DESC,id);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces FORCE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships FORCE ROW LEVEL SECURITY;
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;

-- The no-login bootstrap role is accessible only through the functions granted below.
GRANT SELECT ON users, workspaces, memberships, invitations TO operix_bootstrap;
GRANT INSERT ON workspaces,memberships,audit_logs TO operix_bootstrap;
GRANT UPDATE(status,role,updated_at) ON memberships TO operix_bootstrap;
GRANT UPDATE(accepted_at) ON invitations TO operix_bootstrap;
CREATE POLICY bootstrap_user ON users FOR SELECT TO operix_bootstrap USING (id = actor());
CREATE POLICY bootstrap_workspace ON workspaces TO operix_bootstrap USING (true) WITH CHECK (created_by = actor());
CREATE POLICY bootstrap_membership ON memberships TO operix_bootstrap USING (user_id = actor()) WITH CHECK (user_id = actor());
CREATE POLICY bootstrap_membership_read ON memberships FOR SELECT TO operix_bootstrap USING (true);
CREATE POLICY bootstrap_invitation ON invitations TO operix_bootstrap USING (email = current_setting('app.email',true))
    WITH CHECK (email = current_setting('app.email',true));
CREATE POLICY bootstrap_audit ON audit_logs FOR INSERT TO operix_bootstrap WITH CHECK (actor_id = actor());

CREATE FUNCTION my_workspaces() RETURNS TABLE(id uuid,name text,slug text,timezone text,currency char(3),role text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog,operix,pg_temp AS $$
    SELECT w.id,w.name,w.slug,w.timezone,w.currency,m.role FROM memberships m
    JOIN workspaces w ON w.id=m.workspace_id JOIN users u ON u.id=m.user_id
    WHERE u.id=actor() AND u.status='active' AND m.status='active' AND w.status='active'
    ORDER BY w.created_at,w.id
$$;
CREATE FUNCTION lock_role(w uuid) RETURNS text
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog,operix,pg_temp AS $$
    SELECT m.role FROM memberships m JOIN workspaces s ON s.id=m.workspace_id
    JOIN users u ON u.id=m.user_id WHERE m.user_id=actor() AND m.workspace_id=w
    AND m.status='active' AND s.status='active' AND u.status='active' FOR SHARE OF m
$$;
CREATE FUNCTION create_workspace(title text, retry_key uuid, request uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,operix,pg_temp AS $$
DECLARE wid uuid; previous_name text;
BEGIN
    IF NOT EXISTS (SELECT FROM users WHERE id=actor() AND status='active') THEN
        RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='Inactive identity';
    END IF;
    INSERT INTO workspaces(slug,name,created_by,creation_key,initial_name)
        VALUES ('ws-' || gen_random_uuid()::text,title,actor(),retry_key,title)
        ON CONFLICT (created_by,creation_key) DO NOTHING RETURNING id INTO wid;
    IF wid IS NULL THEN
        SELECT id,initial_name INTO wid,previous_name FROM workspaces
            WHERE created_by=actor() AND creation_key=retry_key;
        IF previous_name IS DISTINCT FROM title THEN
            RAISE EXCEPTION USING ERRCODE='P0409', MESSAGE='Idempotency conflict';
        END IF;
        RETURN wid;
    END IF;
    INSERT INTO memberships(workspace_id,user_id,role) VALUES(wid,actor(),'owner');
    INSERT INTO audit_logs(workspace_id,actor_id,action,resource_type,resource_id,request_id)
        VALUES(wid,actor(),'workspace.created','workspace',wid,request);
    RETURN wid;
END $$;
CREATE FUNCTION accept_invite(w uuid, digest text, request uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,operix,pg_temp AS $$
DECLARE inv invitations%ROWTYPE;
BEGIN
    SELECT i.* INTO inv FROM invitations i JOIN workspaces s ON s.id=i.workspace_id
        JOIN memberships inviter ON inviter.workspace_id=i.workspace_id AND inviter.user_id=i.invited_by
        WHERE i.workspace_id=w AND i.token_hash=digest AND i.email=current_setting('app.email',true)
        AND i.accepted_at IS NULL AND i.expires_at>clock_timestamp() AND s.status='active'
        AND inviter.role='owner' AND inviter.status='active' FOR UPDATE OF i;
    IF NOT FOUND THEN RETURN false; END IF;
    IF EXISTS (SELECT FROM memberships WHERE workspace_id=w AND user_id=actor()
               AND status='removed' AND updated_at >= inv.created_at) THEN
        RETURN false;
    END IF;
    INSERT INTO memberships(workspace_id,user_id,role) VALUES(w,actor(),inv.role)
        ON CONFLICT (workspace_id,user_id) DO UPDATE SET status='active', role=EXCLUDED.role,
        updated_at=clock_timestamp() WHERE memberships.status='removed'
        AND memberships.updated_at < inv.created_at;
    IF NOT FOUND AND NOT EXISTS (
        SELECT FROM memberships WHERE workspace_id=w AND user_id=actor() AND status='active'
    ) THEN RETURN false; END IF;
    UPDATE invitations SET accepted_at=now() WHERE id=inv.id;
    INSERT INTO audit_logs(workspace_id,actor_id,action,resource_type,resource_id,request_id)
        VALUES(w,actor(),'invitation.accepted','invitation',inv.id,request);
    RETURN true;
END $$;
ALTER FUNCTION my_workspaces() OWNER TO operix_bootstrap;
ALTER FUNCTION lock_role(uuid) OWNER TO operix_bootstrap;
ALTER FUNCTION create_workspace(text,uuid,uuid) OWNER TO operix_bootstrap;
ALTER FUNCTION accept_invite(uuid,text,uuid) OWNER TO operix_bootstrap;
REVOKE CREATE ON SCHEMA operix FROM operix_bootstrap;
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA operix FROM PUBLIC;
GRANT EXECUTE ON FUNCTION actor(),tenant() TO operix_runtime,operix_bootstrap;
GRANT EXECUTE ON FUNCTION my_workspaces(),lock_role(uuid),create_workspace(text,uuid,uuid),
    accept_invite(uuid,text,uuid) TO operix_runtime;

GRANT SELECT,INSERT(id,email) ON users TO operix_runtime;
CREATE POLICY self_record ON users TO operix_runtime USING (id=actor()) WITH CHECK (id=actor());
GRANT SELECT ON workspaces,memberships,audit_logs,invitations TO operix_runtime;
GRANT UPDATE(name,updated_at) ON workspaces TO operix_runtime;
GRANT UPDATE(status,updated_at) ON memberships TO operix_runtime;
GRANT INSERT ON invitations,audit_logs TO operix_runtime;
CREATE POLICY workspace_read ON workspaces FOR SELECT TO operix_runtime
    USING (id=tenant() AND id IN (SELECT x.id FROM my_workspaces() x));
CREATE POLICY workspace_edit ON workspaces FOR UPDATE TO operix_runtime
    USING (id=tenant() AND id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'))
    WITH CHECK (id=tenant());
CREATE POLICY members_read ON memberships FOR SELECT TO operix_runtime
    USING (workspace_id=tenant() AND workspace_id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'));
CREATE POLICY staff_remove ON memberships FOR UPDATE TO operix_runtime
    USING (role<>'owner' AND workspace_id=tenant() AND workspace_id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'))
    WITH CHECK (workspace_id=tenant() AND role<>'owner' AND status='removed');
CREATE POLICY owner_invitations ON invitations TO operix_runtime
    USING (workspace_id=tenant() AND workspace_id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'))
    WITH CHECK (workspace_id=tenant() AND invited_by=actor() AND workspace_id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'));
CREATE POLICY audit_read ON audit_logs FOR SELECT TO operix_runtime
    USING (workspace_id=tenant() AND workspace_id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'));
CREATE POLICY audit_append ON audit_logs FOR INSERT TO operix_runtime
    WITH CHECK (workspace_id=tenant() AND actor_id=actor() AND workspace_id IN (SELECT x.id FROM my_workspaces() x WHERE x.role='owner'));
