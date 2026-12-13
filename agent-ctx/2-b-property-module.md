# Task 2-b — Property Discovery / Details / Compare (agent work record)

Agent: property-module agent (task ID: 2-b)
Status: COMPLETE — `bunx tsc --noEmit` filtered to `src/app/(public)/properties`, `src/app/(public)/property/[slug]`, `src/app/(public)/compare`, `src/app/api/properties*`: **0 errors**. Dev/lint/build not run per rules (tsc typecheck only, same verification method as tasks 2-c/2-g).

## Files created (20, nothing outside assigned paths)

APIs
- `src/app/api/properties/route.ts` — GET only. Full query contract: `q` (case-insensitive contains on title/address/city/area name — JS-side because SQLite+Prisma has no insensitive mode), `area` (slug), `state`, `type`, `listingType` (SALE|RENT), `minPrice`/`maxPrice`, `beds` (gte, `minBeds` alias), `baths`, `tenure`, `furnish`, `condition`, `minBuiltUp`/`maxBuiltUp`, `parking` (gte carParks), `featured=1`, `reduced=1` (originalPrice > price, JS column comparison), `sort` (newest|price_asc|price_desc|psf_asc|psf_desc|size_desc), `slugs` (comma list, max 3, any status, result order preserved for compare), `status` (explicit comma list), `page` (default 1), `pageSize` (default 12, cap 60). Status decision implemented: default ACTIVE only; SOLD/RENTED only via explicit `status` or `slugs`. Response `{ items, total, page, pageSize }`, items include `area {name,slug,state}`, `project {name,slug,floors}`, computed `psf = round(price/builtUp)`. 500 wrapper try/catch. `dynamic = "force-dynamic"`.
- `src/app/api/properties/[slug]/route.ts` — GET only. include area + project + agent (agent selected to safe fields only, no password). Fire-and-forget viewCount increment (`.catch(()=>undefined)`). 404 `{error}` when missing. Returns full row + computed psf.

Discovery `/properties`
- `src/app/(public)/properties/page.tsx` — server component, awaits searchParams (Next 16 Promise). PageHeader "Buy & Rent Subsale Property" + crumbs [Buy Property]. lg 3-col `grid-cols-[280px_minmax(0,1fr)]`; mobile collapsible Sheet filters with active-count badge and "View results" footer button. Results column streamed inside `<Suspense key={JSON.stringify(plainParams)}>` with grid/list skeletons. ResultsToolbar (count + sort + view toggle), FilterChips, EmptyState with ClearFiltersButton, shared Pagination + PageSizeSelect (params preserved, page reset on filter change). Sticky bottom floating CompareBar. metadata + canonical.
- `_components/property-query.ts` — shared server module used by BOTH the API route and the page (import path `@/app/(public)/properties/_components/property-query`) so filter/sort/pagination behaviour is identical. Prisma `PropertyWhereInput` structured filters + JS refinement for `q`/`reduced` + JS sorting + page clamp (page > maxPage clamps).
- `_components/filter-nav.tsx` — client hook `useFilterNav(values)` — URLSearchParams patch-based `router.push`, deletes `page` unless keepPage.
- `_components/filter-panel.tsx` — client. Keyword (debounced 450 ms), State select (clears area if it does not belong to the new state), Area select grouped by state, property type, listing type, min/max price (debounced), beds/baths, tenure, car parks, furnishing, condition, min built-up (debounced), featured/reduced checkboxes, reset all. Radix-safe `"__all__"` sentinel for empty select values (Radix forbids `value=""`).
- `_components/results-toolbar.tsx` — client: results count (aria-live), grid/list toggle (`view` URL param, grid removes param), sort select (resets page).
- `_components/filter-chips.tsx` — client: one removable chip per active filter (human labels via areas lookup + label maps), "Clear all"; exports `ClearFiltersButton` used by EmptyState.
- `_components/property-list-row.tsx` — server: horizontal list-view row (image w/ badges, title+verified check, address+area, price + strikethrough original, bd/ba/cp/sqft, project/type, psf).
- `_components/results-skeleton.tsx` — grid/list skeletons.
- `_components/mobile-filter-sheet.tsx` — client Sheet (side left, scrollable body, sticky footer "View results").
- `_components/compare-bar.tsx` — client floating "Compare (n/3)" charcoal pill: reads `propertyzentra:compare` localStorage, sync via 1 s light poll + `storage` + `focus` (PropertyCard writes localStorage without events), Compare now link + Clear button, hidden when empty.

