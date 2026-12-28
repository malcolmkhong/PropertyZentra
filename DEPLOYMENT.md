# Deployment

## Environment

Environment ownership:

- `.env` — canonical local configuration for development and real integration tests. Copy from `.env.example`; never commit real values.
- `.env.local` — machine-local overrides and personal tokens only (`VERCEL_TOKEN`, `VERCEL_OIDC_TOKEN`, machine-specific test paths). Do not duplicate normal app keys here.
- Vercel Production — active production host on Vercel Pro (Container Runtime). Keep `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` as `https://propertyzentra.vercel.app` or the verified custom domain, without a trailing slash.
- Vercel Preview — runtime values for a working Preview, using an isolated database/bucket; do not assume Production parity.
- GitHub Actions / Cloudflare — deployment-only secrets (`VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_ORG_ID`, `DIRECT_URL` for controlled migrations; Cloudflare Worker deploy credentials; Worker runtime `CRON_SECRET`).
- Fly.io — `fly.toml` remains as a manual fallback host only. The release workflow does not deploy it; a Fly trial Machine stops after 5 minutes without a billing card.

| Variable | Required | Scope | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | local, Vercel Production/Preview | Neon pooled Postgres URL (`postgresql://...?sslmode=require`). |
| `DIRECT_URL` | yes | local, GitHub Actions | Neon direct Postgres URL for Prisma schema operations and controlled release migrations; not used by runtime queries. |
| `DATABASE_POOL_MAX`, `DATABASE_CONNECT_TIMEOUT_MS`, `DATABASE_IDLE_TIMEOUT_MS`, `DATABASE_STATEMENT_TIMEOUT_MS` | no | local, Vercel Production/Preview | Optional pool overrides; defaults are 10 connections, 5s connect timeout, 30s idle timeout and 15s statement timeout. Keep `DATABASE_POOL_MAX × replicas` below the Neon pooled limit. |
| `NEXT_PUBLIC_APP_URL` | yes | local, Vercel Production/Preview | Canonical public origin used by sitemap, robots, metadata and browser auth client; no trailing slash. |
| `BETTER_AUTH_URL` | yes | local, Vercel Production/Preview | Canonical origin for Better Auth callbacks; no trailing slash. |
| `BETTER_AUTH_SECRET` | yes | local, Vercel Production/Preview | Better Auth signing/encryption secret (`openssl rand -base64 32`). |
| `BETTER_AUTH_API_KEY` | yes for Dash and Sentinel | local, Vercel Production/Preview | Better Auth Infra API key; required for `/api/auth/dash/*` validation and Sentinel security checks. |
| `BETTER_AUTH_API_URL` | no | local, Vercel if custom | Infra API override; default `https://dash.better-auth.com`. |
| `BETTER_AUTH_KV_URL` | no | local, Vercel if custom | Dash/Sentinel KV lookup override; default `https://kv.better-auth.com`. |
| `BETTER_AUTH_IDENTIFY_URL` | yes for Sentinel browser identify | local, Vercel Production/Preview | Project-scoped identify ingestion URL from Better Auth dashboard (e.g. `https://kv.better-auth.com/api/v1/projects/<id>`). Layout renders it as the `better-auth-identify-url` meta tag; `sentinelClient` sends browser fingerprint/PoW headers to it. |
| `GOOGLE_CLIENT_ID` | yes | local, Vercel Production/Preview | Google sign-in OAuth client ID. Google is the primary sign-in path; email/password is optional and uses Better Auth. |
| `GOOGLE_CLIENT_SECRET` | yes | local, Vercel Production/Preview | Google sign-in OAuth client secret. |
| `MAP_PROVIDER_API_KEY` | no | local only | Server fallback for TomTom key. Admin setting `mapProviderApiKey` is canonical; the browser never receives either value. |
| `NEXT_PUBLIC_MAP_PROVIDER` | no | local only (inactive) | Legacy map-provider env key; admin setting `mapProvider` is canonical. |
| `CLOUDFLARE_ACCOUNT_ID` | no | local, Vercel Production | Cloudflare Workers AI model discovery. |
| `CLOUDFLARE_API_TOKEN` | no | local, Vercel Production, GitHub Actions | Cloudflare Workers AI model discovery and Worker deploy CI. |
| `CLOUDFLARE_AI_GATEWAY_BASE_URL` | yes in production | local, Vercel Production/Preview | Cloudflare AI Gateway origin, e.g. `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>`. Read only by `src/lib/ai/gateway/cloudflare.ts`; trailing `/openai` or `/anthropic` is normalized. |
| `CLOUDFLARE_AI_GATEWAY_TOKEN` | yes in production | local, Vercel Production/Preview | Server-only Cloudflare Gateway token sent as `cf-aig-authorization: Bearer <token>`. The adapter treats it as required unless `CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED=true` is set for a deliberately unauthenticated gateway. |
| `CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED` | no | local only when needed | Set `true` only for an unauthenticated Cloudflare Gateway; default `false` fail-closes a missing token. |
| `CLOUDFLARE_GATEWAY_ID` | no | deprecated | Not read; the gateway id is part of `CLOUDFLARE_AI_GATEWAY_BASE_URL`. Kept for reference. |
| `AI_GATEWAY_ID` | no | local, Vercel if non-default | Active gateway adapter id from `src/lib/ai/gateway/registry.ts`; default `cloudflare`. Unknown ids fail closed. |
| `AI_RUNTIME_MODE` | no | local only | Non-production override only. Production always uses the active gateway and ignores this value. Set `dev-direct` locally to call provider URLs directly, or `gateway` to exercise the gateway locally. |
| `DEFAULT_FAST_MODEL`, `DEFAULT_STRONG_MODEL` | no | inactive | Legacy model env defaults; runtime uses DB settings/assistant profiles. |
| `CRON_SECRET` | no | local, Vercel Production, Cloudflare Worker | Bearer token for `/api/jobs/tick`. Same value must be a Cloudflare Worker secret when cron is enabled. |
| `SCHEDULER_TICK_ENABLED` | no | Cloudflare Worker | Every-minute automation scheduler trigger switch (`* * * * *` → `/api/jobs/tick?run=scheduler`). Active (`true`) on Vercel Pro; the Worker also sets `JOB_TICK_URL=https://propertyzentra.vercel.app/api/jobs/tick`. Set `false` only when self-hosted production runs the in-process timer. |
| `R2_*` | yes for archive/media | local, Vercel Production/Preview | Cloudflare R2 credentials (`R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT`) for encrypted chat archives and runtime media uploads (admin hero, agent listing photos, AI `media_upload`). Production has all R2 keys; Preview needs a separate bucket/prefix before uploads are enabled there. |
| `PROVIDER_KEY_ENCRYPTION_SECRET` | yes for archive and provider keys | local, Vercel Production/Preview | AES-256-GCM master key for encrypted chat archives and AI provider credentials (`AiProviderCredential`, with legacy compatibility columns kept during the migration window). Server-only; minimum 16 characters. |
| `TURNSTILE_*` | no | local reference; Vercel only after wiring | Reserved for future visitor AI verification. Do not remove the credential from secure storage; inactive until verification code ships. |
| `MAP_TEST_BASE_URL`, `MAP_TEST_DATABASE_URL` | no | `.env.local` only | Local external map/chat test overrides; never sync to Vercel. |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | no until analytics enabled | local, Vercel Production/Preview | Public PostHog project token. Empty disables all browser and server PostHog capture; never place a personal API key (`phx_`) here. |
| `NEXT_PUBLIC_POSTHOG_HOST` | no | local, Vercel Production/Preview | PostHog ingestion origin (`https://us.i.posthog.com` or `https://eu.i.posthog.com`). Must match the project region. |
| `VERCEL_TOKEN`, `VERCEL_OIDC_TOKEN` | no | `.env.local` only | Personal Vercel CLI/REST tokens; never commit or sync to Vercel env. |

