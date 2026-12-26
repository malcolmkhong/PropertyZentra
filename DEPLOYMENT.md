# Deployment

## Environment

Environment ownership:

- `.env` — canonical local configuration for development and real integration tests. Copy from `.env.example`; never commit real values.
- `.env.local` — machine-local overrides and personal tokens only (`VERCEL_TOKEN`, `VERCEL_OIDC_TOKEN` legacy Vercel tokens, machine-specific test paths). Do not duplicate normal app keys here.
- Fly Production — encrypted runtime values set with `fly secrets import -a propertyzentra`. Keep `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` as `https://propertyzentra.fly.dev` (or the verified custom domain) without a trailing slash. Public `NEXT_PUBLIC_*` values are also passed as Fly build arguments by the release workflow.
- GitHub Actions / Cloudflare — deployment-only secrets (`FLY_API_TOKEN` for Fly deploys, `DIRECT_URL` for controlled migrations, Cloudflare Worker deploy credentials, Worker runtime `CRON_SECRET`).
- Vercel — legacy host; it does not receive production traffic or releases. `vercel.json` keeps main deployments disabled.

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | local, Fly Production | Neon pooled Postgres URL (`postgresql://...?sslmode=require`). |
| `DIRECT_URL` | yes | local, GitHub Actions | Neon direct Postgres URL for Prisma schema operations and controlled release migrations; not used by runtime queries. |
| `DATABASE_POOL_MAX`, `DATABASE_CONNECT_TIMEOUT_MS`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_STATEMENT_TIMEOUT_MS` | no | local, Fly Production | Optional pool overrides; defaults are 10 connections, 5s connect timeout, 30s idle timeout and 15s statement timeout. Keep `DATABASE_POOL_MAX × replicas` below the Neon pooled limit. |
| `NEXT_PUBLIC_APP_URL` | yes | local, Fly Production | Canonical public origin used by sitemap, robots, metadata and browser auth client; no trailing slash. |
| `BETTER_AUTH_URL` | yes | local, Fly Production | Canonical origin for Better Auth callbacks; no trailing slash. |
| `BETTER_AUTH_SECRET` | yes | local, Fly Production | Better Auth signing/encryption secret (`openssl rand -base64 32`). |
| `BETTER_AUTH_API_KEY` | yes for Dash and Sentinel | local, Fly Production | Better Auth Infra API key; required for `/api/auth/dash/*` validation and Sentinel security checks. |
| `BETTER_AUTH_API_URL` | no | local, Fly if custom | Infra API override; default `https://dash.better-auth.com`. |
| `BETTER_AUTH_KV_URL` | no | local, Fly if custom | Dash/Sentinel KV lookup override; default `https://kv.better-auth.com`. |
| `BETTER_AUTH_IDENTIFY_URL` | yes for Sentinel browser identify | local, Fly Production | Project-scoped identify ingestion URL from Better Auth dashboard (e.g. `https://kv.better-auth.com/api/v1/projects/<id>`). Layout renders it as the `better-auth-identify-url` meta tag; `sentinelClient` sends browser fingerprint/PoW headers to it. |
| `GOOGLE_CLIENT_ID` | yes | local, Fly Production | Google sign-in OAuth client ID. Google is the primary sign-in path; email/password is optional and uses Better Auth. |
| `GOOGLE_CLIENT_SECRET` | yes | local, Fly Production | Google sign-in OAuth client secret. |
| `MAP_PROVIDER_API_KEY` | no | local only | Server fallback for TomTom key. Admin setting `mapProviderApiKey` is canonical; the browser never receives either value. |
| `NEXT_PUBLIC_MAP_PROVIDER` | no | local only (inactive) | Legacy map-provider env key; admin setting `mapProvider` is canonical. |
| `CLOUDFLARE_ACCOUNT_ID` | no | local, Fly Production | Cloudflare Workers AI model discovery. |
| `CLOUDFLARE_API_TOKEN` | no | local, Fly Production, GitHub Actions | Cloudflare Workers AI model discovery and Worker deploy CI. |
| `CLOUDFLARE_AI_GATEWAY_BASE_URL` | yes in production | local, Fly Production | Cloudflare AI Gateway origin, e.g. `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>`. Read only by `src/lib/ai/gateway/cloudflare.ts`; trailing `/openai` or `/anthropic` is normalized. |
| `CLOUDFLARE_AI_GATEWAY_TOKEN` | yes in production | local, Fly Production | Server-only Cloudflare Gateway token sent as `cf-aig-authorization: Bearer <token>`. The adapter treats it as required unless `CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED=true` is set for a deliberately unauthenticated gateway. |
| `CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED` | no | local only when needed | Set `true` only for an unauthenticated Cloudflare Gateway; default `false` fail-closes a missing token. |
| `CLOUDFLARE_GATEWAY_ID` | no | deprecated | Not read; the gateway id is part of `CLOUDFLARE_AI_GATEWAY_BASE_URL`. Kept for reference. |
| `AI_GATEWAY_ID` | no | local, Fly if non-default | Active gateway adapter id from `src/lib/ai/gateway/registry.ts`; default `cloudflare`. Unknown ids fail closed. |
| `AI_RUNTIME_MODE` | no | local only | Non-production override only. Production always uses the active gateway and ignores this value. Set `dev-direct` locally to call provider URLs directly, or `gateway` to exercise the gateway locally. |
| `DEFAULT_FAST_MODEL`, `DEFAULT_STRONG_MODEL` | no | inactive | Legacy model env defaults; runtime uses DB settings/assistant profiles. |
| `CRON_SECRET` | no | local, Fly Production, Cloudflare Worker | Bearer token for `/api/jobs/tick`. Same value must be a Cloudflare Worker secret when cron is enabled. |
| `SCHEDULER_TICK_ENABLED` | no | Cloudflare Worker | Every-minute automation scheduler trigger switch (`* * * * *` → `/api/jobs/tick?run=scheduler`). Keep `false`: Fly production runs the in-process scheduler, so the Worker minute call would duplicate it. Daily retention triggers still call Fly. |
| `R2_*` | yes for archive/media | local, Fly Production | Cloudflare R2 credentials (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`) for encrypted chat archives and runtime media uploads (admin hero, agent listing photos, AI `media_upload`). Production has all R2 keys; Preview needs a separate bucket/prefix before uploads are enabled there. |
| `PROVIDER_KEY_ENCRYPTION_SECRET` | yes for archive and provider keys | local, Fly Production | AES-256-GCM master key for encrypted chat archives and AI provider credentials (`AiProviderCredential`, with legacy compatibility columns kept during the migration window). Server-only; minimum 16 characters. |
| `TURNSTILE_*` | no | local reference; Fly only after wiring | Reserved for future visitor AI verification. Do not remove the credential from secure storage; inactive until verification code ships. |
| `MAP_TEST_BASE_URL`, `MAP_TEST_DATABASE_URL` | no | `.env.local` only | Local external map/chat test overrides; never sync to Fly. |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | no until analytics enabled | local, Fly Production | Public PostHog project token. Empty disables all browser and server PostHog capture; never place a personal API key (`phx_`) here. |
| `NEXT_PUBLIC_POSTHOG_HOST` | no | local, Fly Production | PostHog ingestion origin (`https://us.i.posthog.com` or `https://eu.i.posthog.com`). Must match the project region. |
| `VERCEL_TOKEN`, `VERCEL_OIDC_TOKEN` | no | `.env.local` only | Legacy Vercel CLI/REST tokens; not needed for production releases and never commit or sync them to Fly. |

### PostHog project settings

PostHog is consent-gated and off when `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` is empty. Before setting the token:

1. Create one project in the chosen region (US or EU). Keep the matching `NEXT_PUBLIC_POSTHOG_HOST`.
2. Set project retention to match `docs/legal/privacy-policy.*`: analytics events up to 30 days, session replay up to 30 days, AI content diagnostics up to 7 days when enabled. If per-event retention is unavailable in the selected plan, set the project retention to the strictest period (7 days) before enabling `AI_CONTENT_DIAGNOSTICS`. If the policy changes, change both.
3. Leave project-side autocapture and session replay defaults off; client code explicitly disables autocapture, exception autocapture, heatmaps and remote config. Replay starts only with `SESSION_REPLAY` consent on public routes with all text/inputs masked.
4. Keep GeoIP/IP capture for coarse country/city only; server AI events disable GeoIP. Do not add personal properties to PostHog person profiles.
5. Preview and Production may use separate PostHog projects. Keep `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` empty in Preview until consent flows are tested.
6. Verify in PostHog that no capture request is sent before a visitor accepts analytics or a signed-in user enables `WEB_ANALYTICS`.

## Production release architecture

Production runs on one always-on Fly.io Machine (`propertyzentra`, region `sin`) built from `Dockerfile.vercel`. Neon, Cloudflare R2, Cloudflare AI Gateway and PostHog remain external services. The Vercel Container host is retired because the account is blocked by Hobby fair-use limits. Fly config lives in `fly.toml`: 1 GB shared CPU, port 80, `auto_stop_machines = "off"`, `/api/health` check, rolling replacement.

1. **Pre-merge gate** — `.github/workflows/verify.yml` (required job `Mandatory checks`) and `.github/workflows/auto-promote.yml` run:
   - `bun install --frozen-lockfile` with Bun `1.4.4`;
   - TypeScript check;
   - ESLint;
   - build-only standalone production validation via `scripts/build-production.ts` with `DATABASE_URL` and `DIRECT_URL` removed from the build environment;
   - dependency security gate via `scripts/security-audit.ts`;
   - deployment compatibility validation via `scripts/deployment-compat.ts`.
2. **Branch promotion** — pushes to `fix/**`, `feat/**`, or `auto/**` create or reopen a PR to `main`, run the same gates, then merge with `--match-head-commit` so the merged commit is the exact tested SHA. There is no Vercel Preview gate. Other branch names stay manual.
3. **Main release trigger** — `.github/workflows/release-production.yml` runs after a successful `Verify` workflow on a push to `main`, or via `workflow_dispatch` dispatched by auto-promote after its PR merge (pushes made by `GITHUB_TOKEN` do not trigger `push` workflows). It re-checks that the release commit is still current `main` HEAD, verifies the merged tree matches the tested branch SHA, and confirms the required successful check run (`Mandatory checks` for direct main pushes, `Verify, merge` for auto-promote dispatch). A superseded commit is skipped.
4. **Controlled migration** — `scripts/migrate-production.ts deploy` runs `prisma migrate deploy` once with `DIRECT_URL` before the new release. It holds a PostgreSQL session advisory lock (`pg_try_advisory_lock`) so two releases cannot migrate concurrently. A failed migration stops the release before deployment.
5. **Migration verification** — `scripts/migrate-production.ts verify` runs `prisma migrate status` and checks `_prisma_migrations` for unfinished or rolled-back rows. It writes migration metadata including the latest applied migration version.
6. **Fly deploy** — `flyctl deploy --remote-only --ha=false --config fly.toml` builds `Dockerfile.vercel` on Fly's remote builder, passes `GIT_COMMIT_SHA` and public `NEXT_PUBLIC_*` build arguments, replaces the Machine with the rolling strategy, and waits for `/api/health`. `--ha=false` keeps one Machine because the in-process scheduler runs there. `GIT_COMMIT_SHA` is embedded in the runner image so `/api/health` reports the deployed commit.
7. **Post-deploy verification** — `scripts/verify-production.ts` checks `/api/health` (HTTP + database connectivity + commit SHA), `/api/auth/ok`, `/api/auth/get-session`, public API smoke endpoints (`/api/properties`, `/api/blog`, `/api/news`, `/api/market-data`), and static `/_next/static/...` assets referenced by `/`. It writes `release-metadata/postdeploy.json`. Fly runtime logs are inspected separately with `flyctl logs -a propertyzentra`.
8. **Metadata and failure handling** — the workflow uploads `release-metadata/` as an artifact named `release-metadata-<sha>`. Critical post-deploy failure sets the commit status `production-release` to `failure` and fails the workflow. If the optional `ALERT_WEBHOOK_URL` secret is set, the failure step POSTs a JSON alert to it. On success the commit status is `production-release` = `success`.

Recorded release metadata fields: Git commit SHA, migration version and applied count, build and deployment timestamp, and post-deploy verification result.

### Docker build separation

`Dockerfile.vercel` runs only `bun scripts/build-production.ts`:

- it builds Next.js standalone output and copies `.next/static` and `public`;
- it accepts optional public build arguments (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_POSTHOG_HOST`, `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`) and `GIT_COMMIT_SHA`;
- it deletes `DATABASE_URL` and `DIRECT_URL` from the build child environment;
- it never invokes Prisma migrations;
- `.dockerignore` excludes `.env` and `.env.*`;
- the server starts `node server.js` on port `80`.

`scripts/deployment-compat.ts` fails CI if any of these invariants regress, including if a Dockerfile step invokes migrations or embeds database credentials, or if `fly.toml` loses the Dockerfile, port, always-on or health-check settings.

### Fly production notes

- Fly builds the image remotely from the release checkout. The local or CI standalone build validates repository buildability without database credentials.
- Keep one production Machine. The in-process scheduler assumes one long-running server; `auto_stop_machines = "off"` keeps it alive. Do not scale production to multiple Machines while the in-process scheduler runs.
- A Fly trial account without a payment method stops Machines after 5 minutes. Add a card in Fly billing before relying on production; otherwise the app restarts and the scheduler loses continuity.
- `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL` must use the same production origin (`https://propertyzentra.fly.dev` or the verified custom domain) with no trailing slash. Update the Google OAuth authorised origin and redirect URI when the domain changes.
- Fly secrets are encrypted at rest. Set them with `flyctl secrets import -a propertyzentra`; never commit `.env` values or print them.
- `scripts/release-vercel.ts` and Vercel release secrets are legacy only and are not used by the Fly release workflow. `vercel.json` keeps `git.deploymentEnabled.main=false` so a re-enabled Vercel integration does not deploy production.

### GitHub configuration and secrets

Repository secrets required by the production release job:

| Secret | Purpose |
| --- | --- |
| `FLY_API_TOKEN` | App-scoped Fly.io deploy token created with `flyctl tokens create deploy -a propertyzentra`. |
| `DIRECT_URL` | Direct Postgres URL used only by the controlled migration and migration verification steps. |

Repository variables required by the release workflow:

| Variable | Value / purpose |
| --- | --- |
| `PRODUCTION_URL` | `https://propertyzentra.fly.dev` or the verified custom domain. |
| `NEXT_PUBLIC_APP_URL` | Same production origin passed as a build argument. |
| `NEXT_PUBLIC_POSTHOG_HOST` | PostHog ingestion origin passed as a build argument. |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | Public PostHog project token passed as a build argument. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public Turnstile site key passed as a build argument. |

Optional: secret `ALERT_WEBHOOK_URL` for failure notifications. `GITHUB_TOKEN` permissions are limited per workflow: `statuses: write` for the release status, `checks: read` for check confirmation, `contents: write`, `pull-requests: write`, and `actions: write` (workflow dispatch) for auto-promote. The repository must allow GitHub Actions to create and approve pull requests. Legacy Vercel secrets may remain in GitHub but are not used.

## Database migrations

Prisma migrations are version-controlled under `prisma/migrations`.

Development:

```bash
bunx prisma migrate dev
bunx prisma generate
```

Production:

- Migrations run only in the release workflow's controlled migration step, after the staged container image exists and before promotion.
- `scripts/migrate-production.ts deploy` acquires a PostgreSQL advisory lock, runs `bunx prisma migrate deploy` with `DIRECT_URL`, verifies status, and releases the lock. `scripts/migrate-production.ts verify` repeats the read-only status and `_prisma_migrations` integrity check.
- GitHub Actions concurrency `group: production-release` with `cancel-in-progress: false` queues releases so only one release job runs at a time; the database advisory lock independently blocks concurrent migration sessions.
- A migration failure stops the workflow before `promote`; the staged deployment remains unpromoted. The pipeline does not automatically roll back database schema changes. Application rollback, if needed, is a manual promotion of the previous production deployment; roll forward with a new migration for schema fixes.
- Migrations must be backward-compatible with the currently running app version. Use expand-and-contract: add new nullable/defaulted columns or tables first, deploy app code, then remove old columns/tables in a later release. `scripts/deployment-compat.ts` rejects destructive SQL (`DROP`, `TRUNCATE`, `RENAME`, breaking `ALTER COLUMN`) unless the migration explicitly carries `-- pz:contract-phase` after owner review.
- Prisma's `_prisma_migrations` history prevents duplicate conflicting migrations. Never run `prisma migrate reset` against production.
- Local AI upgrade migration checks: `bun run db:ai-upgrade:preflight`, `bun run db:ai-upgrade:verify`, and `bun run db:ai-upgrade:rehearse`. Rehearsal runs in an isolated schema and rolls back; it never replaces a real database copy or pre-upgrade snapshot before production migration. Manual rollback SQL lives in `scripts/ai-gateway-upgrade-rollback.sql`.
- Runtime code uses `DATABASE_URL` through the engine-less Prisma Postgres driver adapter. `DIRECT_URL` is never used by application queries and is not present during Docker image construction.

The baseline migration `20261214000000_baseline` was marked applied against the existing Neon schema. `prisma migrate status` reports the database as up to date.

## Skew protection and deployment compatibility

- Next.js `deploymentId` configuration is in `next.config.ts` and reads `NEXT_DEPLOYMENT_ID`. `scripts/build-production.ts` sets a stable commit-derived ID (`pz-<12-char-sha>`) for Docker/Fly builds when `GIT_COMMIT_SHA` is supplied.
- Fly rolling replacement replaces the single Machine with the new release. The release workflow still compares `/api/health` `commitSha` with the exact release SHA.
- Strongest practical checks implemented instead:
  - exact SHA merge gate and release gate;
  - build argument `GIT_COMMIT_SHA` embedded in the runner image;
  - `/api/health` version check after deployment;
  - static asset verification immediately after deployment;
  - expand-and-contract migration policy and compatibility gate.
- No automatic database rollback is performed on post-deploy failure. The failed release remains marked `production-release=failure` and alerts the owner; roll forward with a fix or redeploy the previous commit. Database rollback is manual.

## CI/CD checks

GitHub is the source of truth.

- Pull requests and pushes to `main` run `.github/workflows/verify.yml` (`Mandatory checks`): frozen install, typecheck, lint, production build validation, dependency security check, deployment compatibility validation.
- GitHub CI uses no production database, R2, or authentication credentials in verify/auto-promote. The release job receives `DIRECT_URL` only for its explicit migration steps; Docker image construction never receives database credentials.
- CI builds must not require `DATABASE_URL`: `src/lib/core/db.ts` initializes lazily and uses a non-connecting placeholder only during `next build`.
- Dependency audit baseline: `scripts/security-audit-baseline.json` records accepted high/critical production advisories; the current gate reports 43 (5 critical, 38 high). `scripts/security-audit.ts` fails on any new high/critical advisory and prints accepted counts. Update the baseline only with an owner decision. Existing advisories remain tracked as dependency remediation work.
- Local verification runs real integration and E2E-like user workflows through actual UI entry points, API routes, services, database, auth, storage, and error states. E2E-like flows are the primary pass gate. A change is not complete until its real user workflow passes locally and any failure is fixed and rerun.
- Local commands:
  - `bun run verify:compat` — deployment compatibility validation.
  - `bun run verify:security` — dependency security gate.
  - `bun run build` — standalone production build without migrations.
  - `bun run db:migrate:controlled` / `bun run db:migrate:verify` — controlled migration and verification (requires `DIRECT_URL`).
  - `bun run test:flow` — one real app server, real user-flow tests.
  - `bun run test:integration` — all critical integration tests (AI runtime, deployment checks, cron jobs, encrypted R2 storage and media). Required credentials must be present; tests fail loudly when `CRON_SECRET` or R2 credentials are missing.
  - `bun run test:components` — retained component and critical contract tests.

## Cloudflare

Cloudflare Worker source lives at `workers/cron-tick` for the `/api/jobs/tick` caller with schedules `0 19 * * *` (03:00 Malaysia) and `30 19 * * *` (03:30 Malaysia). `JOB_TICK_URL` points to `https://propertyzentra.fly.dev/api/jobs/tick`; the every-minute trigger stays disabled (`SCHEDULER_TICK_ENABLED=false`) because the Fly app runs its in-process scheduler. It carries no business logic and requires the Worker runtime secret `CRON_SECRET`, which is set on Cloudflare and not overwritten by deploys. `.github/workflows/deploy-cron-worker.yml` deploys the Worker on `main` changes under `workers/cron-tick/**` or manual dispatch using GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; the token needs Account → Workers Scripts → Edit. R2 and AI Gateway are configuration/services, not app deployment targets. Redeploy the Worker after changing `JOB_TICK_URL` or `CRON_SECRET`.

## Better Auth

Authentication is Better Auth with database sessions and Prisma adapter. `src/app/api/auth/[...all]/route.ts` serves every Better Auth endpoint, including email sign-up and sign-in, Google callbacks, session reads and Dash.

Required behavior:

- Google must be configured in production. Missing keys are a configuration error, not the intended public mode.
- Local dev may use seeded email/password demo accounts while Google OAuth is unavailable.
- Existing user passwords remain valid through bcrypt-compatible Better Auth hash/verify.
- Credential accounts live in the `Account` table; public sign-up, admin user creation and seed users write that row.
- `bun run db:demo-accounts` non-destructively upserts the three visible `/login` demo users and their credential `Account` rows when the database is missing them or has stale credentials.
- Suspended accounts cannot create a Better Auth session.

## Google sign-in

Google is the primary sign-in path in the product. Email/password is optional and uses Better Auth for sign-in and sign-up. The UI keeps Google as the main action where credentials exist.

1. Open Google Cloud console → select or create a project.
2. APIs & Services → OAuth consent screen → user type *External*, app name *PropertyZentra*, authorised domain = production domain. Scopes: `openid`, `email`, `profile`.
3. APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.
4. Authorised JavaScript origins: local origin and production origin (`https://propertyzentra.fly.dev` or the verified custom domain).
5. Authorised redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://propertyzentra.fly.dev/api/auth/callback/google`
6. Put credentials in local `.env` and Fly Production secrets as needed.
7. Verify with `GET /api/auth/get-session` and a real Google sign-in. `/api/auth/providers` is not a Better Auth endpoint.

## Build & run

```bash
bun install
bun run db:neon:check
bun run build
bun run start
```

The build output is a standalone server (`next.config.ts`: `output: "standalone"` when `BUILD_STANDALONE=1`). `scripts/build-production.ts` copies `public/` and `.next/static` into `.next/standalone`. `Dockerfile.vercel` uses this path to serve every route from one server image on port 80.

Production uses Neon. Do not set `DATABASE_URL` to a SQLite file path.

## Object storage (Cloudflare R2)

- `src/lib/storage/r2.ts` is the single server-only R2 boundary. It reads `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and never exposes credentials to the browser.
- Runtime media uploads use R2 prefix `media/`; the public `GET /api/media/[fileName]` route serves them with immutable cache headers. `public/uploads` is reserved for static repository seed assets.
- Chat archives use private encrypted objects, AES-256-GCM before upload, SHA-256 checksums in `ChatArchive`, and admin-only restore at `/admin/data/archive`; restore verifies checksum and writes an audit log entry.
- Preview deployments must use a separate R2 bucket or prefix before enabling archive/media writes; never point Preview at the production bucket.

## Operations

- **Scheduler**: Fly production starts the in-process 60-second loop via `instrumentation.ts` → `startScheduler()` because `VERCEL` is unset and `NODE_ENV=production`. Local dev and tests never start that timer. The Cloudflare Worker's every-minute trigger stays off (`SCHEDULER_TICK_ENABLED=false`) so it does not duplicate the in-process loop. The Worker's two daily triggers call `https://propertyzentra.fly.dev/api/jobs/tick` for retention jobs. Scheduled workflows, scheduled blog publishing, new-match notifications and appointment lifecycle ticks now run on the Fly host; verify the tick after deployment. Keep one Fly Machine while this scheduler is active.
- **Retention jobs**: `POST /api/jobs/tick` requires `Authorization: {{SECRET_xhb4sjbo}}`. It enqueues approved daily recurring rows and runs due `AiJobLedger` jobs. `?run=scheduler` runs one automation tick instead. `CHAT_ARCHIVE_RETENTION` runs at 03:00 Malaysia (`0 19 * * *`) and archives/verifies member/agent chat sessions older than 90 days in R2 before deleting source rows. `DATA_GOVERNANCE_RETENTION` runs at 03:30 Malaysia (`30 19 * * *`) and deletes old deleted/expired memory, audit, usage and consent rows using cutoffs from Settings → Data retention.
- **Cron decisions**: new scheduled work follows `docs/CRON-JOB-DECISIONS.md`. Owner approval is required before adding a cron job.
- **AI providers and gateway**: production completions follow `src/lib/ai/egress.ts` and the active gateway adapter (`AI_GATEWAY_ID`, default `cloudflare`) and fail closed when the gateway is unconfigured; native `cloudflare-workers-ai` uses explicit native-direct egress, and `AI_RUNTIME_MODE=dev-direct` is ignored in production. Providers are static presets plus dynamic `AiCustomProvider` records (`custom_<providerKey>`) managed at `/admin/ai/providers`. Per-provider config lives in `AiProviderConfig`, selected provider in `AiProviderSelection` and credentials in `AiProviderCredential`; gateway-specific paths live in `AiGatewayRoute` (`/api/admin/ai/gateway-routes`). Legacy Setting `aiProviderConfig`/`aiProvider` and `AiCustomProvider.gatewayProviderPath` stay readable/empty for the compatibility window and are not runtime sources. Provider credentials are AES-256-GCM encrypted with `PROVIDER_KEY_ENCRYPTION_SECRET`, never returned raw, and unreadable credentials fail closed. Admin-configured provider, discovery and pricing URLs require public HTTPS with DNS validation; outbound calls use bounded validated redirects. `POST /api/admin/ai/models {providerId}` refreshes a provider's live model list through the discovery egress policy; `/api/admin/ai/test` runs a real completion probe; `GET /api/admin/ai/diagnostics` reports safe configuration issues.
- **Model catalogue**: `AiModelCatalogue` is the canonical runtime model catalog keyed by provider id + model id, managed at `/admin/ai/models` and used by Settings model lists, assistant choices, Auto tiers, credit pricing and direct-execution availability. Cloudflare Workers AI discovery and provider `syncAiModels` upsert catalog rows while preserving admin controls.
- **AI schema migration verification**: `bun run db:ai-upgrade:preflight` reports sanitized legacy/target counts, `bun run db:ai-upgrade:verify` checks Phase 2-4 migration coverage, and `bun run db:ai-upgrade:rehearse` replays the migrations and `scripts/ai-gateway-upgrade-rollback.sql` inside an isolated schema that always rolls back. The rollback SQL requires a pre-upgrade snapshot of affected Setting/AI tables and never runs during Docker image construction or the release workflow.

## Deployment

Production deploys through `.github/workflows/release-production.yml` to Fly.io using `Dockerfile.vercel` and `fly.toml`. Fly builds one image serving all Next.js routes, replaces the single always-on Machine with the rolling strategy, and checks `/api/health`. Keep `main` deployable. Environment variable changes require a new deployment or `flyctl secrets deploy`.

### Auto-promote flow

- Push a branch named `fix/**`, `feat/**`, or `auto/**`.
- `.github/workflows/auto-promote.yml` runs frozen install, typecheck, lint, production build validation, dependency security, and deployment compatibility checks.
- On success it creates or reopens a pull request to `main`; no Vercel Preview is required.
- It merges the pull request with `--match-head-commit` and deletes the branch.
- The merge to `main` triggers `Verify`; its success triggers `Release production`, which migrates, verifies migration state, deploys to Fly, and verifies production.
- Other branch names stay manual.

Manual post-deploy checks (the release workflow runs these automatically):

```bash
curl https://propertyzentra.fly.dev/api/health
curl https://propertyzentra.fly.dev/api/auth/ok
curl https://propertyzentra.fly.dev/api/auth/get-session
```

Expected: `/api/health` returns `ok:true`, `checks.database:"ok"`, the deployed commit SHA, and deployment ID; `/api/auth/ok` returns `{"ok":true}`; `/api/auth/get-session` returns `null` for a signed-out browser. Then test Google login in a browser.
