# Application routes and rollout

These routes cover R01 (identity and membership), R02 (onboarding), R13 (billing) and R14 (workspace settings). FastAPI authorizes workspace access and verifies payment evidence for paid actions.

| Routes | Access and current behavior |
| --- | --- |
| `/`, `/features`, `/solutions`, `/integrations`, `/pricing`, `/about`, `/contact`, `/docs` | Public product information. `/pricing` shows configured active plans by billing period. Provider connections are unavailable. `/contact` shows a mail link when the operator supplies `PUBLIC_SUPPORT_EMAIL`. |
| `/login`, `/register`, `/forgot-password`, `/auth/callback`, `/reset-password` | Public entry points. Supabase SSR handles confirmed email/password accounts and Google sign-in when the provider is enabled. Password changes require a verified recovery session. The sandbox uses preconfigured accounts. |
| `/checkout` | Verified identity required. Only a workspace owner can start checkout. The selected plan is preserved through sign-in. Checkout polls the workspace’s billing state and sends eligible subscribers to the dashboard. |
| `/onboarding` | Verified identity required. Optional business setup for an authenticated owner. Selecting a plan sends an unpaid customer straight to checkout, and subscribers can edit business details from the dashboard. |
| `/app/dashboard` | Verified workspace membership, a role with dashboard access and the dashboard entitlement from an eligible subscription. Shows agent counts for owners/managers, owner audit activity and subscription alerts. The dashboard also shows the workspace’s knowledge and lead counts when available and links to an agent setup checklist. The public sample dashboard uses fictional data. |
| `/app/agents` | Eligible owners and managers can configure drafts, test agents with Gemini, publish immutable versions, monitor playground performance and pause or activate agents within the plan cap. Customer-channel deployment requires its integration. |
| `/app/ai-workspace` | Eligible workspace owners can chat with Gemini using authorized workspace data, save reports and confirm supported agent actions. History is scoped to workspace and owner. |
| `/app/knowledge` | Redirects into Agent Studio’s Business knowledge tab. Eligible owners and managers can create, update, delete and test sources. Only approved customer-visible sources can be retrieved by published website agents. |
| `/app/inbox` | Verified identity and eligible subscription; conversation access is role and assignment scoped. |
| `/app/integrations` | Workspace owner only. Shows verified local capability and activity; provider connections remain unavailable. |
| `/app/workflows` | Eligible workspace owner only. Manual and website enquiry triggers create internal notifications with optional owner approval. |
| `/app/customers`, `/app/orders`, `/app/inventory`, `/app/analytics`, `/app/marketing` | Verified identity and a backend entitlement for the module required. Only the access state is available. |
| `/app/billing` | Verified identity and owner membership in the selected workspace. Shows verified billing status and plan usage and offers end-of-period cancellation. |
| `/app/settings` | Verified identity. Existing workspace creation and joining remain available. The API controls workspace membership and limits team, rename and audit operations to owners. Legacy `/?workspace=<uuid>` links redirect here and go through the same checks. |
| `/admin` | Reserved for platform administrators. Returns 404 while there is no platform administrator identity source. |

Private pages verify the browser session through the FastAPI workspace endpoint. Sign-in destinations are limited to recognized internal routes. The origin check and nonce-based Content Security Policy cover the new pages and their forms. The local browser suite checks signed-out redirects, sandbox sign-in, workspace ownership, paid route denial and platform admin denial.

The web app serves Inter 4.1 locally. The bundled font license is in [OFL.txt](../apps/web/app/fonts/OFL.txt).

The landing page uses fictional data for the dashboard and a scripted, browser-only assistant. Its pricing tabs and plan links use published catalog records.

See the [hosted test setup](../README.md#configure-hosted-authentication-and-test-checkout) for provider settings. Platform administrator roles and auditing belong to the administration milestone. Contact details and legal footer destinations require operator-provided values or approved policies.
