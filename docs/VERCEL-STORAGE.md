# Vercel storage investigation — 2026-12-13

## Result

Storage category: **Vercel Deployment / Functions Storage** for the Next.js app.

Not caused by Neon. The database is hosted separately; Vercel does not store the
Postgres data shown in this project's database.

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

The app creates many Next.js route lambdas. Repeated deployments from `main`
during implementation retained multiple copies of the function artifacts.
Vercel Hobby Functions Storage is commonly reported to lag or retain orphaned
artifacts after deployments.

The 10.41 GB total is consistent with retained function/build artifacts, not
with database storage or uploaded user files.

## Actions taken

1. Removed `output: "standalone"` from the Vercel build path.
   - Local clean `.next` build dropped to about 206 MB.
   - Vercel output route count did not change, so this was not sufficient alone.
2. Added `build:standalone` for self-hosting only.
3. Removed committed `tool-results` debug artifacts and Vercel JSON dumps.
4. Added GitHub Actions verification so broken builds do not reach production.
5. Kept Vercel GitHub integration as the only deployment system.
6. Deleted six superseded deployments on 2026-12-13.
   - Current production `g679kf1sq` kept.
   - Previous production `8xsa19e81` kept as rollback target.
   - Production health stayed HTTP 200 after deletion.
   - Dashboard still showed about 10.43 GB immediately after deletion.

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

## Remaining recommendation

- Wait for Vercel recovery/garbage collection and the next usage refresh.
- Recheck **Usage → Functions Storage** after 24–48 hours, then after the next
  30-day period.
- Keep fewer production pushes while testing; use preview branches for iteration.
- If storage remains above limit after the next period with only two production
  deployments retained, contact Vercel support about orphaned Functions Storage.
- Do not delete the current and rollback deployments; those are the only live
  recovery targets.

Sources consulted:
- https://vercel.com/docs/rest-api
- https://vercel.com/docs/pricing/manage-and-optimize-usage
- https://vercel.com/docs/deployment-retention
- https://vercel.com/docs/deployment-storage/optimize
- https://community.vercel.com/t/hobby-deployment-storage-not-reclaimed-after-deleting-old-deployments/49417
- https://community.vercel.com/t/functions-storage-stuck-at-10-5gb-10gb-despite-only-3-deployments-orphaned-storage/49413
- https://community.vercel.com/t/hobby-deployment-storage-near-10-gb-accounting-after-deleting-75-deployments/49305
