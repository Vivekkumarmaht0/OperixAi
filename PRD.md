# Product Requirements Document — Operix AI

Status: proposed v1 | Market: Indian SMBs | Product name: working name

## 1. Vision
A self-service, subscription-based AI business workspace that lets owners create branded agents, connect communication channels, answer customer questions from business knowledge, and manage leads, orders and analytics. Owners should not need to write code. The platform is not a general-purpose chatbot or an autonomous accountant.

## 2. Users and outcomes
| Persona | Jobs to be done |
|---|---|
| Owner | Configure agents, connect channels, manage billing, approve actions, understand performance |
| Manager | Manage products, knowledge, orders, staff and conversations within assigned permissions |
| Support staff | Respond to assigned conversations and take over AI chats |
| Customer | Ask questions, receive accurate prices, place orders, request human help |
| Platform operator | Monitor service health and abuse without unrestricted access to tenant content |

Initial segment: small retailers and service businesses with repeated WhatsApp enquiries. Validate willingness to pay with 10 pilot businesses before widening scope.

## 3. Scope and priorities
P0 = required for pilot launch; P1 = next release; P2 = future. Do not show unimplemented features as working.

| ID | Priority | Requirement and acceptance criteria |
|---|---|---|
| R01 | P0 | Sign up, verify identity, create workspace; owner membership created atomically; invite staff; other tenants cannot read workspace data. |
| R02 | P0 | Onboarding wizard: business profile, catalog, knowledge, agent, test, deploy. Save progress and resume. |
| R03 | P0 | Agent builder: name, tone, languages (English/Hindi/Telugu pilot), instructions, allowed tools, escalation rules, hours; draft and published versions; test without real side effects. |
| R04 | P0 | Upload text/PDF/CSV or approved public website pages; show ingestion status, errors, source metadata and delete/reindex controls. Agent answers from published knowledge; unknown answers escalate. |
| R05 | P0 | Embeddable website chat; workspace/agent-specific widget configuration; anonymous session token; origin allowlist, limits and human handoff. |
| R06 | P0 | WhatsApp Cloud API adapter: connect authorized business account, verify webhook signatures, receive messages, send permitted replies, handle delivery status and disconnect. Live release gated by provider approval and onboarding validation. |
| R07 | P0 | Unified inbox: channel, customer, status, assignment, history, manual reply, AI pause/resume; agent must stop automated replies during human ownership. |
| R08 | P0 | Customer records and leads: contact, consent, tags, lifecycle, channel identities, search; no cross-tenant identity matching. |
| R09 | P0 | Catalog CRUD: SKU, price in INR minor units, active status, stock; source of truth is database, not model output. |
| R10 | P0 | Create draft orders from conversation; verify stock and price, confirm explicitly, reserve stock atomically, generate hosted payment link when enabled; verified provider event marks paid. |
| R11 | P0 | Dashboard: conversations, response time, leads, confirmed orders, paid revenue, usage and date filters; empty states; definitions in DATABASE.md. |
| R12 | P0 | Owner AI Workspace with private conversation history, reports and business recommendations. Cite data sources and as-of times. Owners may confirm typed proposals to create, pause or activate agents. Analytics remains read-only and tools use existing permission and quota checks. |
| R13 | P0 | Weekly/monthly/yearly recurring plans, hosted checkout, entitlements, usage caps, cancellation, failed-payment handling, invoice links; billing period from provider. |
| R14 | P0 | Settings: roles, audit history, export/delete requests, retention, integration status, notification settings. |
| R15 | P1 | Marketing campaigns with documented opt-in, approved templates, audience preview, spend limit and approval; unsubscribe suppression. |
| R16 | P1 | Appointments, reminders, inventory alerts, Shopify/WooCommerce, Google Sheets and calendar integrations. |
| R17 | P1 | Specialized sales, support, order and analytics agent templates; configurable event-condition-action workflows. |
| R18 | P2 | Voice, Instagram/email, forecasting, marketplace, mini websites, multi-branch and white label. |

