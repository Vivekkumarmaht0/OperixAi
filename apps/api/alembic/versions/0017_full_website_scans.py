"""Persist website discovery between bounded scan requests."""

from alembic import op

revision = "0017_full_website_scans"
down_revision = "0016_deleted_agents"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE operix.website_crawls
          ALTER COLUMN requested_limit DROP NOT NULL,
          ADD COLUMN batch integer NOT NULL DEFAULT 0,
          ADD COLUMN share_sources boolean NOT NULL DEFAULT false,
          ADD COLUMN readable_pages integer NOT NULL DEFAULT 0;
        CREATE TABLE operix.website_crawl_queue (
          workspace_id uuid NOT NULL,
          crawl_id uuid NOT NULL,
          url text NOT NULL,
          kind text NOT NULL CHECK (kind IN ('page','robots','sitemap')),
          position bigint GENERATED ALWAYS AS IDENTITY,
          processed boolean NOT NULL DEFAULT false,
          PRIMARY KEY(workspace_id,crawl_id,url,kind),
          FOREIGN KEY(workspace_id,crawl_id) REFERENCES operix.website_crawls(workspace_id,id)
            ON DELETE CASCADE
        );
        CREATE INDEX website_crawl_pending ON operix.website_crawl_queue
          (workspace_id,crawl_id,position) WHERE NOT processed;
        CREATE INDEX website_crawl_hash ON operix.crawled_pages
          (workspace_id,crawl_id,content_sha256) WHERE content_sha256 IS NOT NULL;
        ALTER TABLE operix.website_crawl_queue ENABLE ROW LEVEL SECURITY;
        ALTER TABLE operix.website_crawl_queue FORCE ROW LEVEL SECURITY;
        GRANT SELECT,INSERT,UPDATE,DELETE ON operix.website_crawl_queue TO operix_runtime;
        CREATE POLICY crawl_queue_operator ON operix.website_crawl_queue FOR ALL TO operix_runtime
          USING (workspace_id=operix.tenant() AND EXISTS (
            SELECT 1 FROM operix.website_crawls c WHERE c.workspace_id=website_crawl_queue.workspace_id
            AND c.id=crawl_id AND c.created_by=operix.actor()
          ))
          WITH CHECK (workspace_id=operix.tenant() AND EXISTS (
            SELECT 1 FROM operix.website_crawls c WHERE c.workspace_id=website_crawl_queue.workspace_id
            AND c.id=crawl_id AND c.created_by=operix.actor()
          ));
    """)


def downgrade() -> None:
    raise RuntimeError("Use a reviewed forward migration to preserve scan progress.")
