# Task 2-g — Admin Console Part 1 (Dashboard, Properties, Projects, Areas, Transactions, Market Data)

Agent: 2-g
Status: COMPLETE (all files type-checked clean via `tsc --noEmit`; scoped to my paths only)

## Files created

### Pages (server components, all with `export const metadata`)
- `src/app/(admin)/admin/page.tsx` — Dashboard (KPI grid, latest listings table, recent inquiries list, AI & automation status card, quick actions, listings-per-month chart island)
- `src/app/(admin)/admin/_components/dashboard-chart.tsx` — client island, recharts LineChart (bronze #A88B63 line, grid #E2E4E5, axes #5D666D)
- `src/app/(admin)/admin/properties/page.tsx` + `_components/properties-manager.tsx`
- `src/app/(admin)/admin/projects/page.tsx` + `_components/projects-manager.tsx`
- `src/app/(admin)/admin/areas/page.tsx` + `_components/areas-manager.tsx`
- `src/app/(admin)/admin/transactions/page.tsx` + `_components/transactions-manager.tsx`
- `src/app/(admin)/admin/market-data/page.tsx` + `_components/market-data-manager.tsx`

### API routes
- `src/app/api/admin/dashboard/route.ts` — GET (KPIs + AI status + 12-month chart aggregation; refresh endpoint)
- `src/app/api/admin/properties/route.ts` — GET (q/status/type/listingType/page/pageSize, cap 100), POST (slug from title, validation, AUDIT)
- `src/app/api/admin/properties/[id]/route.ts` — PATCH (partial), DELETE (409 "Has saved-by users; set inactive instead" when savedProperty count > 0)
- `src/app/api/admin/projects/route.ts` + `[id]/route.ts` — GET/POST/PATCH/DELETE (slug from name, verified toggle)
- `src/app/api/admin/areas/route.ts` + `[id]/route.ts` — GET (q/state + distinct state list), POST/PATCH/DELETE (slug auto-suggest, 6 amenity JSON lists: transit {type,name,distanceKm}, others {name,distanceKm})
- `src/app/api/admin/transactions/route.ts` (GET area/type/from/to filters; POST computes psf = price/size) + `[id]/route.ts` (DELETE only)
- `src/app/api/admin/market-data/route.ts` (GET scope/scopeValue/period; POST with ?upsert=1 upsert on period+scope+scopeValue, else P2002 → 409 with hint) + `[id]/route.ts` (PATCH with compound-unique clash guard → 409, DELETE)

## Conventions followed
- Every endpoint starts with `const { user, error } = await requireAdmin(); if (error) return error;` from `@/lib/session`.
- List responses `{ items, total, page, pageSize }`; errors `{ error }` with 400/401/403/404/409/500.
- Slugify + suffix loop via findUnique on slug; numbers trimmed/clamped; AUDIT SystemLog (level AUDIT, source "admin", action create|update|delete, message "<Entity> <action>d by <user.name>", meta JSON) on every successful mutation.
- Manager pattern: server page fetches first page (pageSize 20) + option lists (areas, agents, projects, states) passed as props; client manager does debounced search (350 ms), Prev/Next pagination with count, Dialog create/edit forms (max-h-[90vh] overflow-y-auto scrollbar-thin), AlertDialog delete confirm, toasts via sonner.
- Status badges: ACTIVE outline, PENDING bronze (bg-bronze-100), SOLD/RENTED charcoal, INACTIVE muted. Scope badges: NATIONAL charcoal, AREA bronze, TYPE muted. No blue/indigo/purple anywhere; tables min-w with built-in overflow-x-auto; icon buttons h-11 w-11 on mobile / h-8 w-8 desktop.
- Property PATCH uses relation ops (`data.area = { connect }` / `{ disconnect: true }`) — UpdateInput does not expose FK scalars.

## Notes for coordinator (cross-agent issues, not mine to fix — shared/outside my paths)
1. `src/components/property/property-card.tsx` line 11 imports `formatRM` from `@/lib/utils` — that export does not exist there (formatRM lives in `@/lib/format`). Dev log shows `GET /` 500 for the public homepage because of this.
2. `src/app/(public)/page.tsx` line 33 imports `cn` from `@/lib/format` — `cn` is in `@/lib/utils`. Second 500 source on `/`.
3. `src/app/api/admin/workflows/[id]/route.ts` line 112 — `updated.nextRunAt` is possibly null (TS18047); needs a null guard.
4. I added one extra file beyond the strict list: `src/app/(admin)/admin/_components/dashboard-chart.tsx` (client island required for the recharts chart; cannot live in the server page). Follows the documented `_components` pattern.
5. Admin pages render inside AdminShell `<main>` (layout already guards ADMIN role); I used simple h1 headers instead of the public `PageHeader` band to avoid double padding inside the shell.