## 4. Primary journeys
**Owner setup:** sign up → create workspace → add catalog and policies → create draft agent → simulate customer chat → publish → install widget or connect WhatsApp → monitor inbox and reports.

**Customer purchase:** ask about item → agent retrieves verified catalog → asks quantity and delivery details → displays server-calculated total → customer confirms → transaction creates reservation/order → hosted payment link → verified webhook marks paid → owner fulfills → customer receives allowed status update. If stock or payment fails, show accurate status and offer human support.

**Human escalation:** customer requests human, unsupported question, uncertain answer, sensitive action, or repeated failure → conversation enters HUMAN_PENDING → assigned staff accepts → AI paused → staff replies → authorized staff explicitly resumes AI.

## 5. Business rules
- Workspace is tenant boundary. Every membership, record, search and tool invocation is scoped.
- Published version is immutable; edits require new version. Agent sandbox uses simulated tool results.
- Customer-facing agents cannot access private financial reports, staff records or unrelated customers.
- No made-up prices, stock, policies or payment confirmations. Use tools or state unavailable.
- Refunds, discounts beyond configured policy, bulk outbound messages and destructive changes require explicit approval; refund execution is outside P0.
- Customer payment funds belong to merchant; platform subscriptions are separate. Merchant payment integration requires authorized merchant credentials/account and provider support; never collect card details.
- Outbound messaging respects consent, templates, opt-outs and channel policies; no scraped leads.

## 6. Subscription pricing and quotas

| Plan | Weekly | Monthly | Yearly | Active AI agents |
|---|---:|---:|---:|---:|
| Starter | ₹129 · 115 replies/week | ₹499 · 500 replies/month | ₹4,790 · 500 replies/month | 1 |
| Growth | ₹379 · 460 replies/week | ₹1,499 · 2,000 replies/month | ₹14,390 · 2,000 replies/month | 3 |
| Professional | ₹999 · 1,380 replies/week | ₹3,999 · 6,000 replies/month | ₹38,390 · 6,000 replies/month | 10 |

All prices are per business workspace. Weekly billing lowers the upfront charge. Yearly plans charge upfront and save roughly 20% compared with 12 monthly payments. Growth Yearly charges ₹14,390 upfront, saves ₹3,598 compared with 12 monthly payments, and includes 2,000 AI replies each month from the subscription start date.

Read pricing from the server catalog. Count one successfully persisted AI response as one reply and deduplicate by generation ID. Track tokens and provider costs separately. Validate limits, messaging fees and tax treatment before sale. All plans have finite usage allowances. A trial is optional and requires abuse controls. The proposed failed renewal policy provides three days of grace, then switches the workspace to read-only access with AI outbound disabled. Owners retain export and billing access. Cancellation takes effect at the end of the billing period unless refund or consumer obligations dictate otherwise.

## 7. Success measures and launch gates
Pilot targets (hypotheses): 80% of pilot owners publish an agent within 20 minutes; ≥85% supported FAQ answers grounded and correct in curated eval; 100% cross-tenant isolation tests pass; zero unauthorized mutations; p95 first response ≤8s under agreed pilot load, excluding documented provider outages; 99.5% monthly service availability target. Measure lead conversion only where attributable, not all enquiries. Track paid revenue net of verified refunds, AI containment, escalation, response time, weekly active workspaces, conversion to paid, gross margin and churn.

Launch gate: R01–R14 acceptance tests, security review, restore drill, provider sandbox/live approval, billing reconciliation, accessibility check, support runbook and legal/privacy review. If provider unavailable, label integration unavailable; do not simulate live connection.

## 8. Non-goals and open decisions
P0 excludes autonomous refunds, payroll, medical/legal advice, arbitrary SQL, custom model training, mass campaigns, voice and marketplace. The pricing in §6 is the implementation baseline and remains subject to launch validation. Confirm pilot segment, providers, GST/invoicing, privacy obligations, data residency, merchant onboarding and budget before production. See ARCHITECTURE.md, DATABASE.md, SECURITY.md and TESTING.md for implementation contracts.