Detail `/property/[slug]`
- `src/app/(public)/property/[slug]/page.tsx` — generateMetadata (title, 158-char summary description, canonical, OG image = first photo). Server fetch area+project+agent, notFound() guard, awaited viewCount increment (try/catch). Breadcrumbs [Buy Property → /properties, Area → /areas/slug, title]. Left 2/3: gallery, closed-status banner (SOLD/RENTED), For Sale/Rent + Featured + VERIFIED/Agent-submitted/Unverified badges, h1, address, price block (RM, /month, Reduced badge + strikethrough original, psf, "Last updated"), KeyFacts card (14 tiles, conditional), description card (whitespace-pre-line), facilities chips (project facilities ?? property facilities), 3D section (variant decided server-side so section is omitted entirely when N/A), Location section (map + legend + approximate-position note + transit/shopping nearby cards), Price Intelligence in Suspense, Mortgage estimate (SALE only), sticky agent card right 1/3, Similar properties band in Suspense.
- `_components/property-gallery.tsx` — client: main image + thumbnail listbox (bronze ring), prev/next (44px targets), counter, Dialog lightbox with arrow-key navigation + counter, gradient fallback when no images.
- `_components/agent-card.tsx` — client: avatar (Image or initials), name/agency/license, Request viewing dialog (name/email/phone/preferred date/message → POST `/api/inquiries` `{type:"VIEWING", propertyId, ...}`, preferred date appended to message, sonner success/error, form reset), Call (tel:) + WhatsApp (`wa.me` number normalised: keeps `60…`, maps `0…` → `6…`, prefilled text), Copy link (clipboard + toast), WhatsApp share link, Report listing dialog (→ `{type:"REPORT", ...}`, anonymous fallbacks).
- `_components/key-facts.tsx` — server: 4-col hairline grid; skips absent fields.
- `_components/property-map.tsx` — client wrapper (dynamic MapView ssr:false).
- `_components/three-viewer.tsx` — client wrapper (dynamic Building3D/House3D ssr:false); building >5 floors → Building3D with onFloorSelect caption; landed types → House3D; "Illustrative model — for orientation only."
- `_components/mortgage-estimate.tsx` — client: sliders margin 10–30 (default 20), rate 2.5–5.5 step .1 (default 4.0), tenure 5–35 (default 35) → monthly instalment + loan amount + total interest, "Full calculator" → /home-loan, indicative-only caption.
- `_components/price-intelligence.tsx` — async server (streamed): price history timeline (old → new, dates, % delta), asking psf vs latest AREA MarketStatistic medianPsf double bar (bronze asking / charcoal median, source + period shown, "Asking X% above/below the {area} median psf"), area transactions table (date/type/size/psf/price + Sample badge), mandatory NAPIC/JPPH sample disclaimer.
- `_components/similar-properties.tsx` — async server: 3 cards, same areaId+propertyType ACTIVE excluding current, backfill by same area then same type; psf computed.

Compare `/compare`
- `src/app/(public)/compare/page.tsx` — server wrapper with metadata (client pages cannot export metadata) rendering the client island. canonical /compare.
- `_components/compare-view.tsx` — client: boot reads `?ids=` first then localStorage (max 3); URL sync via `history.replaceState` (`?ids=`) + localStorage persistence on every change; fetch `GET /api/properties?slugs=…` with AbortController, slug-order restore, pruning of vanished slugs; PageHeader with Clear all; Command-style PropertyPicker (debounced q → API pageSize 8, add buttons, max-3 notice, already-selected disabled); summary cards row with remove buttons; comparison table (Asking price, Price psf, Built-up, Bedrooms, Bathrooms, Car parks, Tenure, Furnishing, Condition, Maintenance fee, Property type, Area link, Project link, Est. monthly repayment 90%/4.0%/35y SALE-only, Facilities intersection count + expandable shared list, Verification badge) — best value per row highlighted `bg-bronze-50` + "Best" chip (price/psf/repayment rows only when ALL items are SALE, so rent/sale mixes are not falsely compared); disclaimer line; skeleton + error-retry + EmptyState states.
- `_components/property-picker.tsx` — client Command search island (`shouldFilter={false}`, server-filtered, debounced 350 ms).