### PostHog project settings

PostHog is consent-gated and off when `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` is empty. Before setting the token:

1. Create one project in the chosen region (US or EU). Keep the matching `NEXT_PUBLIC_POSTHOG_HOST`.
2. Set project retention to match `docs/legal/privacy-policy.*`: analytics events up to 30 days, session replay up to 30 days, AI content diagnostics up to 7 days when enabled. If per-event retention is unavailable in the selected plan, set the project retention to the strictest period (7 days) before enabling `AI_CONTENT_DIAGNOSTICS`. If the policy changes, change both.
3. Leave project-side autocapture and session replay defaults off; client code explicitly disables autocapture, exception autocapture, heatmaps and remote config. Replay starts only with `SESSION_REPLAY` consent on public routes with all text/inputs masked.
4. Keep GeoIP/IP capture for coarse country/city only; server AI events disable GeoIP. Do not add personal properties to PostHog person profiles.
5. Preview and Production may use separate PostHog projects. Keep `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` empty in Preview until consent flows are tested.
6. Verify in PostHog that no capture request is sent before a visitor accepts analytics or a signed-in user enables `WEB_ANALYTICS`.

### Vercel Speed Insights

Vercel Speed Insights uses `@vercel/speed-insights` on the Vercel project and needs no extra environment variable. The root consent bridge mounts it only after `WEB_ANALYTICS` consent and passes a `beforeSend` gate that drops events without consent, on private routes (admin, account, agent, auth, API, payment) and strips query/hash. Do not add an unconditional `<SpeedInsights />` back to `src/app/layout.tsx`. Vercel serves the intake script at `/_vercel/speed-insights/script.js`.

