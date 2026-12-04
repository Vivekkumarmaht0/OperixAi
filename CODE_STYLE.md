# Code style and engineering standards

## General
Write readable, explicit code, small functions, meaningful names, typed boundaries and domain-specific errors. Prefer simple solutions to speculative abstractions. No hardcoded secrets, fake production data, commented-out dead code, hidden fallback that reports success, or unfinished TODO on critical paths. Comments explain why, not obvious syntax. New dependencies require rationale and pinned lockfile. Keep changes small and reviewable.

## Python / FastAPI
Python 3.12 baseline proposed; verify compatibility and pin. Ruff formatting/lint (line length 100), mypy strict for new modules, pytest. snake_case functions/variables, PascalCase classes, UPPER_CASE constants. Pydantic request/response models separate from SQLAlchemy models. Async routes/services for async I/O; Celery tasks use explicit worker session lifecycle; no blocking calls on async loop. Dependency injection for auth, tenant session, adapters and clock. Repository accepts authorized scoped session; service owns transactions, permissions and business invariants. No SQL string concatenation, global mutable tenant context or committing in repository. Raise typed exceptions mapped centrally to API error envelope. Use Decimal for external decimal conversion, integer minor units for money, timezone-aware UTC datetime.

```python
async def get_product(ctx: TenantContext, product_id: UUID, repo: ProductRepository) -> Product:
    ctx.require("catalog:read")
    product = await repo.get(ctx.workspace_id, product_id)
    if product is None:
        raise NotFoundError("product_not_found")
    return product
```
Example uses conceptual interfaces; implement them in foundation milestone. Never accept tenant context from LLM arguments or unverified user input.

## TypeScript / React
TypeScript strict, ESLint, Prettier, pnpm lockfile. PascalCase components, camelCase functions, kebab-case filenames. Prefer server components unless interactive state/browser API required. Generated OpenAPI client; never duplicate schema by hand. Runtime validation at boundaries, no `any` or unsafe casts without justification. Keep components focused; extract shared UI only when reused. Forms use accessible labels and server errors. Do not expose secrets via NEXT_PUBLIC variables. No direct database/AI calls in client. Display actual data, explicit loading/empty/error states, no optimistic payment status. Follow DESIGN_SYSTEM.md.

## API / database / integrations
Use conventions in ARCHITECTURE.md and DATABASE.md. Add migration with schema change; migration review includes RLS, constraints, indexes and rollback/forward plan. All write paths idempotent where retried; transactions and outbox for external side effects. Provider adapters expose typed errors (transient/permanent/ambiguous). No provider-specific logic scattered in domain. Timeouts and bounded retries required. Structured logs with request_id, safe workspace identifier, operation and duration; never raw message, JWT, phone, secret or full payload.

## Git and review
Branches feat/<scope>, fix/<scope>; conventional commits feat:, fix:, test:, docs:, chore:. PR describes requirement IDs, behavior, schema/API changes, security implications, test evidence, rollout and blockers. No committing .env, keys, customer files, generated build output. .env.example contains placeholders only. Never force push or delete production data as part of routine coding. CI required before merge: lint, type checks, unit/integration/e2e relevant to change, migration, security scans. Review by human for auth, tenant isolation, billing, payment, migrations and AI permissions.

## Local command contract (implement scripts during scaffold)
```sh
make bootstrap   # install locked dependencies
make dev         # start local services with mock providers
make lint        # ruff + eslint + formatting checks
make typecheck   # mypy + tsc --noEmit
make test        # unit + integration tests
make e2e         # browser smoke flows
make migrate     # apply local Alembic migrations
make check       # CI-equivalent local checks
```
These commands are required future repository scripts, not commands already available. Document exact setup and required env variables in README when scaffolding. Add ADR for significant architecture changes and update affected specs. Definition of done in AGENTS.md.