## Cross-file notes

- `property-query.ts` lives inside my assigned `_components` glob and is imported by `src/app/api/properties/route.ts` — deliberate, so the API and the discovery page share one filter/sort/pagination implementation (route modules may not export helpers, and duplicating the logic risked divergence).
- `/areas/[slug]` links `/properties?area={slug}` and `/projects/[slug]` links `/properties?q={name}` (2-c request) — both supported by the shared query.
- Amenity JSON has no coordinates (same finding as 2-c) — detail-page map synthesises deterministic, distance-scaled offsets around the listing with an explicit "positions are approximate" caption.

## Edge cases handled

- Prisma/SQLite: no case-insensitive contains → JS `toLowerCase().includes()` over title/address/city/area name; `reduced` needs column comparison → JS filter; psf sort → JS sort (documented in code; dataset-scale rationale).
- `page` beyond last page clamps to maxPage (no "Page 7 of 2").
- pageSize clamped 1–60; page >= 1; invalid numerics ignored; listingType/tenure/furnish/condition/status validated against whitelists (status against schema enum set).
- Radix Select empty-value restriction (sentinel `__all__`).
- Debounced inputs re-sync from server props after navigation; timers cleaned up.
- Empty results → EmptyState + Clear filters; empty compare → instructions + picker; unknown compare slugs pruned; fetch error → retry button; aborted fetches ignored.
- Compare state: URL `?ids=` wins over localStorage on boot; max 3 enforced everywhere; localStorage corrupted → starts fresh; storage unavailable → try/catch everywhere.
- Compare rows where "best" is meaningless with mixed SALE/RENT (price/psf/repayment) skip highlighting unless all SALE; single-item rows never highlighted; maintenance fee compared only across non-null values.
- Gallery: no-image gradient fallback; index clamped if images shrink; keyboard arrows in lightbox; alt text everywhere.
- Detail: property without area → market stat/transactions/map amenity sections degrade gracefully ("No records available" / "Not enough data"); property without project → property facilities used; mortgage section omitted for RENT; 3D section omitted when neither building (floors > 5) nor landed type; agent fallback chain agent → agentName/agentPhone/agency.
- A11y: 44px gallery arrows, aria-pressed view toggle, aria-live results count, labelled selects/inputs, sr-only dialog titles, keyboard-navigable lightbox, Breadcrumbs + JSON-LD, semantic sections with aria-labelledby.

## Verification

- `bunx tsc --noEmit`: 0 errors in all task-2-b paths. Remaining errors are pre-existing/other scopes: `src/components/property/property-card.tsx` (formatRM import), `src/components/map/map-view.tsx` (maplibre types), `src/components/three/building-3d.tsx` (JSX namespace), `prisma/seed.ts` image-pool keys, `skills/*`.
- Dev server not run; dev.log reviewed (see below).

## NEEDS COORDINATOR ATTENTION (urgent — blocks my pages at runtime)

Turbopack hard-fails any page importing `PropertyCard` (confirmed in dev.log; GET / 500):

1. `src/components/property/property-card.tsx:11` — `import { cn, formatRM } from "@/lib/utils";` but `src/lib/utils.ts` exports only `cn`. `formatRM` lives in `@/lib/format`. One-line fix: `import { cn } from "@/lib/utils";` + add `formatRM` to the existing `@/lib/format` import. Until fixed, `/properties` grid view and `/property/[slug]` similar-properties 500 (my list view and everything else still render).
2. Same root cause mirrored in `src/app/(public)/page.tsx:33` (homepage, task 2-a) which imports `cn` from `@/lib/format` — `cn` lives in `@/lib/utils`. Two one-line swaps fix both.

Both files are shared/protected, so I did not touch them (consistent with 2-a/2-c/2-e/2-f/2-g/2-h reports).