## Production release architecture

Production is one Vercel Pro Container Runtime image built from `Dockerfile.vercel`. The release pipeline is split into separate, ordered stages so schema changes never happen during image construction or before a verified artifact exists. `fly.toml` remains a manual fallback only.

1. **Pre-merge gate** — `.github/workflows/verify.yml` (required job `Mandatory checks`) and `.github/workflows/auto-promote.yml` run:
   - `bun install --frozen-lockfile` with Bun `1.4.4`;
   - TypeScript check;
   - ESLint;
   - build-only standalone production validation via `scripts/build-production.ts` with `DATABASE_URL` and `DIRECT_URL` removed from the build environment;
   - dependency security gate via `scripts/security-audit.ts`;
   - deployment compatibility validation via `scripts/deployment-compat.ts`.
2. **Branch promotion** — pushes to `fix/**`, `feat/**`, or `auto/**` create or reopen a PR to `main`, then merge with `--match-head-commit` so the merged commit is the exact tested SHA. Other branch names stay manual.
3. **Main release trigger** — `.github/workflows/release-production.yml` runs after a successful `Verify` workflow on a push to `main`, or via `workflow_dispatch` dispatched by auto-promote after its PR merge (pushes made by `GITHUB_TOKEN` do not trigger `push` workflows). It re-checks that the release commit is still current `main` HEAD, verifies the merged tree matches the tested branch SHA, and confirms the required successful check run (`Mandatory checks` for direct main pushes, `Verify, merge` for auto-promote dispatch). A superseded commit is skipped.
4. **Container build and publish (staged)** — `scripts/release-vercel.ts stage` calls the Vercel REST API. It verifies the project framework is `container`, disables `autoAssignCustomDomains`, reuses an existing `STAGED` production-target deployment for the same SHA when present, or creates one with `POST /v13/deployments` (`target: production`, exact GitHub `gitSource` SHA). Vercel builds `Dockerfile.vercel` without database credentials and pushes the image to Vercel Container Registry (VCR). The script waits for `readySubstate: STAGED`, resolves the VCR image tagged with the first 12 characters of the commit SHA, and writes `release-metadata/predeploy.json`. No production traffic is assigned yet.
5. **Controlled migration** — `scripts/migrate-production.ts deploy` runs `prisma migrate deploy` once with `DIRECT_URL` after the staged image exists and before promotion. It holds a PostgreSQL session advisory lock (`pg_try_advisory_lock`) so two releases cannot migrate concurrently. A failed migration stops the release before promotion.
6. **Migration verification** — `scripts/migrate-production.ts verify` runs `prisma migrate status` and checks `_prisma_migrations` for unfinished or rolled-back rows. It writes migration metadata including the latest applied migration version.
7. **Promotion without rebuild** — `scripts/release-vercel.ts promote` calls `POST /v10/projects/{projectId}/promote/{deploymentId}` for the exact staged production-target deployment and waits for `readySubstate: PROMOTED`. Vercel assigns production domains without rebuilding the image.
8. **Post-deploy verification** — `scripts/verify-production.ts` checks `/api/health` (HTTP + database connectivity + commit SHA + deployment ID), `/api/auth/ok`, `/api/auth/get-session`, public API smoke endpoints (`/api/properties`, `/api/blog`, `/api/news`, `/api/market-data`), static `/_next/static/...` assets referenced by `/`, and Vercel runtime logs. It writes `release-metadata/postdeploy.json`.
9. **Metadata and failure handling** — the workflow uploads `release-metadata/` as an artifact named `release-metadata-<sha>` and writes the final `release.json` to the job summary. Critical post-deploy failure sets the commit status `production-release` to `failure` and fails the workflow. If the optional `ALERT_WEBHOOK_URL` secret is set, the failure step POSTs a JSON alert to it. On success the commit status is `production-release` = `success`.

