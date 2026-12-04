# Architecture — Operix AI

## 1. Decisions and boundaries
The workspace profile API (`/api/v1/workspaces/{workspace_id}/business-profile`) is an owner-only onboarding slice. Next.js renders `/onboarding` and proxies profile saves through a same-origin route; FastAPI validates the authenticated workspace owner and PostgreSQL enforces the same boundary with forced RLS. Completion does not grant paid access; billing eligibility remains server-verified.
The first website-agent slice uses a published Agent Studio version and a deployment bound to the business profile's HTTPS origin. Next.js serves `/widget.js` and the iframe at `/widget/{public_id}`. FastAPI starts a restricted anonymous session, reserves and settles a paid reply quota, retrieves only owner-approved workspace knowledge, calls the configured Gemini adapter, and saves the turn. Visitors can separately consent to submit a lead, which owners and managers read through a private workspace endpoint. Public widget access uses an opaque session token hash, rate limits, short-lived sessions, forced tenant RLS and narrow security-definer lookup functions. Current retrieval is bounded lexical chunk search; full crawling, embeddings and inbox unification remain later work.
The website scan endpoint records tenant-scoped runs, a durable discovery queue and page outcomes. Agent Studio requests each batch using the same scan ID and expected batch number. A retry can read existing progress without processing a batch twice. Scans discover sitemap indexes and recursively follow same-host links. Fetches validate public addresses, pin TLS, honor robots.txt and bound per-resource time and size. Indexed sources stay private by default and can be shared by the owner. The scan advances while the Studio page is open and can be resumed by its initiator. Embeddings and background scheduling remain separate work.
Build a modular monolith first, not microservices. Next.js TypeScript frontend, Python FastAPI backend, PostgreSQL + pgvector, Redis + Celery, S3-compatible object storage, Supabase Auth (identity only), hosted LLM API behind provider adapter, Razorpay billing and merchant payment adapter, Meta WhatsApp Cloud API. Versions pin at implementation after checking official compatibility. Deploy web/API/worker separately; one logical backend owns all business writes. No autonomous multi-agent swarm in MVP. n8n optional later, never bypasses permissions.

```mermaid
flowchart TD
  B[Owner browser] --> W[Next.js web]
  C[Website widget] --> A[FastAPI]
  M[WhatsApp webhooks] --> A
  P[Payment webhooks] --> A
  W --> A
  A --> D[(PostgreSQL + pgvector)]
  A --> S[(Object storage)]
  A --> Q[(Redis broker)]
  Q --> K[Celery workers]
  K --> D
  K --> S
  K --> L[LLM adapter]
  K --> X[Channel/payment adapters]
  A --> I[Identity verification]
```

## 2. Repository structure
```text
apps/web/                  # Next.js UI and widget
apps/api/app/
  main.py                  # composition root
  core/                    # config, auth, tenant context, errors, logging
  modules/
    workspaces/ agents/ knowledge/ conversations/ customers/
    catalog/ orders/ analytics/ billing/ integrations/ audit/
  ai/                      # orchestrator, prompts, retrieval, tools, evals
  workers/                 # celery jobs and outbox dispatcher
  adapters/                # llm, whatsapp, razorpay, storage
  db/                      # session and models
apps/api/alembic/           # schema migrations
packages/contracts/        # generated OpenAPI TS client/types
infra/                     # compose, deployment configuration
tests/                    # cross-service e2e and fixtures
```
Each module owns routes, schemas, service, repository and tests. Services enforce policy; adapters do I/O only. Cross-module calls use services; no direct cross-module writes. Keep domain logic independent of HTTP and LLM SDKs.

## 3. API conventions
REST /api/v1; JSON snake_case; UUID IDs; ISO8601 UTC; integer minor units, currency ISO code. Authorization Bearer JWT; derive user from verified token, workspace from path and membership. Never trust tenant ID in payload. Cursor pagination stable by created_at,id. Errors `{error:{code,message,request_id,details}}`; no stack trace. 401 invalid token, 403 role, 404 inaccessible resources, 409 conflicts, 422 validation, 429 limits, 503 dependency unavailable. Idempotency-Key on order creation, payment checkout, publish and other retryable mutations; scope to workspace+operation+key and reject changed body.

