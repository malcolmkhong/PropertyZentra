# Task 2-c — Area Discovery + Projects directory (agent work record)

Agent: areas-projects agent (task ID: 2-c)
Status: COMPLETE — `bunx tsc --noEmit` filtered to `src/app/(public)/(areas|projects)`: 0 errors. Dev/lint/build not run per rules.

## Files created (21, nothing outside assigned paths)

Areas
- `src/app/(public)/areas/page.tsx` — server component; PageHeader "Explore Residential Areas" + crumbs [Explore Areas]; filter row (client debounced search island + server-rendered state chip links: All / Kuala Lumpur / Selangor, preserving ?q=); MapView island (h-380, all filtered areas as kind "area" markers with name labels, popup "View details" links to /areas/[slug]); area cards grid (image + state badge, serif name, city, median psf, median price, rental yield %, 12m volume, listings count overlay, green/red YoY badge); EmptyState on empty search; footer note "Area profiles are editorial research; verify all data independently." + sample-data disclaimer. metadata export with canonical /areas.
- `src/app/(public)/areas/_components/area-search-input.tsx` — client island, debounce 400ms, syncs ?q= via router.replace.
- `src/app/(public)/areas/_components/areas-map.tsx` — client wrapper, dynamic MapView ssr:false.
- `src/app/(public)/areas/_components/area-card.tsx` — AreaCard + AreaCardSkeleton (server).
- `src/app/(public)/areas/[slug]/page.tsx` — generateMetadata (title "{Area} area guide — median prices, transactions, listings", canonical /areas/[slug]); notFound() guard; hero h-56 with overlay title + SaveAreaButton + state/city; description; 5 StatCards (Median psf, Median price, Rental yield computed as avgRentPsf*12/medianPsf with rentalYield fallback, 12-month volume, YoY with trend prop); map island (area marker + amenity markers from the 6 JSON columns, legend chips, radiusKm 1.5 circle); Accordion with 6 amenity sections (name + distance km chips, transit type badge, "—" when empty); PriceTrendChart island (recharts LineChart, bronze #A88B63, grid #E2E4E5, axes #5D666D, 12 periods asc) + disclaimer; TransactionTable (latest 10, date/type/size/psf/price, Sample badge, total count in section description) + disclaimer; 6 PropertyCards (ACTIVE, postedAt desc, psf computed price/builtUp) + "View all in {area}" -> /properties?area=slug, EmptyState if none; popular projects mini-card grid (image, name, developer, psf, completion year, verified BadgeCheck) -> /projects/[slug].
- `src/app/(public)/areas/[slug]/loading.tsx` — skeleton (hero band, StatCardSkeleton x5, map/chart/cards placeholders).
- `src/app/(public)/areas/[slug]/_components/area-map-island.tsx` — client wrapper (center, zoom, radius circle).
- `src/app/(public)/areas/[slug]/_components/price-trend-chart.tsx` — client island.
- `src/app/(public)/areas/[slug]/_components/save-area-button.tsx` — client island; POST /api/saved-areas {areaId} (409 -> "already saved" toast), DELETE ?areaId=; unsigned users get toast.error "Sign in to save areas"; own API not assumed — only fetch as specced.
- `src/app/(public)/areas/[slug]/_components/transaction-table.tsx` — server table component.
- `src/app/(public)/areas/[slug]/_components/amenity-markers.ts` — pure helper: plots amenity records (name + distanceKm only) on spread bearings at their recorded distance from the centre (indicative positions; noted in UI copy).

Projects
- `src/app/(public)/projects/page.tsx` — PageHeader "Projects & Buildings" + required description; counts line ("Showing X of Y residential buildings"); ProjectFilters island (search ?q=, type Select ?type=, area Select ?area=, Clear button); ProjectCard grid; EmptyState with clear-filters action. metadata export + canonical /projects.
- `src/app/(public)/projects/_components/project-filters.tsx` — client island (useSearchParams + router.replace, debounced q; Radix-safe "all" sentinel values).
- `src/app/(public)/projects/_components/project-card.tsx` — ProjectCard + ProjectCardSkeleton (server): image, labelize(type) bronze badge, verified BadgeCheck, serif name, area · tenure, developer, median psf, completion year, floors chip -> /projects/[slug].
- `src/app/(public)/projects/[slug]/page.tsx` — generateMetadata + notFound(); hero band (image bg, name, developer, type/tenure/verified badges, area); 10-tile facts grid incl. maintenance fee "RM 0.xx psf/month" + "RM x / month for 1,000 sqft" and Verified tile; description; BuildingViewer island (ssr:false) floors={project.floors}, unitsPerFloor=Math.max(2, Math.round(totalUnits/Math.max(1,blocks))) + caption "Illustrative 3D model — not an exact architectural representation"; facilities chips (parseList, "—" if empty); AreaTrendChart island (AREA stats of its area, last 12 periods); 6 listings (projectId, ACTIVE, any listingType, postedAt desc) + "View all" -> /properties?q={name}; EmptyState "No active listings in this building yet / Save the project or set a price alert..."; transactions — building rows (latest 10 + count) else EmptyState note + fallback table of 5 area transactions labelled "Nearby area transactions"; Location map island (project marker kind "property" + area transit/shopping/healthcare subset, legend, indicative-position note); 3 similar buildings (same area, different id).
- `src/app/(public)/projects/[slug]/loading.tsx` — skeleton.
- `src/app/(public)/projects/[slug]/_components/building-viewer.tsx` — client wrapper for shared Building3D.
- `src/app/(public)/projects/[slug]/_components/area-trend-chart.tsx` — client island.
- `src/app/(public)/projects/[slug]/_components/project-map-island.tsx` — client wrapper.
- `src/app/(public)/projects/[slug]/_components/transaction-table.tsx` — server table (same shape as areas copy; duplicated because cross-segment sharing outside my paths was not allowed).
- `src/app/(public)/projects/[slug]/_components/amenity-markers.ts` — same pure helper as areas copy.

## Queries used (all SSR via db, no public APIs)

- Areas list: `db.area.findMany(name asc)` + `db.property.groupBy({ by: ["areaId"], where: { status: "ACTIVE" }, _count: { _all: true } })` for real listing counts; q/state filtered in JS (SQLite has no insensitive mode; 16 rows).
- Area detail (parallel Promise.all): area by slug; `db.property.findMany({ areaId, status ACTIVE, postedAt desc, take 6 })`; `db.property.count` same where; `db.transaction.findMany({ areaId, date desc, take 10 })`; `db.transaction.count({ areaId })`; `db.project.findMany({ areaId, status ACTIVE, name asc })`; `db.marketStatistic.findMany({ scope: "AREA", scopeValue: slug }, period asc) -> slice(-12)`.
- Projects list: `db.project.findMany({ status ACTIVE, include area{name,slug}, name asc })` + `db.area.findMany({name,slug})`; q/type/area filtered in JS.
- Project detail (parallel Promise.all): project by slug include area; `db.property.findMany({ projectId, status ACTIVE, postedAt desc, take 6 })`; `db.transaction.findMany({ projectId, date desc, take 10 })` + `db.transaction.count({ projectId })`; area transactions take 5 (fallback only); AREA market stats for area slug; `db.project.findMany({ areaId same, id: { not }, status ACTIVE, take 3 })`.

## Decisions / notes for other agents

- Area/project JSON amenity columns carry no coordinates — markers are synthesized at recorded distances from the centre with an explicit "indicative positions" note in the UI (honest-labelling rule).
- Area-kind map markers intentionally omit `price` so the MapView pill renders the area NAME (map-view shows `m.price ?? label` for area kind); psf still appears in popups via label/href flows where set.
- `/areas/[slug]` links to `/properties?area={slug}` and `/projects/[slug]` links to `/properties?q={name}` — properties agent please support both params.
- Client islands read filter values from props/URL, never fetch list data (SSR-only lists).
- recharts islands wrap in white rounded-lg border bg-card p-4 with the standard bronze/grid/axis colors and sample-data disclaimer.

## Verification

- `bunx tsc --noEmit` filtered to `(public)/(areas|projects)` paths: 0 errors. Only unrelated pre-existing errors elsewhere (admin areas manager placeholder, api/admin/projects relation-input typing — other agents' scope).
- Dev server not running from agent shell (curl 000), dev.log tail shows the pre-existing shared-file 500 (see below); pages could not be curl-verified.

## Needs coordinator attention (same report as tasks 2-a / 2-e — still unfixed)

- `src/components/property/property-card.tsx` line 11 imports `formatRM` from "@/lib/utils" (does not exist there; it lives in "@/lib/format"). Breaks every page rendering PropertyCard, including my /areas/[slug] listings and /projects/[slug] listings sections. One-line fix: `import { cn } from "@/lib/utils"; import { formatRM, parseList, formatSqft, labelize } from "@/lib/format";`
