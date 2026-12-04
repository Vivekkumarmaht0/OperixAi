# Operix AI UI and UX audit

## Findings and priorities

| Priority | Finding | Change |
| --- | --- | --- |
| High | Sign-in could send a customer who selected a plan into the business profile wizard. | Keep the selected plan through authentication and open checkout directly. Paid users continue to enter the verified dashboard. |
| High | Mobile public navigation left the page interactive and dashboard navigation hid sign-out. | Share a native modal drawer across the public site, dashboard and AI Workspace. Add workspace switching and account actions to the dashboard drawer. |
| High | The inbox could save a new conversation and then display an error. Narrow layouts placed message history below the list. | Reset the actual submitted form after creation, open the returned thread and use a list-to-detail layout with Back on mobile. |
| Medium | Some marketing copy described implemented tools as planned or said checkout was always unavailable. | Explain the website-agent workflow, link the hero to the plan catalog, and identify the scope of the website widget and subscription billing. |
| Medium | A clean saved agent draft had a disabled Save and test button, and editor tabs scrolled sideways on phones. | Offer a direct path to the Playground for clean drafts and show all four tabs in a phone-sized grid. |
| Medium | Several small controls had limited tap targets or used white text on Ember. | Make drawer controls at least 44 pixels, use Ink on Ember, and document the corrected Carbon and accent values. |

## Implemented surfaces

- **Public pages.** Updated the home page, marketing sections, feature and integration descriptions, and documentation for publishing a first agent. Pricing uses the existing server catalog and formats Indian currency consistently. The demo remains labeled as fictional.
- **Authentication and checkout.** Added password visibility controls, kept field values on server validation errors, carried plan selection into checkout, exposed renewal terms and provided a recovery message when the payment window closes.
- **Workspace dashboard.** Added a collapsible desktop sidebar, a modal workspace menu on smaller screens, workspace-preserving return links, and a setup checklist sourced from existing workspace records.
- **Agent Studio and business knowledge.** Kept the merged knowledge, setup, playground and history flow. Made the step tabs fit narrow devices, let published-agent controls wrap at tablet sizes, and fetched the initial agent alongside its knowledge data. Restricted the owner assistant link to users who can open it.
- **AI Workspace.** Added search across loaded conversation titles, a history drawer and reply copying alongside report download. Added mobile safe-area support.
- **Unified Inbox.** Added local search and status filtering of loaded threads, distinct conversation list and detail views on phones, keyboard focus after opening or returning, and recovery for failed message loads.
- **Workflows, integrations and billing.** Used a compact ordered workflow layout on phones, grouped provider setup requirements by category, and displayed billing frequency. Current provider and entitlement checks still come from the existing backend.

## Boundaries

This pass targets implemented MVP routes. Sales, inventory, marketing, analytics and other placeholder modules still display their existing availability or entitlement state. The platform administrator route requires a separate identity and authorization design. External channel connection flows depend on provider adapters and credentials. Invoice history, tax breakdowns, upgrades and downgrades require verified billing data and supported backend actions. The browser can only offer message delivery, uploads, streaming, or other capabilities when the corresponding backend supports them.

No schema or API contract change is required. Live signup or recovery email, Google OAuth, Razorpay payment and third-party messaging require separate provider verification. Any real-user Core Web Vitals or WCAG 2.2 AA conformance claim requires broader testing.

## Verification results

- The production Next.js build, ESLint, TypeScript and Prettier checks passed. A fresh local PostgreSQL database migrated to Alembic head. The FastAPI suite passed 30 tests and 15 subtests, covering tenant and role checks, subscription verification, agents, workflow runs and inbox data.
- The standard Playwright suite passed 24 tests in Chromium. Coverage includes reduced motion, keyboard navigation, signed-out routing, preserved plan selection, all nine published prices, password visibility, invitation revocation and the local Agent Studio playground.
- Chromium checked 15 public and preview routes at 320, 375, 390, 430, 600, 768, 1024, 1280, 1440, 1920 and 2560 pixels. It reported no page-width overflow or uncaught page errors across 165 combinations. An automated axe scan on those pages at 375 pixels found no violations for the selected WCAG A and AA rules after the contrast corrections.
- A separate sandbox browser run selected Growth Monthly, signed in, confirmed the displayed charge, waited for payment confirmation, and opened the paid dashboard after FastAPI accepted a signed sandbox event. The first-run tour opened and the Inbox created a conversation through the real workspace API. Ten authenticated routes were checked at all eleven widths. No external payment was made.
- The paid sandbox also saved a business website in the profile, uploaded and indexed a text document, created an agent, opened its playground, published a version, and generated website installation code. The published configuration exposed the tablet overflow that prompted the final wrapping fix.
- Microsoft Edge passed the mobile drawer and pricing navigation touch check in a 600 × 390 landscape viewport. Firefox, Safari and physical device behavior remain unverified.
- Three cold local Chromium runs at 390 pixels, with 4× CPU throttling, 80 ms network latency and 1.6 Mbps download throughput, recorded a median landing LCP of 976 ms and CLS of 0.000. The same probe on the previous local build recorded a median LCP of 1,144 ms and CLS of 0.000. These local runs do not establish a field improvement or measure real-user INP.
- Local screenshots were captured under `artifacts/review/responsive`. The set includes the landing, pricing, dashboard, Agent Studio and AI Workspace at all eleven sizes.

## Changed paths

- Public shell and conversion flow under `apps/web/app`, including `site-chrome.tsx`, `navigation-drawer.tsx`, `page.tsx`, `landing/`, `[publicPage]/page.tsx`, `plan-card.tsx`, `account-destination.ts`, `auth-form.tsx`, `password-field.tsx`, `reset-password/page.tsx`, `form.tsx` and `checkout/`.
- Shared styles and feedback in `brand.css`, `layout.tsx` and `loading.tsx`. Workspace changes under `apps/web/app/app/` affect the dashboard, agents, AI Workspace, inbox, settings, billing, integrations, workflows and leads.
- Playwright changes under `apps/web/tests/` cover navigation, landing conversions, route access and the merged Agent Studio editor.
- Corrected `DESIGN_SYSTEM.md` and `docs/routes.md`. Cleared populated Razorpay values from `.env.example`. The template uses empty provider placeholders.
