# Testing & Verification

## Purpose

Testing produces trustworthy evidence that required behaviour works. A passing test proves only
what that test actually executed. Passing isolated logic, mocked transport, or a component in
isolation does not prove that a feature works end to end.

Optimise for evidence quality, not test count or coverage percentage.

## Core standards

### 1. User-side correctness
The verification target is observable behaviour from the user's or external caller's perspective:
a user action or API call through the real application path to the expected visible result,
database state, response, or error.

- User-flow tests start with the real entry point and follow the real auth, route, service, data
  and storage path.
- Isolated tests never substitute for feature verification when the real path is testable.
- If a feature has a UI entry point, its primary verification must exercise that UI path.

### 2. Complete verification
Cover the behaviour that matters for the change:

- relevant business logic and edge cases
- integration across components, routes, services and database
- data operations and migration behaviour
- error handling and recovery
- authentication, authorization and security boundaries
- user workflows and visible outcomes

Trace the user/system path and list failure modes before choosing tests. Do not omit important
verification because individual pieces look correct.

### 3. Purpose-driven testing
Every test states the observable behaviour or critical contract it protects. Test only when the
result gives meaningful evidence about correctness, reliability, performance, security, or
usability.

Avoid duplicates, artificial coverage targets, and unnecessary test layers. Remove tests once
they stop providing ongoing value.

### 4. Behavioural accuracy
Verify actual execution outcomes against expected behaviour. Use real dependencies when their
behaviour is part of what is being verified: real app server, real Better Auth session, real
database, real storage.

Mock only an external boundary that is not the subject of the test (for example a third-party
transport or provider endpoint). Mocked evidence is partial evidence and must be labelled as such.
A successful intermediate step is not proof of the final outcome.

### 5. Risk-based depth
Verification depth follows complexity, impact, dependencies, and failure risk. Do not use a fixed
test quantity or identical process for every change.

| Risk level | Examples | Minimum evidence |
| --- | --- | --- |
| High | auth, payments, migrations, security boundaries, data loss, AI write actions, cache invalidation, cross-user access | Real user-flow or real-route integration covering success, failure, permissions and boundary cases; inspect resulting data/state |
| Medium | new endpoint, admin page, workflow, search/filtering, background job | Real integration/user-flow for the main path plus relevant error and edge cases |
| Low | copy change, styling-only adjustment, static config, small isolated helper with no integration impact | Static checks plus targeted check when behavior is not obvious |

Simple, low-risk changes stay lightweight. Critical functionality gets strong evidence.

### 6. Evidence integrity
Every verification report distinguishes:

- **Verified:** executed test or check directly proves the claim.
- **Partially verified:** covered some layers; state exactly what was not covered (for example
  mocked external service, no UI interaction, not run under production build).
- **Not verified:** not executed, or prerequisites missing.

Report failures, skipped tests, missing prerequisites, and execution limitations accurately.
Never claim complete verification from partial evidence.

**No silent skips.** Any test included in a command must fail loudly when a required prerequisite
is missing; do not use skip mechanisms to turn missing prerequisites into passing runs. A test
intentionally excluded from a command is not run and must be reported as not verified. Missing
prerequisites and skipped tests cannot produce a green result.

### 7. Maintainability and lifecycle
Temporary tests are removed after the task. Long-term tests remain only when they protect
meaningful behaviour or critical contracts with ongoing value.

Tests must be deterministic, self-contained, create unique data, clean up rows/objects they
create, and avoid relying on an externally started server or stale external workspace data.
Test infrastructure stays small and shared.

## Verification layers

Keep verification responsibilities separate. Do not force every check into one category and do
not misrepresent a lower layer as proof of a higher one.

| Layer | Location / command | Entry point and real dependencies | Proves | Does not prove |
| --- | --- | --- | --- | --- |
| User-flow | `tests/flows/` · `bun run test:flow` | Real local Next server, real Better Auth sessions, real DB; rendered UI interactions where a UI entry point exists, or real route calls for API-only flows | User action reaches expected visible result, response, DB state, or error through the real app path | Long-term production operations or post-deploy behavior |
| Integration | `tests/integration/` · `bun run test:integration` | Real local Next server or real services, real DB/storage; external transport may be mocked only when explicitly documented | Critical non-UI paths: cron authentication, job transitions, encrypted storage, media delivery, provider runtime wiring, deployment health/auth endpoints | UI interactions unless explicitly rendered |
| Component / contract | `tests/calendar/`, `tests/genui/`, `tests/map/`, `tests/phase0/`, `tests/refactor/` · `bun run test:components` | Rendered components in happy-dom/server markup, pure protocol/contract checks, map cache/DB integration cases | Critical user-visible rendering, AI protocol/security contracts, pure calculations and map domain behavior | Full feature correctness across the real app path |
| Browser E2E | `tests/e2e/` · `bun run test:e2e` | Real local Next server, real Better Auth session, real DB fixture rows, Playwright Chromium | Visual layout, overlap, overflow, scrolling, resize geometry and viewport containment in a real browser | Production network/cross-browser matrix or long-term operations |
| Static checks | `bun run lint`, `bunx tsc --noEmit`, production build validation | Real repository toolchain | Syntax, types, buildability, dependency and deployment compatibility | Runtime behavior |

