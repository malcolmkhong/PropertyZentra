# Deployment

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon pooled Postgres URL (`postgresql://...?sslmode=require`). |
| `NEXTAUTH_SECRET` | **yes in production** | JWT signing (`openssl rand -base64 32`). Legacy until Better Auth cutover. |
| `AUTH_MODE` | no | `nextauth` (default/live) or `better-auth` (only after code cutover lands). |
| `BETTER_AUTH_SECRET` | **yes after cutover** | Better Auth signing/encryption secret (`openssl rand -base64 32`). |
| `BETTER_AUTH_URL` | yes after cutover | Canonical site origin for Better Auth callbacks. |
| `DIRECT_URL` | yes after Neon migration | Neon direct Postgres URL for Prisma migrations. |
| `NEXTAUTH_URL` | yes | Canonical site origin. |
| `NEXT_PUBLIC_APP_URL` | yes | Used by sitemap/robots/metadata base. |
| `MAP_PROVIDER_API_KEY` | no | TomTom Maps API key. Saved in Admin → Settings → Maps (`mapProviderApiKey`); the browser never receives it — the server-side proxy adds it. Without a key the maps do not load. |
| `GOOGLE_CLIENT_ID` | no | Google sign-in OAuth client ID. Google sign-in is **off** unless both Google variables are set. |
| `GOOGLE_CLIENT_SECRET` | no | Google sign-in OAuth client secret (see [Google sign-in](#google-sign-in)). |
| `CLOUDFLARE_AI_GATEWAY_BASE_URL` | yes in production | Gateway origin, e.g. `https://gateway.ai.cloudflare.com/v1/<account>/<gateway>`. |
| `CLOUDFLARE_AI_GATEWAY_TOKEN` | no | Gateway auth token when Gateway access is protected. |
| `AI_RUNTIME_MODE` | no | `dev-direct` outside production keeps current MiniMax provider usable. Production always uses Gateway. |
| `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ENDPOINT` | no | Cloudflare R2 uploads and encrypted archives. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | no | Bot check. |
| `CRON_SECRET` | yes for jobs | Shared secret for Cloudflare Worker → `/api/jobs/tick`. Send as `Authorization: Bearer <CRON_SECRET>`. |
| `PROVIDER_KEY_ENCRYPTION_SECRET` | yes for custom providers | AES-256-GCM master key for encrypted provider keys. |

`.env.example` lists every variable without values — copy it to `.env` locally.

## Neon migration readiness

Run before switching the Prisma datasource from SQLite to Postgres:

```bash
bun run db:neon:check
```

The command prints readiness only. It never prints secret values. Ready state requires a Postgres `DATABASE_URL` and a direct Postgres `DIRECT_URL`. After provider switch:

```bash
bunx prisma validate
bunx prisma generate
bunx prisma migrate deploy
```

Keep local SQLite only for development before cutover.

## Google sign-in

Off by default: the login/register pages show only email + password until both
`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. When on, "Continue with Google" is the
main action on `/login` (all three portals) and `/register`; email + password stays behind a
small "Use email instead" link. A first Google sign-in creates a normal `USER` account
(name/avatar from Google); a verified Google email that matches an existing account signs in as
that account (agents and admins too); suspended accounts are refused. No extra tables — sessions
stay JWT (see SECURITY.md).

Create the OAuth client:

1. Open [Google Cloud console](https://console.cloud.google.com/) → select or create a project.
2. **APIs & Services → OAuth consent screen**: user type *External*, app name *RumahIQ*,
   support + developer email, authorised domain = your Vercel/custom domain. Scopes: the
   default `openid`, `email`, `profile` are enough. Publish the app (or add test users while
   it is in *Testing*).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** → application type
   *Web application*.
4. **Authorised JavaScript origins**: `http://localhost:3000` and `https://<your-vercel-domain>`.
5. **Authorised redirect URIs** (exact match, no trailing slash):
   - `http://localhost:3000/api/auth/callback/google`
   - `https://<your-vercel-domain>/api/auth/callback/google`
   Add one per extra domain (custom domain, `www.`) you sign in from.
6. Copy the **Client ID** and **Client secret** into `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
   (`.env` locally; on Vercel: *Project → Settings → Environment Variables*, Production and
   Preview as needed), then restart the dev server or redeploy.
7. Check `GET /api/auth/providers` lists `google`.

Vercel notes:

- `NEXTAUTH_URL` = the canonical production origin, e.g. `https://<your-vercel-domain>` — it
  must match the redirect URI registered above. Preview deployments get their own URLs; add them
  to the OAuth client only if you want Google sign-in there.
- `NEXTAUTH_SECRET` must be set in production (`openssl rand -base64 32`); the built-in dev
  fallback is not secure. Changing it signs everyone out.
- Environment variable changes on Vercel take effect on the next deployment.

## Build & run

```bash
bun install
bun run db:push          # provision schema (SQLite file)
bun prisma/seed.ts --yes       # optional demo content
bun run build            # standalone build
NODE_ENV=production bun .next/standalone/server.js   # or `bun run start`
```

The build output is a **standalone server** (`next.config.ts`: `output: "standalone"`).
Notes:

- Copy `public/` next to the standalone server (the packaged `build` script does this), so
  `/maplibre-gl-worker.mjs` and `/logo.svg` resolve.
- Set `DATABASE_URL` to an absolute path in production; the SQLite file must be writable by
  the server process and included in **backup procedures** (file-level snapshot is sufficient
  for SQLite; schedule off-site copies).

## Operations

- **Scheduler**: the automation scheduler starts automatically in the Node runtime via
  `instrumentation.ts`. It is single-instance safe per process; run exactly one app instance
  per database to avoid duplicate scheduled executions.
- **Migrations**: `bun run db:migrate` for versioned migrations; `db:push` for rapid prototyping.
- **Monitoring**: forward `SystemLog` rows (or tail stdout) to your log pipeline; wire
  `SENTRY_DSN` for error tracking.
- **Backups**: nightly copy of `db/custom.db` + `.env` (secrets stay secret); test restores
  quarterly.
- **Health**: `GET /api/auth/session` returning JSON confirms the app + DB are live.

## Scaling path

SQLite → PostgreSQL: change `datasource db` in `prisma/schema.prisma`, migrate, and deploy
two+ app instances behind a load balancer. Move the scheduler into a dedicated worker process
(same `engine.ts` API) and add Redis-backed rate limiting for public APIs when traffic grows.