Recorded release metadata fields: Git commit SHA, container image manifest digest and image ID/size/tags, Next.js deployment ID (`dpl_...`) and build ID (`bld_...`), Prisma migration version, build timestamp, promotion time, and post-deploy verification result.

### Docker build separation

`Dockerfile.vercel` runs only `bun scripts/build-production.ts`:

- it builds Next.js standalone output and copies `.next/static` and `public`;
- it deletes `DATABASE_URL` and `DIRECT_URL` from the build child environment;
- it never invokes Prisma migrations;
- `.dockerignore` excludes `.env` and `.env.*`;
- the container starts `node server.js` on port `80`.

`scripts/deployment-compat.ts` fails CI if any of these invariants regress, including if a Dockerfile step invokes migrations or embeds database credentials.

### Promotion and Vercel rebuild limitations

- Vercel Container Runtime builds the image remotely on Vercel from the exact Git commit. GitHub Actions does not upload a locally built OCI image into this Container project; the build-only script in CI validates that the repository build succeeds without database credentials.
- Promotion uses `POST /v10/projects/{projectId}/promote/{deploymentId}` on a `target: production` deployment. This is a no-rebuild promotion documented by Vercel.
- Vercel's deployment API does not expose the container image digest on the deployment object. The release job resolves the digest from the Vercel Container Registry API (`/v1/vcr/repository/{name}/images`) by matching the VCR image tag `<first-12-sha>` and records it in `predeploy.json`. If the digest cannot be resolved, the release stops before migration and promotion.
- A project-scoped Vercel token (`vcp_...`) works with the REST endpoints used by the release job but fails Vercel CLI user commands such as `vercel whoami`. The release job uses REST API calls only.
- The production Vercel project must keep these settings outside the repository:
  - Framework Preset: `Container` (`Dockerfile.vercel`), never `Next.js`;
  - `autoAssignCustomDomains=false` so production-target deployments stay staged until promoted (the release job also enforces this before staging);
  - system environment variables exposed (`autoExposeSystemEnvs=true`) so `/api/health` can report the commit and deployment identifiers.
- `vercel.json` sets `git.deploymentEnabled.main=false` so only the release workflow promotes production; other branches keep normal preview deployments. Do not set `git.deploymentEnabled=false`, because auto-promote depends on Vercel Preview.

### GitHub configuration and secrets

Repository secrets required by the production release job:

| Secret | Purpose |
| --- | --- |
| `VERCEL_TOKEN` | Project-scoped Vercel REST API token. |
| `VERCEL_PROJECT_ID` | Vercel project ID. |
| `VERCEL_ORG_ID` | Vercel team/org ID. |
| `DIRECT_URL` | Direct Postgres URL used only by the controlled migration and migration verification steps. |

Optional: repository variable `PRODUCTION_URL` (set to `https://propertyzentra.vercel.app`; the verifier defaults to that origin) and secret `ALERT_WEBHOOK_URL` for failure notifications. Repository variables `NEXT_PUBLIC_APP_URL` (same origin), `NEXT_PUBLIC_POSTHOG_HOST`, `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` and `NEXT_PUBLIC_TURNSTILE_SITE_KEY` mirror the public Vercel build values for local fallback builds. `GITHUB_TOKEN` permissions are limited per workflow: `statuses: write` for the release status, `checks: read` for check confirmation, `contents: write`, `pull-requests: write`, and `actions: write` (workflow dispatch) for auto-promote. The repository must allow GitHub Actions to create and approve pull requests.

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

- Next.js `deploymentId` configuration is in `next.config.ts` and reads `NEXT_DEPLOYMENT_ID`. `scripts/build-production.ts` sets a stable commit-derived ID (`pz-<12-char-sha>`) for externally built standalone artifacts. Vercel-managed container builds leave the value to Vercel/Next (`VERCEL=1`); `deploymentId` is recorded but is not treated as Vercel Skew Protection.
- Vercel Skew Protection is documented for Pro and Enterprise plans, and Vercel Pro is active. The docs do not guarantee Skew Protection for Container Runtime; do not assume enabling `deploymentId` provides platform skew protection.
- Strongest practical checks implemented instead:
  - exact SHA merge gate and release gate;
  - promote the exact staged deployment without rebuild;
  - `/api/health` version check compares `commitSha` and deployment identity after promotion;
  - static asset verification immediately after promotion;
  - expand-and-contract migration policy and compatibility gate.
