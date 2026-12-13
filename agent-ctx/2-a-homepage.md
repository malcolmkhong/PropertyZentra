# Task 2-a — Homepage (agent work record)

Agent: homepage (task ID: 2-a)
Status: COMPLETE (code done, type-clean; one shared-file bug blocks runtime — see "Needs coordinator attention")

## Files created

- `src/app/(public)/page.tsx` — homepage server component (all 9 spec sections, SSR via db, Suspense-wrapped async data sections + skeleton fallbacks, EmptyState on empty queries, metadata export).
- `src/app/(public)/_components/hero-search.tsx` — client island: HeroSearchBar (Location Select from 16 areas passed as props, Property type Select from PROPERTY_TYPE_LABELS, keyword Input, bronze Search button). Submits via router.push to `/properties?area={slug}&type={CODE}&q={...}`.
- `src/app/(public)/_components/market-trend-chart.tsx` — client island: recharts AreaChart of NATIONAL medianPrice (bronze #A88B63 line + gradient fill, grid #E2E4E5, axes #5D666D), props `{ period, value }[]`, 260px height.

## Sections implemented (spec order)

1. Hero: Setting key `heroImage` as next/image fill background (priority, 100vw), charcoal gradient overlay left-to-right, min-h 520px; bronze kicker, serif h1, supporting line, HeroSearchBar, 3 quick links (/areas, /market-intelligence, /banking), 3 white/10 stat cards (ACTIVE property count, area count, transaction count).
2. Featured properties: 8 newest ACTIVE/SALE/featured via shared PropertyCard in 4-col grid; "View all listings" -> /properties; Suspense + PropertyCardSkeleton x8.
3. Recently added (4, postedAt desc) + Price reductions (price < originalPrice filtered in JS, Prisma cannot compare two columns; take 20 then filter, slice 4). Empty "View price-reduced" link -> /properties?reduced=1. EmptyState if reduced query is empty.
4. Explore popular areas: 6 area cards by slug (klcc, mont-kiara, bangsar, petaling-jaya, subang-jaya, cyberjaya) ordered volume12m desc; image, name, state, median psf, ACTIVE listings count (groupBy), YoY badge; links /areas/[slug]; "All areas" -> /areas.
5. Market snapshot: white card with 3 StatCards (median price, monthly volume, YoY) from latest NATIONAL MarketStatistic + MarketTrendChart (last 12 periods) + required sample-data disclaimer + "Open Market Intelligence" link.
6. Featured projects: 4 ACTIVE projects (verified desc, name asc) with image, area, developer, completion year, median psf, "3D view" badge; links /projects/[slug]; "All projects" -> /projects.
7. Why PropertyZentra: 6 tiles on white band (Building2/MapPin/BarChart3/Calculator/Landmark/TrendingUp) -> /properties, /areas, /market-intelligence, /home-loan, /banking, /investment.
8. Property news (3 latest PUBLISHED NewsArticle rows -> /news/[slug], action -> /news) + From the knowledge hub (3 latest PUBLISHED BlogPost rows with cover thumb -> /blog/[slug], action -> /blog).
9. CTA band: charcoal, "Ready to run the numbers?", bronze "Compare home loans" -> /banking, outline-white "Talk to us" -> /contact-us.

## DB queries used

- `db.setting.findUnique({ key: "heroImage" })`
- `db.property.count({ status ACTIVE })`, `db.area.count()`, `db.transaction.count()` (hero stats)
- `db.area.findMany({ slug, name, state }, name asc)` (hero search options)
- `db.property.findMany` x3: featured (status ACTIVE, listingType SALE, featured true, postedAt desc, take 8), recent (ACTIVE SALE, postedAt desc, take 4), reduced (ACTIVE SALE, originalPrice not null, postedAt desc, take 20 -> JS filter price < originalPrice -> slice 4); all include area{name} + project{name}
- `db.area.findMany({ slug in [...6] }, volume12m desc, take 6)` + `db.property.groupBy({ by areaId, status ACTIVE, _count })` (listing counts)
- `db.marketStatistic.findMany({ scope NATIONAL }, period desc, take 12)`
- `db.project.findMany({ status ACTIVE }, [verified desc, name asc], take 4, include area)`
- `db.newsArticle.findMany({ status PUBLISHED }, publishedAt desc, take 3)`
- `db.blogPost.findMany({ status PUBLISHED }, publishedAt desc, take 3)`

Verified against seeded DB (read-only bun script, since deleted): featured=13, activeSale=35, reduced=6, national periods=12 (latest 2026-11, RM514,500, +7.9% YoY), 6 popular areas all with images, projects 4 with images, news=11, posts=10, heroImage setting set, groupBy returns 16 area buckets.

## Notes / decisions

- PropertyCard `psf` is computed server-side (price/builtUp) when mapping rows to PropertyCardData, since the Property model has no psf column.
- Compact PropertyCard variant used in the two-column band (section 3) for narrower columns.
- No emojis; lucide icons only; bronze/charcoal tokens only (emerald used solely for YoY/trend badges, consistent with StatCard/PropertyCard conventions).

## Needs coordinator attention (BLOCKER for this page)

**`src/components/property/property-card.tsx` line 11 imports a non-existent export — shared file, I am not allowed to modify it.**

- Current: `import { cn, formatRM } from "@/lib/utils";`
- `@/lib/utils` only exports `cn`; `formatRM` lives in `@/lib/format` (per AGENT-GUIDE cheat-sheet).
- Confirmed via dev.log: `GET / 500` with "Export formatRM doesn't exist in target module ... ./src/components/property/property-card.tsx:11 ... Import trace: ./src/app/(public)/page.tsx".
- Exact fix (one line + merge with line 12):
  ```ts
  import { cn } from "@/lib/utils";
  import { formatRM, parseList, formatSqft, labelize } from "@/lib/format";
  ```
- This breaks every page that renders PropertyCard until fixed.

## Verification performed

- `bunx tsc --noEmit`: zero errors in all three of my files (grep-filtered). Pre-existing tsc errors exist elsewhere in the repo (not from this agent): `properties/_components/property-query.ts` uses `Prisma.PropertyWhere`/`Prisma.AreaWhere` (should be `...WhereInput`), `api/admin/properties/[id]/route.ts` sets `areaId`/`projectId`/`agentId` on `PropertyUpdateInput` (should use relation fields), `map-view.tsx` maplibre typing, `seed.ts` image-key literal types, `account/alerts/_components/alert-row.tsx` missing Button import (other agents' scope — FYI only).
- Dev server was not running at end of session (no listener on :3000), so I did not start it per rules; last dev.log compile of `/` showed only the property-card import error above.
