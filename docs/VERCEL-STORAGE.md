# Vercel storage investigation — 2026-12-13 to 2026-12-15

## Result

Storage category: **Vercel Functions Storage** for the Next.js app.

Not caused by Neon. The database is hosted separately; Vercel does not store the
Postgres data shown in this project's database.

The 26.64 GB / 10 GB dashboard value is driven by the number of stored Next.js
Function bundles, not by database data or uploaded user files.

## Evidence

`vercel inspect <deployment>` showed each production deployment has:

- 420–436 lambda output entries;
- each route entry reports about 89 MB;
- only 6 unique function bundles per deployment;
- total unique function payload per deployment is about 0.51 GB;
- no static output entries in `builds[0].output`.

Seven retained deployments were inspected:

| Deployment | Routes | Unique bundles | Unique GB |
|---|---:|---:|---:|
| `8xsa19e81` | 436 | 6 | 0.51 |
| `cljguiit9` | 436 | 6 | 0.51 |
| `dve17i85z` | 436 | 6 | 0.51 |
| `ex5ockupq` | 436 | 6 | 0.51 |
| `hg81m646t` | 436 | 6 | 0.51 |
| `ijjrh6n9u` | 420 | 6 | 0.51 |
| `j6bqm324k` | 420 | 6 | 0.51 |

Vercel's API for usage/costs returned `404` on the Hobby project, so the exact
dashboard allocation cannot be queried programmatically from this account.
The public REST API also has no storage-usage endpoint. The CLI's deployment
metadata is the strongest available evidence.

## Root cause

The app creates hundreds of Next.js route lambdas. Vercel stores each route
function output, including duplicate copies that share the same digest.

Current deployment evidence on 2026-12-15:

| Measurement | Value |
|---|---:|
| Stored lambda outputs | 430 |
| Smallest function bundle | 91.0 MB |
| Median function bundle | 96.6 MB |
| Largest function bundle | 101.3 MB |
| Raw output total from deployment metadata | 40.51 GB |
| Unique bundle digests | 6 |
| Functions sharing the largest digest | 242 |
| Functions sharing the second largest digest | 170 |

This matches the dashboard scale: 430 stored functions × about 96 MB each is
about 40 GB raw output. The dashboard shows 26.64 GB because Vercel's storage
accounting, compression, and retention refresh differ from the raw sum in
deployment metadata. The direction and cause are the same.

Primary bundle-size contributor: Prisma Client uses the default Rust query
engine. `prisma/schema.prisma` declares only `provider = "prisma-client-js"`;
there is no `engineType = "client"` driver-adapter setup. Prisma's own docs say
the native Rust engine is a common cause of large serverless bundles and that
engine-less Prisma Client with a driver adapter avoids shipping that binary.
This project also has a broad server dependency graph through auth, AI, map,
storage, and admin services, so every route function inherits a large shared
payload.

Repeated deployments from `main` retain multiple copies of these function
artifacts. That raised the historical total. Four superseded deployments were
deleted on 2026-12-15; current production remains.

## Actions taken

1. Removed `output: "standalone"` from the Vercel build path.
   - Local clean `.next` build dropped to about 206 MB.
   - Vercel output route count did not change, so this was not sufficient alone.
2. Added `build:standalone` for self-hosting only.
3. Removed committed `tool-results` debug artifacts and Vercel JSON dumps.
4. Added GitHub Actions verification so broken builds do not reach production.
5. Kept Vercel GitHub integration as the only deployment system.
7. Deleted four superseded deployments on 2026-12-15.
   - Current production `87ufpw4cx` kept.
   - Production health stayed HTTP 200 after deletion.
   - Dashboard still showed about 26.64 GB immediately after deletion.

## Why dashboard can still show 10.43 GB

Deleted Vercel deployments do not release storage immediately.

- Vercel keeps a recovery/restore period after deletion.
- Official retention defaults are 30 days on Hobby.
- Official docs say a deployment deleted at age 30+ days has a 30-day recovery
  period from deletion.
