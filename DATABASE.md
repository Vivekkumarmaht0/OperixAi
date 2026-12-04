# Database specification — Operix AI

## 1. Conventions
PostgreSQL + pgvector; Alembic migrations; SQLAlchemy 2 style async sessions. UUID primary keys generated server-side. All timestamps timestamptz UTC. All tenant tables have workspace_id NOT NULL, created_at, updated_at where mutable; tenant foreign keys use (workspace_id,id) to prevent cross-workspace references. All monetary values bigint minor units, currency char(3) default INR. Use explicit CHECK constraints for nonnegative amounts and statuses. JSONB only for flexible configuration, never core relationships. No plaintext provider secrets. Schema below is the required logical contract; create actual migrations in milestone order.

## 2. Tables
Notation: PK = primary key; UQ = unique; FK = foreign key; tenant tables include workspace_id automatically. Nullable fields marked ?. Each tenant table with id has UQ(workspace_id,id). All references to tenant tables are composite FKs unless noted.

| Table | Key fields and relationships |
|---|---|
| business_profiles | workspace_id PK/FK, owner-only JSONB profile details, current onboarding step, optimistic revision, completed_at?, updated_at. Forced RLS ties each row to the active workspace and owner. |
| agent_versions | workspace_id, agent_id, id, version_number, source_revision, config JSONB, created_by, published_at. Immutable snapshots with tenant/agent composite FK and unique publication request ID. |
| knowledge_sources | workspace_id, id, kind file/website/faq/product/policy, title, source_url?, bounded extracted content and SHA-256, byte_size, state, revision, agent_visible (owner-approved, false by default), creator and timestamps. Tenant-scoped source identity and revision metadata. |
| knowledge_chunks | workspace_id, source_id, ordinal, bounded normalized text and SHA-256. Composite FK to source with cascade deletion; each index read is workspace scoped. |
| widget_deployments | workspace_id, agent_id, public_id, allowed_origin, enabled, timestamps. Published agent and exact HTTPS business origin required for session creation. |
| website_crawls | workspace_id, id, root_url, requested_limit, status, pages_indexed, error_code?, created_by, started_at, finished_at?. Forced RLS and workspace membership. |
| crawled_pages | workspace_id, crawl_id, url, source_id?, title?, headings JSONB, category, content_sha256?, status, error_code?, created_at. Composite FK to crawl and indexed knowledge source; source deletion clears its reference. |
| widget_sessions | workspace_id, id, agent_id, token_hash, origin, expires_at, created_at. Opaque public session token is stored only as SHA-256; RLS binds reads and writes to its session. |
| widget_messages | workspace_id, session_id, id, kind customer/agent, body, reply_to?, created_at. Client message UUID and reply_to make retries idempotent within a session. |
| leads (website widget) | workspace_id, session_id, id, name, email, requirement, consented_at, created_at. Unique workspace/session/email; owner and manager reads only. |
| agent_test_runs | workspace_id, agent_id, id, draft_revision, prompt, answer?, state, config snapshot, simulated tool trace, latency_ms, input_tokens, output_tokens, expires_at, created_at. Playground idempotency and performance evidence, scoped to authorized owners/managers. |
| assistant_conversations | workspace_id, owner_id, id, title, created_at, deleted_at. Composite PK(workspace_id,owner_id,id). RLS requires the active owner identity. A deleted conversation retains its ID and deletion time with a generic title. Its turns are removed in the same transaction. |
| assistant_turns | workspace_id, owner_id, conversation_id, id, prompt, answer?, state pending/completed/failed, proposal?, action_completed, lease_id, expires_at, created_at. Composite FK binds turns to the same workspace and owner conversation. Idempotency binds turn ID to its original conversation and prompt. |
| users | id PK (identity provider subject UUID), email, display_name, status |
| workspaces | id PK, slug UQ, name, timezone default Asia/Kolkata, currency, status, settings JSONB |
| memberships | workspace_id FK, user_id FK users, role owner/manager/support/viewer, status; PK(workspace_id,user_id) |
| invitations | id, email, role, token_hash UQ, expires_at, accepted_at?, invited_by |
| agents | id, name, status draft/published/paused, active_version_id?, created_by |
| agent_versions | id, agent_id, version_no, state draft/published, config JSONB, published_at?, created_by; UQ(workspace_id,agent_id,version_no) |
| knowledge_sources | id, type text/pdf/csv/web, title, object_key?, source_url?, status pending/processing/ready/failed/deleted, active_revision_id?, deleted_at? |
| knowledge_revisions | id, source_id, revision_no, checksum, embedding_model, state, error_code? |
| knowledge_chunks | id, revision_id, ordinal, content, metadata JSONB, embedding vector(D); UQ(workspace_id,revision_id,ordinal) |
| agent_version_sources | agent_version_id, revision_id; composite PK with workspace_id |
| integrations | id, provider, kind billing/merchant/channel, external_account_id, public_key UQ, credential_ref?, state, settings JSONB, last_synced_at? |
| widget_configs | id, agent_id, public_key UQ, allowed_origins JSONB, enabled, theme JSONB |
| customers | id, name?, email?, phone?, lifecycle lead/customer, tags JSONB, deleted_at? |
| customer_identities | id, customer_id, integration_id?, channel, external_identity, identity_verified_at?; UQ on workspace/channel/integration identity with NULLS NOT DISTINCT where supported |
| consents | id, customer_id, channel, purpose, state granted/revoked, evidence_ref?, recorded_at; append-only |
| conversations | id, customer_id, agent_id, integration_id?, channel, state AI_ACTIVE/HUMAN_PENDING/HUMAN_ACTIVE/CLOSED, assigned_user_id?, revision bigint, last_message_at |
| widget_sessions | id, widget_config_id, conversation_id, token_hash, expires_at, revoked_at? |
| messages | id, conversation_id, direction inbound/outbound, author customer/ai/staff/system, body, provider_message_id?, generation_id?, delivery_state, source_refs JSONB, sent_at? |
| ai_runs | id, conversation_id?, agent_version_id?, actor_user_id?, state, model, prompt_tokens, completion_tokens, cost_minor_estimate?, started_at, ended_at?, error_code? |
| tool_executions | id, ai_run_id, tool_name, argument_hash, result_summary, state, idempotency_key, approval_id? |
| approvals | id, action, target_id, arguments_hash, state pending/approved/rejected/expired/consumed, requested_by?, decided_by?, expires_at |
| products | id, sku, name, description, price_minor, currency, stock_on_hand, stock_reserved, active; UQ(workspace_id,sku) |
| orders | id, customer_id, conversation_id?, state draft/pending_payment/paid/fulfilled/cancelled/expired, total_minor, currency, confirmed_at?, paid_at?, fulfilled_at?, reservation_expires_at?, confirmation_message_id? |
| order_items | id, order_id, product_id, sku_snapshot, name_snapshot, quantity, unit_price_minor, line_total_minor |
| payments | id, order_id, integration_id, provider_payment_id?, provider_link_id?, amount_minor, currency, state created/pending/captured/failed/refunded/partially_refunded, captured_at? |
| payment_events | id, payment_id, provider_event_key, kind, amount_minor, occurred_at; UQ(workspace_id,provider_event_key) |
| stock_movements | id, product_id, order_id?, kind reserve/release/fulfill/adjust, on_hand_delta, reserved_delta, operation_key; UQ(workspace_id,operation_key) |
| plans (global) | id, code, name, billing interval week/month/year, quota_reset_interval week/month, price_minor, currency INR, provider_plan_id?, active, entitlements JSONB, version. UQ(code,interval,version) and one active version per code and interval. |
| subscriptions | id, plan_id FK global, provider_subscription_id UQ, state pending/active/past_due/cancelled/expired, period_start, period_end, grace_until?, cancel_at_period_end |
| billing_invoices | id, subscription_id, provider_invoice_id UQ, amount_minor, currency, state, hosted_url?, issued_at |
| usage_events | id, metric, quantity, event_key, occurred_at, subscription_id?; UQ(workspace_id,metric,event_key) |
| usage_buckets | subscription_id, period_start, metric, used, reserved; PK(workspace_id,subscription_id,period_start,metric) |
| audit_logs | id, actor_type, actor_id?, action, resource_type, resource_id?, safe_metadata JSONB, request_id, occurred_at; append-only |
| webhook_events | id, workspace_id? (nullable only in restricted ingress table), provider, account_scope, provider_event_key, payload_ref?, state, attempts, received_at; UQ(provider,account_scope,provider_event_key) |
| outbox | id, topic, payload JSONB (minimal IDs), event_key, state pending/processing/sent/dead, attempts, available_at, lease_until?; UQ(workspace_id,event_key) |
| idempotency_keys | operation, key, request_hash, response_ref?, state, expires_at; PK(workspace_id,operation,key) |
| privacy_requests | id, requester_id, customer_id?, kind export/delete, state, completed_at?, artifact_ref? |