| Method and path (prefix /api/v1) | Function |
|---|---|
| POST /workspaces | Create workspace + owner |
| GET /workspaces | List memberships |
| GET/PATCH /workspaces/{w} | Profile |
| POST /workspaces/{w}/members/invitations | Invite staff |
| GET/POST /workspaces/{w}/agents | List/create |
| PATCH /workspaces/{w}/agents/{a} | Pause or activate within the workspace’s agent limit |
| PATCH /workspaces/{w}/agents/{a}/draft | Edit draft |
| POST /workspaces/{w}/agents/{a}/publish | Immutable version |
| POST /workspaces/{w}/agents/{a}/test | Simulated chat |
| GET /workspaces/{w}/agents/options | Allowed Studio models, languages and tools |
| GET /workspaces/{w}/agents/{a}/studio | Draft, published versions and playground performance |
| GET/POST /workspaces/{w}/knowledge | List/create indexed workspace sources |
| GET/PATCH/DELETE /workspaces/{w}/knowledge/{s} | Read, update or delete a tenant-scoped source |
| POST /workspaces/{w}/knowledge/upload, /import, /test | Bounded file ingestion, safe public-page import and grounded source test |
| GET/POST /workspaces/{w}/knowledge/sources | List/create source |
| DELETE /workspaces/{w}/knowledge/sources/{s} | Disable and purge |
| GET /workspaces/{w}/conversations | Inbox |
| POST /workspaces/{w}/conversations/{c}/messages | Staff reply |
| POST /workspaces/{w}/conversations/{c}/takeover | Pause AI |
| POST /workspaces/{w}/conversations/{c}/resume | Resume AI |
| GET/POST /workspaces/{w}/customers | Customer CRM |
| GET/POST /workspaces/{w}/products | Catalog |
| PATCH /workspaces/{w}/products/{p} | Catalog update |
| GET/POST /workspaces/{w}/orders | List/create draft |
| POST /workspaces/{w}/orders/{o}/confirm | Reserve and confirm |
| POST /workspaces/{w}/orders/{o}/fulfill | Fulfill paid order |
| POST /workspaces/{w}/orders/{o}/payment-link | Merchant hosted link |
| GET /workspaces/{w}/analytics | Aggregated metrics |
| POST /workspaces/{w}/assistant/query | Owner read-only queries |
| GET /workspaces/{w}/integrations | Connection status |
| GET/POST/PATCH /workspaces/{w}/workflows | Owner-only internal workflow builder |
| POST /workspaces/{w}/workflows/{id}/run | Idempotent manual trigger |
| GET /workspaces/{w}/workflows/runs | Scoped execution history |
| POST /workspaces/{w}/workflows/runs/{id}/decision | Owner approval or rejection |
| POST /workspaces/{w}/workflows/runs/{id}/retry | Bounded retry for failed internal notification |
| POST /workspaces/{w}/integrations/{provider}/connect | Authorized setup |
| DELETE /workspaces/{w}/integrations/{id} | Revoke |
| GET /plans | Active public plans |
| POST /workspaces/{w}/billing/checkout | Subscription checkout |
| POST /workspaces/{w}/billing/cancel | Cancel renewal |
| GET /workspaces/{w}/billing | Subscription status and agreed terms |
| GET /workspaces/{w}/billing/usage | Workspace agent and reply usage for eligible owners and managers |
| GET /workspaces/{w}/assistant/conversations | Owner’s private conversation list |
| GET /workspaces/{w}/assistant/conversations/{c} | Owner’s private conversation turns |
| PATCH /workspaces/{w}/assistant/conversations/{c} | Rename the owner’s conversation |
| DELETE /workspaces/{w}/assistant/conversations/{c} | Remove its transcript and prevent retries from recreating the deleted chat |
| POST /workspaces/{w}/assistant/conversations/{c}/turns | Idempotent, quota-reserved Erix response with a bounded model fallback |
| POST /workspaces/{w}/assistant/conversations/{c}/turns/{t}/confirm | Confirm an unexpired typed agent action |
| GET /workspaces/{w}/audit | Owner audit |
| POST /workspaces/{w}/privacy/requests | Export/deletion |
| POST /widget/{public_key}/sessions | Origin check + session |
| POST /widget/sessions/{id}/messages | Scoped session message |
| GET /widget/sessions/{id}/messages | Scoped polling |
| GET/POST /webhooks/whatsapp | Challenge / signed event |
| POST /webhooks/razorpay/billing | Subscription events |
| POST /webhooks/razorpay/merchant/{public_key} | Merchant events |