- Official docs say a background deletion job runs within 48 hours after the
  retention limit, and re-checking exceptions can take up to 30 days.
- Community reports show Hobby Functions Storage can stay over limit even when
  only a few deployments remain; some reports say usage resets at the next
  30-day period.
- Official docs say Usage can lag and recommend comparing over a 30-day date
  range after the value refreshes.

So 10.43 GB after deleting six deployments is expected short-term behaviour.
It is not proof that deletion failed.

## Interim fix — Prisma bundle trim — 2026-12-15

Prisma Client now uses `engineType = "client"` with `@prisma/adapter-pg` and the
pooled `DATABASE_URL`. The shared database module no longer uses `DIRECT_URL` at
runtime. Direct Prisma CLI migrations still use `DIRECT_URL`.

Next.js also excludes native Prisma engine files and Prisma CLI files from
server traces.

Verification after clean Prisma generation:

- generated client has no native `*.node` query engine;
- Next trace files have no Prisma engine or Prisma CLI references;
- local flow tests pass;
- local integration tests pass;
- component and contract tests pass;
- typecheck, lint, and production build pass.

This reduced each stored function from about 101 MB to about 93 MB. It did not
remove the source of the storage multiplier: 430 per-route outputs per native
Vercel deployment.

## Root fix — single container image — 2026-12-15

Added `Dockerfile.vercel` and `.dockerignore`. Vercel Container Runtime builds
one image that runs the Next.js standalone server on port 80. Every page and API
route is served by that one process, so native Vercel no longer creates and
stores hundreds of separate route Function outputs.

The image uses `scripts/build-production.ts` and never runs database migrations
during image construction. Production migrations run after the staged container
image is built and before promotion, through `.github/workflows/release-production.yml`
and `scripts/migrate-production.ts` with an advisory lock. Runtime queries
continue to use `DATABASE_URL` through the engine-less Prisma adapter.

Local verification:

- `env -u DATABASE_URL -u DIRECT_URL bun scripts/build-production.ts` passed;
- CI-style build passed with `.env` and `.env.local` hidden and `DATABASE_URL` unset;
- standalone payload: about 214 MB total;
- standalone server started in about 550 ms;
- `GET /api/auth/ok` returned `{"ok":true}`;
- `GET /` returned HTTP 200;
- `public` and `.next/static` were present in the standalone output.

Production verification — 2026-12-16:

- Vercel project Framework Preset is `Container` (`vercel project inspect propertyzentra`);
- latest production deployment `kvyd17kz4` is Ready with one Container output
  (about 205 MB displayed, 214.7 MB metadata), not 430 lambdas;
- rollback deployment `hgcd5wex4` and preview `qxr6a3onq` also use Container;
- `GET /api/auth/ok` returned `{"ok":true}`;
- auto-promotion now lets Vercel Preview build the container instead of
  building a duplicate Docker image in GitHub Actions; run `49588107781`
  passed in 2m41s;
- removed six superseded 430-lambda deployments; current production, one
  container rollback, and one container preview remain.

Vercel Container Runtime is Beta on all plans. Existing historical Function
storage remains subject to the retention and usage refresh described above.

Sources consulted:
- https://vercel.com/docs/deployment-storage
- https://vercel.com/docs/deployment-storage/optimize
- https://vercel.com/docs/deployment-retention
- https://vercel.com/changelog/new-pro-teams-now-default-to-30-day-deployment-retention
- https://www.prisma.io/docs/orm/v6/prisma-client/debugging-and-troubleshooting/troubleshooting-binary-size-issues
- https://www.prisma.io/docs/orm/v6/prisma-client/deployment/serverless
- https://www.prisma.io/docs/orm/v6/prisma-client/deployment/serverless/deploy-to-vercel
- https://community.vercel.com/t/functions-storage-stuck-at-10-5gb-10gb-despite-only-3-deployments-orphaned-storage/49413