The implemented P1 internal workflow slice uses `workflows` (owner-authored trigger, keyword condition, fixed internal notification, approval flag, enabled state and revision), `workflow_runs` (workflow revision snapshot, unique workspace/workflow/trigger key, input digest, state and attempts), and `workflow_notifications` (unique notification per run). All three have composite workspace keys and forced RLS. External dispatch and scheduled jobs are not part of this slice.

D is fixed by selected embedding model; choose and document before migration. Re-embedding on model change via new revision/index, never mix dimensions. Enforce same-agent active version with composite (workspace_id,agent_id,version_id) FK or equivalent constraint. Published versions/revisions immutable except operational status and deletion. Unique partial index one draft per agent and one current billable subscription per workspace. Unique provider identifiers scoped to integration/account. Use membership composite FK for assignments; prevent removal of last owner with locked transaction.

## 3. Relationships
```mermaid
erDiagram
 WORKSPACES ||--o{ MEMBERSHIPS : contains
 USERS ||--o{ MEMBERSHIPS : joins
 WORKSPACES ||--o{ AGENTS : owns
 AGENTS ||--o{ AGENT_VERSIONS : versions
 AGENT_VERSIONS ||--o{ AGENT_VERSION_SOURCES : uses
 KNOWLEDGE_SOURCES ||--o{ KNOWLEDGE_REVISIONS : versions
 KNOWLEDGE_REVISIONS ||--o{ AGENT_VERSION_SOURCES : linked
 KNOWLEDGE_REVISIONS ||--o{ KNOWLEDGE_CHUNKS : contains
 CUSTOMERS ||--o{ CONVERSATIONS : starts
 CONVERSATIONS ||--o{ MESSAGES : contains
 CUSTOMERS ||--o{ ORDERS : places
 ORDERS ||--|{ ORDER_ITEMS : contains
 PRODUCTS ||--o{ ORDER_ITEMS : references
 ORDERS ||--o{ PAYMENTS : receives
 WORKSPACES ||--o{ SUBSCRIPTIONS : subscribes
 PLANS ||--o{ SUBSCRIPTIONS : defines
 SUBSCRIPTIONS ||--o{ USAGE_EVENTS : tracks
```

