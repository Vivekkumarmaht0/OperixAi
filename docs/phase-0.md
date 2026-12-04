# M0 implementation plan

| Order | Requirement | Files | Acceptance |
| --- | --- | --- | --- |
| 1 | Verified identity, R01 | apps/api/app/core and apps/web/app | Sandbox and Supabase have separate verifiers. Reject invalid signatures, audience, issuer, subject, role and expired tokens. |
| 2 | Tenant boundary, R01 | infra, apps/api/alembic and apps/api/app/db | Atomic workspace and owner creation. Reuse a pooled connection across two tenants. Prove that missing or foreign context denies access at the database. |
| 3 | Workspace administration, T01 and audit subset of R14 | apps/api/app/modules/workspaces, packages/contracts, apps/web | Create, switch and rename workspaces. Owners issue invitations, members redeem them, and removals revoke access. Preserve the founding owner. |
| 4 | Repeatable development | compose.yaml, Makefile, tests and CI | Migrate an empty PostgreSQL database, start services, run the API and browser suites and verify generated contracts. |

## Decisions for this milestone

- The role table in SECURITY.md restricts membership administration to owners. The manager persona in the PRD mentions managing staff. The API uses the narrower owner permission.
- Invitations grant staff roles. The founding owner is permanent in this milestone. Owner transfer and additional owners need a reviewed workflow.
- Local identity uses two simulated, password-protected accounts. The Supabase path uses verified email/password identities and asymmetric project JWKS. Hosted sign-up requires email confirmation enabled at the provider.
- Hosted signing keys are cached in memory for up to five minutes. Failed or unusable key discovery pauses refresh attempts for ten seconds. Verification can continue with a matching cached key within its cache lifetime. Requests that need a refresh return `503 identity_unavailable` during the cooldown.
- Local invitation delivery is a one-time code shared manually. There is no outbound email adapter with delivery privileges.
- Local database identities are provisioned separately from application migrations. A dedicated non-login role owns narrow bootstrap functions. The API role cannot run migrations.
- The design specification gives conflicting primary action guidance. Use Ember with dark text for readable primary actions, and the full six-digit Carbon token.
- Phase 0 enables pgvector but creates no vector tables. M1 owns the embedding-model decision. AI, payments and messaging are outside M0.
- Local object storage uses the S3-compatible Silo image because the MinIO Community image was withdrawn from Docker Hub. The Compose service keeps its private network and MinIO-compatible environment variables. This choice applies to development storage.

## Local verification

- `python scripts/local.py bootstrap` validates the pinned lockfiles. `python scripts/local.py dev` starts the sandbox and waits for service readiness.
- A separate temporary PostgreSQL database reached Alembic head `0001_foundation` from an empty data directory.
- The integration suite exercises concurrent workspace creation and invitation redemption, membership revocation, transaction-local tenant context on a reused database connection, and composite foreign keys. The 80% workspace service coverage gate measures both test threads and SQLAlchemy greenlets.
- The generated client orders positional path arguments by their appearance in the URL. The browser invitation test exercises membership removal and subsequent access denial.
- Hosted Supabase remains unverified against a live project. Authentication and tenant policy require human review. The next milestone starts with the tenant-scoped catalog (R09/T09).