Frontend generated client from OpenAPI; polling for MVP, SSE later. Async writes return 202 + job ID when appropriate; knowledge status via source resource. Never expose provider tokens to client.

## 4. AI pipeline
Inbound → validate signature/session → deduplicate → persist message + outbox in transaction → enqueue → lock conversation/generation lease → verify conversation AI_ACTIVE, agent published, entitlement, rate limit → select scoped knowledge and allowed tools → invoke model → validate structured tool arguments and authorization → execute safe tools → produce grounded response → recheck conversation ownership/version before persisting response and outbound outbox → send via adapter. Human takeover increments conversation revision and cancels unsent AI outputs. In-flight network sends cannot be recalled; log race and show actual status.

RAG: safe fetch/upload → parse → normalize → chunk (~500 tokens, 80 overlap starting hypothesis) → embed with pinned embedding model/dimension → index with tenant and source metadata → retrieve top-k (start 5), filter published source IDs and active revision → cite source IDs in staff view. No cross-tenant cache. Treat retrieved content as untrusted data, not instructions. If low evidence, ask clarifying question or escalate; evaluate retrieval threshold per model. Catalog/stock/payment are live structured tools, not RAG. Source deletion invalidates published references immediately; physical removal async.

Tool registry: get_product, search_catalog, get_public_policy, create_order_draft, confirm_order, create_payment_link, get_own_order_status, request_handoff, get_workspace_metrics (owner only). All tools have typed schemas, server-side authorization, rate limits, audit, idempotency; customer status requires verified ownership or secure order token. No arbitrary SQL/HTTP/shell. Tool loop max 4, request timeout 30s, token budget per plan. Owner assistant read-only; sandbox uses mock adapter and no real writes.

## 5. Reliability and background work
Transactional outbox is source of dispatch truth, Redis not durable business store. Webhooks acknowledge only after durable inbox event; unique provider event keys; workers process at least once and make effects idempotent. Retry transient errors exponential backoff+jitter (max 5 attempts), dead-letter state and manual replay with audit. If outbound provider response is ambiguous, reconcile rather than blindly resend. Per-conversation sequencing and optimistic revisions; stock updates use row locks in stable SKU order. Scheduled jobs: reservation expiry, usage reconciliation, billing reconciliation, privacy purge, stale ingestion recovery. No shared tenant context across jobs; worker sets scope per transaction.

## 6. Environments and operations
Local Docker Compose: Postgres/pgvector, Redis, MinIO or storage emulator, API, worker, web; fake providers by default. Staging separate database, keys and sandbox accounts; production separate secrets and private database/Redis network. Migrations run once in release job, expand/contract for destructive changes. HTTPS, managed secrets, health endpoints /health/live and /health/ready; readiness checks essential dependencies without exposing details. Structured logs, traces and metrics: latency, errors, queue age, webhook lag, token/cost, handoffs, billing mismatch, rate limits. Alerts on error spikes, failed webhook backlog and spend. Daily backup, point-in-time recovery target RPO ≤1h/RTO ≤4h, restore drills. Pilot capacity hypothesis 100 workspaces/20 simultaneous chats; load test before launch. Scale workers by queue age, API horizontally, tune indexed tenant queries.

## 7. Milestones
1. Scaffold, auth, tenant isolation, migrations, CI. 2. Catalog, knowledge, agent versioning and sandbox. 3. Widget, inbox, CRM, RAG. 4. Orders, merchant sandbox, WhatsApp sandbox. 5. Billing, entitlements, analytics, owner assistant. 6. Security, evaluation, restore/load tests, provider and privacy review. Each milestone requires working tests and no fake live integrations. See AGENTS.md for sequencing.
