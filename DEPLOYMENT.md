# Deployment

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | SQLite file path (`file:/path/db/custom.db`). |
| `NEXTAUTH_SECRET` | **yes in production** | JWT signing (`openssl rand -base64 32`). |
| `NEXTAUTH_URL` | yes | Canonical site origin. |
| `NEXT_PUBLIC_APP_URL` | yes | Used by sitemap/robots/metadata base. |
| `NEXT_PUBLIC_MAP_PROVIDER` | no | Defaults to OpenFreeMap (no key). |

## Build & run

```bash
bun install
bun run db:push          # provision schema (SQLite file)
bun prisma/seed.ts       # optional demo content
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
