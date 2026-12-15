# Deployment

## Environment

Copy `.env.example` to `.env` locally. Never commit `.env`.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon pooled Postgres URL (`postgresql://...?sslmode=require`). |
| `DIRECT_URL` | yes | Neon direct Postgres URL for Prisma schema operations. |
| `NEXT_PUBLIC_APP_URL` | yes | Canonical public origin used by sitemap, robots and the browser auth client. |
| `BETTER_AUTH_URL` | yes | Canonical origin for Better Auth callbacks. |
| `BETTER_AUTH_SECRET` | yes | Better Auth signing/encryption secret (`openssl rand -base64 32`). |
| `AUTH_MODE` | no | Legacy selector kept for rollback history. Current code uses Better Auth. |
| `GOOGLE_CLIENT_ID` | yes | Google sign-in OAuth client ID. Google is the primary sign-in path; email/password remains a development and recovery fallback. |
| `GOOGLE_CLIENT_SECRET` | yes | Google sign-in OAuth client secret. |
| `MAP_PROVIDER_API_KEY` | no | Server fallback for TomTom key. Admin setting `mapProviderApiKey` is canonical; the browser never receives either value. |
| `CLOUDFLARE_ACCOUNT_ID` | no | Cloudflare Workers AI model discovery. |
| `CLOUDFLARE_API_TOKEN` | no | Cloudflare Workers AI model discovery. |
| `CLOUDFLARE_AI_GATEWAY_BASE_URL` | yes in production | Gateway origin, e.g. `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>`. |
| `CLOUDFLARE_AI_GATEWAY_TOKEN` | yes in production | Server-only Gateway token. |
| `AI_RUNTIME_MODE` | no | Local override only. Production always uses Gateway. Set `dev-direct` for MiniMax dev fallback. |
| `CRON_SECRET` | no | Bearer token for `/api/jobs/tick`. Same value must be a Cloudflare Worker secret when cron is enabled. |
| `R2_*` | no | Cloudflare R2 archive credentials. Required for encrypted chat archive upload and restore. |
| `PROVIDER_KEY_ENCRYPTION_SECRET` | yes for archive | AES-256-GCM master key for encrypted chat archives and custom provider keys. Server-only. |
| `TURNSTILE_*` | no | Declared but not wired. Turnstile stays inactive until visitor AI verification is implemented. |

## Database migrations

Prisma migrations are version-controlled under `prisma/migrations`.

Development:

```bash
bunx prisma migrate dev
bunx prisma generate
```

Production deploy:

- Vercel runs `Dockerfile.vercel` through Container Runtime.
- The image runs `scripts/build-with-migrations.ts`, which runs
  `prisma migrate deploy` only when `VERCEL_ENV=production`.
- Prisma uses `DIRECT_URL` from the schema `directUrl` for migrations.
- Runtime code uses `DATABASE_URL` through the engine-less Prisma Postgres
  driver adapter. `DIRECT_URL` is never used by application queries.
- Prisma migration history prevents duplicate conflicting migrations.
- Never run `prisma migrate reset` against production.

The baseline migration `20261214000000_baseline` was marked applied against the
existing Neon schema. `prisma migrate status` reports the database as up to date.

## CI/CD

GitHub is the source of truth.

- Push to `main` → Vercel production deployment through GitHub integration.
- Push to another branch → Vercel preview deployment when enabled.
- `.github/workflows/verify.yml` runs on pushes and pull requests:
  - `bun install --frozen-lockfile`
  - TypeScript check
  - ESLint
  - app build
- GitHub CI does not run database, auth, storage, or browser workflow tests.
  Those tests run locally against real services. CI has no production secrets.
- CI builds must not require `DATABASE_URL`: `src/lib/core/db.ts` initializes lazily and uses a non-connecting placeholder only during `next build`.
- Local verification runs real integration and E2E-like user workflows through
  actual UI entry points, API routes, services, database, auth, storage, and
  error states. E2E-like flows are the primary pass gate. A change is not
  complete until its real user workflow passes locally and any failure is
  fixed and rerun.
- Local commands:
  - `bun run test:flow` — one real app server, real user-flow tests.
  - `bun run test:integration` — job and encrypted-storage integration tests.
    Authenticated cron cases skip visibly when `CRON_SECRET` is absent.
  - `bun run test:components` — retained component and critical contract tests.

