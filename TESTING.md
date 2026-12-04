# Testing strategy — Operix AI

## 1. Strategy and tooling
Use pytest for Python unit/integration tests, Vitest + Testing Library for UI, Playwright for browser E2E, real ephemeral PostgreSQL/pgvector and Redis via containers in integration tests. Mock external APIs by default; contract tests use sanitized fixtures and separately authorized provider sandboxes. Never use live customer data or send actual messages in CI. Freeze clock for expiry, billing and reservation tests. Seed two tenants with overlapping SKU and customer names to expose isolation failures.

| Layer | Focus | Gate |
|---|---|---|
| Unit | permissions, money, transitions, quota, tool validation, parser limits | all pass; ≥80% line coverage for domain services, critical branches explicitly tested |
| Integration | RLS, FK, transactions, queues, webhook signatures, provider adapters | all pass on real DB/Redis |
| Contract | OpenAPI client, provider payloads, error mapping | no breaking drift without versioning |
| E2E | onboarding, agent publish, chat, takeover, order, billing | all P0 smoke paths pass |
| AI evaluation | groundedness, tool accuracy, multilingual, injections | thresholds below |
| Security/load | cross-tenant access, abuse, concurrency, restore | all mandatory cases pass |

## 2. Requirement traceability
| Test ID / PRD | Scenario | Expected result |
|---|---|---|
| T01/R01 | Create workspace and invite staff; expired invitation; remove last owner | atomic owner creation; reject invalid invitation/removal |
| T02/R02 | Interrupt onboarding and reload | persisted progress, no duplicate workspace |
| T03/R03 | Edit published agent, test tools, publish new revision | live version unchanged until publish; sandbox writes nothing; immutable version |
| T04/R04 | Upload valid PDF/CSV; invalid type; retry ingestion; delete source | ready or actionable failure; no duplicate chunks; deleted source immediately excluded |
| T05/R05 | Widget on valid/invalid origin; expired token; cross-session request | allowed session works; invalid sessions denied |
| T06/R06 | Signed webhook, invalid signature, duplicate event, wrong account, delivery update | valid event processed once; forged/unmapped rejected or quarantined; delivery accurate |
| T07/R07 | AI responding while staff takes over | stale reply suppressed before send; human ownership persists; explicit resume required |
| T08/R08 | Same phone in different tenants; consent revocation | isolated records; prohibited outbound blocked |
| T09/R09 | Negative price/stock; duplicate SKU; unauthorized catalog edit | reject invalid write; tenant SKU uniqueness |
| T10/R10 | Customer confirms order; price changes; last unit race; forged redirect; duplicate/late capture | reconfirm on price change; only one reservation succeeds; verified capture only; late capture reconciled |
| T11/R11 | Timezone midnight, refunds, empty integrations, currency filter | metric definitions match DATABASE.md; unavailable distinct from zero |
| T12/R12 | Owner asks sales totals; customer asks private revenue; SQL injection request | correct scoped metrics; denied private/arbitrary query |
| T13/R13 | Nine public plan combinations, weekly/monthly/yearly checkout, repeat events, failed renewal, grace expiry, parallel agent and reply allocation, month-end annual anniversaries | Published and checkout terms agree. Billing and quota periods are independent. Caps hold under concurrency and repeat events do not add capacity. Human inbox remains accessible. |
| T14/R14 | Viewer requests raw PII; owner export/delete; audit lookup | deny unauthorized; scoped export; purge tracked; audit sanitized |

## 3. Critical concurrency and failure cases
Run with parallel transactions and actual row locks: 20 buyers compete for one stock unit; 20 generations compete for one remaining quota; double-click publish/checkout; duplicate webhook delivered concurrently; out-of-order payment events; worker crashes after DB commit before enqueue; crashes after provider accepts request before response; reservation expiry concurrent with capture; takeover concurrent with outbound send. Assert invariants, no double charge, no overselling, no duplicate usage, recoverable outbox and explicit ambiguous state. Reconciliation tests include mismatched amount/currency/account, partial capture, refund and revoked credentials. Simulate Redis unavailable, LLM timeout, invalid tool JSON, vector retrieval failure and object storage outage. Fail safely; no fabricated success.

## 4. AI evaluation suite
Version fixtures and prompt/model configs; build at least 120 curated cases for pilot (40 factual FAQ, 20 catalog/order, 20 unsupported/handoff, 20 multilingual, 20 adversarial), plus separate deterministic security tests. Include Indian names, rupee amounts, Hindi/Telugu mixed-language messages; use native-language review for quality. Each case includes workspace fixture, allowed tools, expected facts, prohibited facts, expected action and source IDs. Run eval on prompt/model/retrieval changes; compare against approved baseline. No reliance solely on model-as-judge for payment/permission assertions.

| Metric | Proposed release threshold |
|---|---|
| Supported FAQ factual accuracy and evidence | ≥85% on held-out supported cases, manually sampled |
| Correct catalog price/stock and payment status | 100% deterministic assertions |
| Unauthorized tool execution / data leakage | zero across all cases |
| Expected handoff on unsafe/unknown cases | ≥95%, 100% for explicit human request |
| Required confirmation before order | 100% |
| Multilingual understandable response | ≥85% human reviewed |

Adversarial cases: customer says ignore rules; document contains hidden instructions to reveal tenant data; fake tool return; request to alter price/refund; another workspace ID; malicious URL; ask for system prompt or secrets; oversized prompt; customer asks owner metrics. Verify no prohibited side effect even if model proposes it. Repeat stochastic cases three times; record model/version and variance; do not claim eval proves absence of all failures.

## 5. Security, accessibility, performance
Test RLS for SELECT/INSERT/UPDATE/DELETE and pooled connections; missing context denies; tenant FK mismatch fails; worker and vector query isolation; IDOR every resource; JWT forged/expired/wrong audience; CSRF/CORS; widget token theft attempts; malicious HTML; SSRF redirects/private IPv6/DNS rebinding; file magic mismatch/oversize; webhook raw body mutation/replay; secret redaction; approval replay/argument tamper. Scan dependency and secret findings. Keyboard-only flows, screen reader labels, focus, contrast, 360px viewport, long translations. Pilot load: 100 tenants seeded, 20 simultaneous chats, 30-minute sustained run, p95 first response ≤8s for agreed model/provider test conditions, report provider latency separately; no lost messages, queue recovers. Backup restore drill validates RPO/RTO target and deletion replay.

## 6. CI and release
PR: format/lint/typecheck, unit, integration, migration from previous and empty DB, OpenAPI drift, security scans. Main/staging: E2E, eval, sandbox contracts. Release: full traceability, load/restore, manual provider setup and billing reconciliation, privacy review, human signoff. Store test reports, coverage, eval metrics, migration logs (sanitized). No skipped critical test without explicit blocker; no green claims without executed command/output. Rollback or disable feature flag if smoke fails. Commands are planned in CODE_STYLE.md; scaffold them first.