## 4. Tenant isolation and SQL example
Use non-owner application DB role without BYPASSRLS; migration owner separate. Enable and FORCE row-level security on tenant tables, with both USING and WITH CHECK. Authentication and membership verified by service before setting transaction-local context. Restricted bootstrap/membership lookup and webhook resolution use narrowly scoped separate functions/roles, never broad app bypass. Reset context on connection return; every worker job sets context explicitly.
```sql
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_products ON products
USING (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid)
WITH CHECK (workspace_id = NULLIF(current_setting('app.workspace_id', true), '')::uuid);
-- After membership or trusted job authorization, inside a transaction:
SELECT set_config('app.workspace_id', :authorized_workspace_id, true);
```
The example uses a bound parameter in application SQL. RLS does not replace role/action authorization. Global plan data read-only to app. Ingress event resolution isolated; unmatched events quarantined.

The runtime role reads the `operix.public_plans` view, which filters inactive versions and projects public fields and limits. Provider IDs and private entitlement keys stay in the base table. A plan may be listed before it has a provider ID. Public visibility does not grant checkout or paid access.

## 5. Transactions and invariants
Order confirmation: lock draft and product rows sorted by id; check explicit confirmation, current prices and available stock = on_hand - reserved; changed price requires reconfirmation; reserve quantities, insert movements, set pending_payment and expiry, create outbox atomically. CHECK 0 <= stock_reserved <= stock_on_hand; quantity > 0; total = sum line totals (service/transaction invariant). Payment capture: verify account, amount, currency and order reference; lock order; insert deduped event; mark paid only when exact expected amount captured; late capture after expiry goes to reconciliation, not automatic fulfillment. Duplicate capture cannot increment stock/revenue. Fulfillment decrements on_hand and reserved exactly once. Expiry/cancel releases reservation once; paid cancellation/refund requires manual reconciliation outside MVP. Refund events reduce analytics net revenue without automatic stock changes.