- Vercel runtime logs are exposed as a streaming endpoint. `scripts/verify-production.ts` reads it with a 10-second timeout and fails on observed error/fatal lines; if the stream produces no data before timeout it records the check as "no error lines observed" and still relies on request-level smoke checks.
- No automatic database rollback is performed on post-deploy failure. The failed release remains marked `production-release=failure` and alerts the owner; the previous production deployment can be promoted manually while a forward fix is prepared.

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

Cloudflare Worker source lives at `workers/cron-tick` for the `/api/jobs/tick` caller with three schedules: `* * * * *` (scheduler tick to `/api/jobs/tick?run=scheduler`), `0 19 * * *` (03:00 Malaysia retention) and `30 19 * * *` (03:30 Malaysia retention). `JOB_TICK_URL` points to `https://propertyzentra.vercel.app/api/jobs/tick` and `SCHEDULER_TICK_ENABLED=true` on Vercel Pro. It carries no business logic and requires the Worker runtime secret `CRON_SECRET`, which is set on Cloudflare and not overwritten by deploys. `.github/workflows/deploy-cron-worker.yml` deploys the Worker on `main` changes under `workers/cron-tick/**` or manual dispatch using GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; the token needs Account → Workers Scripts → Edit. R2 and AI Gateway are configuration/services, not app deployment targets. Redeploy the Worker after changing `JOB_TICK_URL` or `CRON_SECRET`; existing Vercel Production needs a new deployment after a Vercel env change to read `CRON_SECRET`.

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
4. Authorised JavaScript origins: local origin and production origin (`https://propertyzentra.vercel.app` or the verified custom domain).
5. Authorised redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://propertyzentra.vercel.app/api/auth/callback/google` (or the verified custom domain)
6. Put credentials in local `.env` and Vercel Production/Preview as needed.
7. Verify with `GET /api/auth/get-session` and a real Google sign-in. `/api/auth/providers` is not a Better Auth endpoint.

## Build & run

```bash
bun install
bun run db:neon:check
bun run build
bun run start
```

The build output is a standalone server (`next.config.ts`: `output: "standalone"` when `BUILD_STANDALONE=1`). `scripts/build-production.ts` copies `public/` and `.next/static` into `.next/standalone`. `Dockerfile.vercel` uses this path to serve every route from one container image on port 80.

Production uses Neon. Do not set `DATABASE_URL` to a SQLite file path.

## Object storage (Cloudflare R2)

