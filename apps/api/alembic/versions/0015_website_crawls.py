"""Bounded website crawl runs and per-page provenance."""

from alembic import op

revision = "0015_website_crawls"
down_revision = "0014_agent_visible_sources"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE operix.website_crawls (
            workspace_id uuid NOT NULL REFERENCES operix.workspaces(id),
            id uuid NOT NULL,
            root_url text NOT NULL,
            requested_limit integer NOT NULL CHECK(requested_limit BETWEEN 1 AND 10),
            status text NOT NULL CHECK(status IN ('processing','completed','failed')),
            pages_indexed integer NOT NULL DEFAULT 0 CHECK(pages_indexed >= 0),
            error_code text,
            created_by uuid NOT NULL,
            started_at timestamptz NOT NULL DEFAULT now(),
            finished_at timestamptz,
            PRIMARY KEY(workspace_id,id),
            FOREIGN KEY(workspace_id,created_by) REFERENCES operix.memberships(workspace_id,user_id)
        );
        CREATE TABLE operix.crawled_pages (
            workspace_id uuid NOT NULL,
            crawl_id uuid NOT NULL,
            url text NOT NULL,
            source_id uuid,
            title text,
            headings jsonb NOT NULL DEFAULT '[]'::jsonb,
            category text NOT NULL DEFAULT 'other',
            content_sha256 text,
            status text NOT NULL CHECK(status IN ('indexed','duplicate','failed')),
            error_code text,
            created_at timestamptz NOT NULL DEFAULT now(),
            PRIMARY KEY(workspace_id,crawl_id,url),
            FOREIGN KEY(workspace_id,crawl_id) REFERENCES operix.website_crawls(workspace_id,id) ON DELETE CASCADE,
            FOREIGN KEY(workspace_id,source_id) REFERENCES operix.knowledge_sources(workspace_id,id)
                ON DELETE SET NULL (source_id)
        );
        CREATE INDEX website_crawls_recent ON operix.website_crawls(workspace_id,started_at DESC,id DESC);
        CREATE INDEX crawled_pages_source ON operix.crawled_pages(workspace_id,source_id);
        ALTER TABLE operix.website_crawls ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.website_crawls FORCE ROW LEVEL SECURITY;
        ALTER TABLE operix.crawled_pages ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.crawled_pages FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE ON operix.website_crawls TO operix_runtime;
        GRANT SELECT,INSERT ON operix.crawled_pages TO operix_runtime;
        CREATE POLICY website_crawls_operator ON operix.website_crawls TO operix_runtime
            USING(workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK(workspace_id=operix.tenant() AND created_by=operix.actor() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
        CREATE POLICY crawled_pages_operator ON operix.crawled_pages TO operix_runtime
            USING(workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')))
            WITH CHECK(workspace_id=operix.tenant() AND EXISTS
                (SELECT FROM operix.my_workspaces() m WHERE m.id=workspace_id AND m.role IN ('owner','manager')));
    """)


def downgrade() -> None:
    raise RuntimeError("Use a reviewed forward migration to preserve crawl provenance.")