No duplicate Vercel deployment is created by GitHub Actions because no
`VERCEL_TOKEN` can be created for this account. Vercel's native GitHub
integration remains the only deployer.

## Cloudflare

No Cloudflare Worker source exists in this repository. R2 and AI Gateway are
configuration/services, not app deployment targets. No Worker GitHub deploy was
added because there is nothing to deploy. `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` are stored as GitHub secrets for future Worker CI.

## Better Auth

Authentication is Better Auth with database sessions and Prisma adapter. The route path is still `/api/auth/[...nextauth]` for URL compatibility, but the handler is the canonical Better Auth handler.

Required behavior:

- Google must be configured in production. Missing keys are a configuration error, not the intended public mode.
- Local dev may use seeded email/password demo accounts while Google OAuth is unavailable.
- Existing user passwords remain valid through bcrypt-compatible Better Auth hash/verify.
- Credential accounts live in the `Account` table.
- Run `bun run auth:backfill` once for databases created before credential account rows existed.

## Google sign-in

Google is the primary sign-in path in the product. Email/password stays available for local development, seeded demo accounts and recovery. The UI keeps Google as the main action where credentials exist.

1. Open Google Cloud console → select or create a project.
2. APIs & Services → OAuth consent screen → user type *External*, app name *PropertyZentra*, authorised domain = production domain. Scopes: `openid`, `email`, `profile`.
3. APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.
4. Authorised JavaScript origins: local origin and production origin.
5. Authorised redirect URIs:
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-vercel-domain>/api/auth/callback/google`
6. Put credentials in local `.env` and Vercel Production/Preview as needed.
7. Verify with `GET /api/auth/get-session` and a real Google sign-in. Do not use `/api/auth/providers`; that was the old NextAuth endpoint.

## Build & run

```bash
bun install
bun run db:neon:check
bun run build
bun run start
```

The build output is a standalone server (`next.config.ts`: `output: "standalone"` when `BUILD_STANDALONE=1`). The packaged build script copies `public/` and `.next/static` into `.next/standalone`. `Dockerfile.vercel` uses this path to serve every route from one container image on port 80.

Production uses Neon. Do not set `DATABASE_URL` to a SQLite file path.

## Operations

- **Scheduler**: the automation scheduler starts automatically in the Node runtime via the app server.
- **Retention job**: `POST /api/jobs/tick` requires `Authorization: {{SECRET_xhb4sjbo}}`.
- **Cron decisions**: new scheduled work follows `docs/CRON-JOB-DECISIONS.md`. Owner approval is required before adding a cron job.
- **AI Gateway**: production calls use Cloudflare AI Gateway. `AI_RUNTIME_MODE=dev-direct` is ignored in production.
- **Model catalogue**: discovery and pricing sync write to `AiModelCatalogue`. Admin manages models at `/admin/ai/models`.

## Deployment

Production deploys through the Vercel GitHub integration using `Dockerfile.vercel` (Container Runtime). The Vercel project Framework Preset must be `Container` (`vercel project inspect propertyzentra`); this setting is outside the repository. One image serves all Next.js routes; do not restore native Next.js per-route Function deployment, because it stores hundreds of duplicate function outputs. Keep `main` deployable. Environment variable changes require a new deployment.

### Auto-promote flow

- Push a branch named `fix/**`, `feat/**`, or `auto/**`.
- `.github/workflows/auto-promote.yml` runs typecheck and lint.
- On success it creates or updates a pull request to `main`.
- Vercel Preview builds the container image; the workflow waits for the Vercel Preview commit status (`Vercel`) to become `success`.
- It merges the pull request with `--match-head-commit` and deletes the branch.
- The merge to `main` triggers the Vercel production deployment.
- The workflow uses only the built-in `GITHUB_TOKEN`; no deployment secrets are added to GitHub Actions. The repository must allow GitHub Actions to create and approve pull requests.
- Other branch names stay manual.

Post-deploy checks:

```bash
curl https://<your-vercel-domain>/api/auth/ok
curl https://<your-vercel-domain>/api/auth/get-session
```

Expected: `/ok` returns OK; `/get-session` returns `null` for a signed-out browser. Then test email/password login and Google login in a browser.
