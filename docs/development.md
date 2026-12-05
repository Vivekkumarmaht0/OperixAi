# Operix AI development setup

## Run the local sandbox

Use Python 3.12 or 3.13 and a running Docker engine with Compose v2 and Linux containers. On Windows, start Docker Desktop, verify that `docker info` and `docker compose version` succeed, and run these commands in PowerShell from the repository root.

```powershell
python scripts/local.py bootstrap
python scripts/local.py dev
```

Bootstrap creates `.env` on first use, generates any missing dependency lockfiles, and builds the API and web images. Dependency resolution and image pulls need registry access. To preserve the same dependency graph across machines, include the generated `apps/api/uv.lock` and `apps/web/pnpm-lock.yaml` in version control.

Open `http://localhost:3000` for the public site or `http://localhost:3000/login` to sign in. In sandbox mode, use `owner@example.com` with `SANDBOX_OWNER_PASSWORD` or `staff@example.com` with `SANDBOX_STAFF_PASSWORD`. Sign-in opens the dashboard for an eligible subscription. Other customers land on `/app` or resume their selected checkout. First sign-in provisions the underlying account automatically. Use the `localhost` address so browser form submissions match `WEB_ORIGIN`.

In account settings, the owner can open **Invite a team member** and generate a code for `staff@example.com`. In a private window, sign in as staff and use **Join with an invitation**. The code works once for the invited account within 48 hours. Share it privately.

Compose runs the database migration before the API starts. API health endpoints are available at `http://localhost:8100/health/live` and `http://localhost:8100/health/ready`. Readiness checks PostgreSQL, the restricted runtime role, and Redis. Run `docker compose down` to stop the stack and retain its local data volumes.

## Verify changes

| Command | What it runs |
| --- | --- |
| `python scripts/local.py lint` | Ruff, ESLint and formatting checks |
| `python scripts/local.py typecheck` | mypy and TypeScript |
| `python scripts/local.py test` | OpenAPI client drift, API tests, and isolation checks against local PostgreSQL and Redis |
| `python scripts/local.py e2e` | Playwright against the local web and API stack |
| `python scripts/local.py check` | All four checks above |
| `python scripts/local.py contracts` | Rebuild the API image and regenerate the TypeScript client from FastAPI OpenAPI |

Run the tests against a local Compose stack in `sandbox` auth mode. If your `.env` selects Supabase, set `AUTH_MODE=sandbox` in the shell before running the checks. Clear the shell override and run `python scripts/local.py dev` to return the running app to Supabase. The checks build images from the current source, and the tests create disposable workspaces and users in the local database. Commands are also available as Makefile targets on systems with `make` installed.

## Configure hosted authentication and test checkout

For a new Supabase PostgreSQL database, apply `supabase/migrations/20261202000100_operix_roles.sql` as the project database administrator. Set separate passwords for `operix_runtime` and `operix_migrate` using psql's interactive `\password` command. Use TLS direct or session-pooler DSNs in SQLAlchemy's `postgresql+psycopg://` format with `sslmode=require`. Set `SUPABASE_DATABASE_URL` for the runtime role and `SUPABASE_MIGRATION_DATABASE_URL` for the migration role. Keep the operix schema private. Run `docker compose -f compose.yaml -f compose.supabase.yaml run --rm migrate` to install the application schema, then start the stack with both Compose files. FastAPI verifies Supabase identities and processes Razorpay webhooks against this database. Existing local subscriptions and provider plan mappings require a separate data transfer before switching a populated installation.

Use a separate Supabase development project with email/password signup, email confirmation and asymmetric ES256 or RS256 JWT signing enabled. Set `AUTH_MODE=supabase`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_AUDIENCE=authenticated`, and `WEB_ORIGIN=http://localhost:3000` in `.env`. Set the Supabase Auth Site URL to that web origin. Allow these redirect URLs in Supabase Auth.

- `http://localhost:3000/auth/callback`
- `http://localhost:3000/auth/callback?kind=recovery`

Use `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=email` in the Confirm signup template. Use `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery` in the Reset password template. Operix opens `/reset-password` after a verified recovery callback. For a hosted test deployment, use its HTTPS web origin in these settings.

Supabase stores the browser session in persistent HttpOnly cookies. Operix refreshes the session on private pages and API calls, returns signed-in visitors to `/app` from the sign-in and registration pages, and clears the session on Sign out. Supabase project session timeout and revocation settings still apply.

The sign-in and registration pages also support Google through Supabase Auth. In Google Cloud, create a Web OAuth client and register your Supabase project’s `https://<project-ref>.supabase.co/auth/v1/callback` as its authorized redirect URI. Enable Google in Supabase Authentication → Sign In / Providers and enter the Google Client ID and Client Secret there. Supabase redirects back to the Operix `/auth/callback` URL allowlisted above. Keep the Google secret in Supabase. Configure custom SMTP in Supabase when confirmation and reset emails must reach addresses outside the project team. [Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

Set `BILLING_MODE=razorpay_test`, `RAZORPAY_KEY_ID` (a key starting with `rzp_test_`), `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_ACCOUNT_ID` and `RAZORPAY_TOTAL_COUNT` (defaults to 6, subject to Razorpay limits). Create one Razorpay test plan per published combination in [the pricing table](../PRD.md#6-subscription-pricing-and-quotas). Use the catalog amount in paise, INR and interval `1` with the matching Razorpay period. Update each active row’s private `provider_plan_id` using the migration/operator role, keyed by `code` (`starter`, `growth`, `professional`) and `interval` (`week`, `month`, `year`). The database enforces unique provider IDs and FastAPI verifies each mapped plan before creating a subscription. Pass the provider credentials to the API environment only.

With Razorpay test credentials configured, run `docker compose run --rm migrate python scripts/provision_razorpay_test_plans.py --apply` once. It validates the exact approved nine-plan matrix, creates missing **test** plans only, maps their private IDs to the local catalog, and validates an existing mapping before leaving it untouched. It refuses non-`rzp_test_` keys. Never run it with live credentials.

Set the Razorpay test webhook URL to `https://<public-test-api-host>/api/v1/webhooks/razorpay/billing`. Its local equivalent is `http://localhost:8100/api/v1/webhooks/razorpay/billing`. Razorpay needs a publicly reachable HTTPS test endpoint. Subscribe to `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.paused`, `subscription.resumed`, `subscription.completed`, and `subscription.cancelled`.

Pay Now opens Razorpay Checkout from the Operix order summary. FastAPI checks the Checkout signature against the stored workspace subscription. Access starts after a verified captured charge and paid period. Signed webhooks record lifecycle events. Pending checkouts also recover through authenticated Razorpay API reads of the matching subscription, paid invoice and captured payment. The checkout page polls for confirmation and then opens the dashboard. If a provider request times out after an ambiguous create or cancellation, review the provider record using the subscription ID or the `operix_intent` and `operix_workspace` notes before retrying or clearing the intent. Run local tests with sandbox auth. Billing can use `BILLING_MODE=sandbox` and a separate `SANDBOX_BILLING_SECRET` for signed local fixtures.

Set `PUBLIC_SUPPORT_EMAIL` in `.env` to show a public contact address on `/contact`. See [route access and rollout](routes.md) for subscription and admin availability.