Check the subscription entitlement and reserve one response before generation. A workspace lock serializes agent activation and reply quota changes. The `reply_usage` ledger binds each generation to one subscription, allowance window and lease. Settle it in the same transaction as the persisted AI response. Expired leases stop holding capacity, and a worker must present the current lease ID to settle or release it. Weekly and monthly plans use verified provider cycles. Yearly plans reset monthly from the verified subscription anchor, clamping each anniversary to the last day of shorter months. Subscription terms are snapshotted at checkout. Maintain separate token counters and spend caps when the reply runtime is implemented.

## 6. Indexes
Tenant-first indexes: conversations(workspace_id,state,last_message_at DESC,id), messages(workspace_id,conversation_id,created_at,id), customers(workspace_id,created_at,id), orders(workspace_id,state,created_at,id), orders(workspace_id,paid_at), products(workspace_id,active,sku), knowledge_chunks(workspace_id,revision_id), audit_logs(workspace_id,occurred_at DESC), usage_events(workspace_id,metric,occurred_at), outbox(state,available_at), webhook_events(state,received_at). Use scoped exact vector search for pilot; benchmark approximate HNSW with tenant/revision filtering and recall evaluation before adopting. Index FK columns. Query plans reviewed under realistic data.

## 7. Analytics definitions
Date filters use workspace timezone boundaries converted to UTC, half-open interval [start,end). Conversations = distinct conversations with inbound message in range. New customers = created in range. Leads = distinct newly captured lead records (lifecycle changes do not rewrite historical counts; retain audit transition). Confirmed orders = confirmed_at in range. Gross paid revenue = verified capture events in range; net = captures minus verified refund events in range (can be negative). Median/p95 first response = elapsed from first inbound to first outbound reply in conversation; exclude unanswered and show count. AI containment = resolved conversations with AI replies and no human intervention / resolved conversations with AI replies; derive intervention from audit transitions. Never present missing integration data as zero. Currency aggregations not mixed.

## 8. Retention and migration
Soft-delete disables access immediately; asynchronous purge removes related object/vector data and derived records where legally permissible; backup expiration documented. Financial records retained per approved policy, minimize PII via pseudonymization. See SECURITY.md. Migration tests from empty DB and previous release; backup before destructive operations; expand/backfill/validate/contract. Seed fake business only in local/test. No production secrets or customer dumps in fixtures.