- `src/lib/storage/r2.ts` is the single server-only R2 boundary. It reads `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and never exposes credentials to the browser.
- Runtime media uploads use R2 prefix `media/`; the public `GET /api/media/[fileName]` route serves them with immutable cache headers. `public/uploads` is reserved for static repository seed assets.
- Chat archives use private encrypted objects, AES-256-GCM before upload, SHA-256 checksums in `ChatArchive`, and admin-only restore at `/admin/data/archive`; owner-scoped restore/search is at `/api/account/chat-archives` (personal user id or agency id from membership). Restore verifies checksum and writes an audit log entry. MEMBER chats stay in the account and are not uploaded to R2.
- Preview deployments must use a separate R2 bucket or prefix before enabling archive/media writes; never point Preview at the production bucket.

## Operations

- **Scheduler**: Vercel Container instances never start the in-process timer; Vercel Pro uses the protected cron path `POST /api/jobs/tick?run=scheduler` from the Cloudflare Worker's `* * * * *` trigger, with `SCHEDULER_TICK_ENABLED=true`. Local dev and tests never start the timer. Self-hosted production (`bun run start` outside Vercel; optional Fly fallback) starts the in-process 60-second loop via `instrumentation.ts` → `startScheduler()` and must keep the Worker minute trigger false. Daily retention jobs run through the Worker's two daily triggers.
- **Retention jobs**: `POST /api/jobs/tick` requires `Authorization: {{SECRET_xhb4sjbo}}`. It enqueues approved daily recurring rows and runs due `AiJobLedger` jobs. `?run=scheduler` runs one automation tick instead. `CHAT_ARCHIVE_RETENTION` runs at 03:00 Malaysia (`0 19 * * *`) and reads `retentionChatHistoryDays` and `retentionChatArchiveDays` from Settings → Data retention (default 90 days each). It archives and verifies INVESTOR/AGENT chat sessions in R2 under the agency id (when the agent has an agency membership) or user id before deleting source rows; old MEMBER chat sessions are deleted locally without R2 archive. It then expires old ACTIVE archives by deleting the R2 object and marking `ChatArchive.status = "EXPIRED"`; an expiry storage failure keeps the row ACTIVE for retry. `DATA_GOVERNANCE_RETENTION` runs at 03:30 Malaysia (`30 19 * * *`) and deletes old deleted/expired memory, audit, usage and consent rows using cutoffs from Settings → Data retention.
- **Cron decisions**: new scheduled work follows `docs/CRON-JOB-DECISIONS.md`. Owner approval is required before adding a cron job.
- **AI providers and gateway**: production completions follow `src/lib/ai/egress.ts` and the active gateway adapter (`AI_GATEWAY_ID`, default `cloudflare`) and fail closed when the gateway is unconfigured; native `cloudflare-workers-ai` uses explicit native-direct egress, and `AI_RUNTIME_MODE=dev-direct` is ignored in production. Providers are static presets plus dynamic `AiCustomProvider` records (`custom_<providerKey>`) managed at `/admin/ai/providers`. Per-provider config lives in `AiProviderConfig`, selected provider in `AiProviderSelection` and credentials in `AiProviderCredential`; gateway-specific paths live in `AiGatewayRoute` (`/api/admin/ai/gateway-routes`). Legacy Setting `aiProviderConfig`/`aiProvider` and `AiCustomProvider.gatewayProviderPath` stay readable/empty for the compatibility window and are not runtime sources. Provider credentials are AES-256-GCM encrypted with `PROVIDER_KEY_ENCRYPTION_SECRET`, never returned raw, and unreadable credentials fail closed. Admin-configured provider, discovery and pricing URLs require public HTTPS with DNS validation; outbound calls use bounded validated redirects. `POST /api/admin/ai/models {providerId}` refreshes a provider's live model list through the discovery egress policy; `/api/admin/ai/test` runs a real completion probe; `GET /api/admin/ai/diagnostics` reports safe configuration issues.
- **Model catalogue**: `AiModelCatalogue` is the canonical runtime model catalog keyed by provider id + model id, managed at `/admin/ai/models` and used by Settings model lists, assistant choices, Auto tiers, credit pricing and direct-execution availability. Cloudflare Workers AI discovery and provider `syncAiModels` upsert catalog rows while preserving admin controls.
- **AI schema migration verification**: `bun run db:ai-upgrade:preflight` reports sanitized legacy/target counts, `bun run db:ai-upgrade:verify` checks Phase 2-4 migration coverage, and `bun run db:ai-upgrade:rehearse` replays the migrations and `scripts/ai-gateway-upgrade-rollback.sql` inside an isolated schema that always rolls back. The rollback SQL requires a pre-upgrade snapshot of affected Setting/AI tables and never runs during Docker image construction or the release workflow.

## Deployment

Production deploys through `.github/workflows/release-production.yml` using `Dockerfile.vercel` (Container Runtime) on Vercel Pro. The Vercel project Framework Preset must be `Container`; this setting is outside the repository. One image serves all Next.js routes; do not restore native Next.js per-route Function deployment, because it stores hundreds of duplicate function outputs. Keep `main` deployable. Environment variable changes require a new deployment.

### Auto-promote flow

- Push a branch named `fix/**`, `feat/**`, or `auto/**`.
- `.github/workflows/auto-promote.yml` runs frozen install, typecheck, lint, production build validation, dependency security, and deployment compatibility checks.
- On success it creates or reopens a pull request to `main`.
- It merges the pull request with `--match-head-commit` and deletes the branch.
- The merge to `main` triggers `Verify`; its success triggers `Release production`, which stages, migrates, verifies, promotes without rebuild, and verifies production. Auto-promote dispatches that release after its own merge.
- Other branch names stay manual.

Manual post-deploy checks (the release workflow runs these automatically):

```bash
curl https://propertyzentra.vercel.app/api/health
curl https://propertyzentra.vercel.app/api/auth/ok
curl https://propertyzentra.vercel.app/api/auth/get-session
```

Expected: `/api/health` returns `ok:true`, `checks.database:"ok"`, the deployed commit SHA, and deployment ID; `/api/auth/ok` returns `{"ok":true}`; `/api/auth/get-session` returns `null` for a signed-out browser. Then test Google login in a browser.