**Flow suite note:** `tests/flows/` contains both rendered UI flows and API-entry flows. API-entry
flows are valid user-facing route verification; they are not browser UI E2E coverage. When a
feature changes UI behavior, require a rendered UI flow, not only API calls.

## Commands and prerequisites

### `bun run test:flow` (alias: `bun run test`)
- Runs every `.flow.test.ts(x)` under `tests/flows/` through
  `tests/support/run-local-flows.ts`.
- Starts one deterministic LPEPH BIS fixture and one real local Next dev server.
- Injects `LOCAL_APP_URL`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `LPEPH_BIS_BASE_URL`.
- Each test file runs in its own Bun process.
- Requires local database/runtime env from `.env` / `.env.local`.
- Test files must not start their own server or depend on a fixed port or manually started server.

### `bun run test:integration`
- Runs all critical integration files via the same shared runner:
  - `tests/integration/ai/custom-provider-runtime.integration.test.ts`
  - `tests/integration/deployment/release-pipeline.integration.test.ts`
  - `tests/integration/jobs/job-registry.integration.test.ts`
  - `tests/integration/payments/payments-integrity.integration.test.ts`
  - `tests/integration/storage/r2-archive-retention.integration.test.ts`
  - `tests/integration/storage/r2-archive.integration.test.ts`
  - `tests/integration/storage/r2-media.integration.test.ts`
- Requires local DB and credentials:
  - `CRON_SECRET` for job-registry tests
  - R2 credentials and `PROVIDER_KEY_ENCRYPTION_SECRET` for storage/media tests
- Missing credentials throw a clear error; tests do not skip silently.
- Never runs in GitHub CI.

### `bun run test:components`
- Runs `bun test --timeout 30000 --max-concurrency=1` over `tests/calendar`, `tests/genui`,
  `tests/map`, `tests/phase0`, `tests/refactor`.
- Some map tests touch the local database; they require local DB env.
- These are retained component/contract/domain tests, not the primary feature pass gate.

### `bun run test:e2e`
- Runs Playwright browser checks under `tests/e2e/` against a real local Next dev server started
  by `playwright.config.ts` on `E2E_PORT` (default 3187).
- Requires local database/runtime env, the three demo accounts (`bun run db:demo-accounts`), and
  Chromium (`bunx playwright install chromium`).
- Tests seed unique chat fixtures, sign in through Better Auth, and clean up their sessions and
  settings. Missing prerequisites fail loudly; tests never skip.
- Proves browser layout/responsive behaviour; does not replace the flow, integration or component
  suites and is not run in GitHub CI.

### Static and CI checks
`bun run lint`, `bunx tsc --noEmit`, and
`env -u DATABASE_URL -u DIRECT_URL bun scripts/build-production.ts` must pass locally.

GitHub CI runs lightweight checks only:

- frozen Bun install
- typecheck
- lint
- standalone production build validation without database credentials
- dependency security audit gate
- deployment compatibility validation

CI uses no production database, R2, auth credentials, or workflow tests. Local verification is
the primary pass gate before pushing; targeted local checks run before every push.

## Verification reporting

When reporting results, use:

- **Verified:** exact commands/tests run and their outcome.
- **Partially verified:** what was checked and what remains unchecked.
- **Not verified:** missing prerequisites, untested layers, or post-deploy checks.

Include failures and skipped tests explicitly. Do not claim a full suite or production
verification from targeted checks.

## Post-push and release rules

- Do not verify tracked files after changes.
- Do not check push results, CI runs, or deployment status after pushing unless the owner asks
  for final verification.
- A human handles post-deploy verification and reports issues back to the AI.

Historical manual browser checklists are not current policy and live in git history; browser
automation, Playwright, and screenshots remain prohibited.
