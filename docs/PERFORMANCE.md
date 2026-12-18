# Public performance architecture

PropertyZentra public pages stay server-rendered on demand because production builds run without
database credentials. Performance comes from cached read models, request dedupe, streaming
boundaries and lazy client bundles — not from pre-rendering pages at build time.

## Public read cache

`src/lib/core/public-cache.ts` is the shared public cache boundary.

- `cachedPublicQuery(fn, keyParts, { revalidate, tags })` wraps `unstable_cache`, encodes `Date`
  values before JSON caching and revives them after read. Arguments become part of the cache key.
- `PUBLIC_CACHE_TAGS` owns six names: `public:settings`, `public:properties`, `public:areas`,
  `public:projects`, `public:content`, `public:market`.
- TTLs bound staleness: home hero and listings 60s, area/project/content lists 60–120s, market
  statistics 300s, map settings 300s.
- `invalidatePublicCache(...tags)` calls `revalidateTag(tag, { expire: 0 })` after writes. It is
  safe outside a Next request (scripts, scheduler), where the TTL still bounds staleness.

Tag writers:

| Tag | Invalidated by |
| --- | --- |
| `public:settings` | `saveSettings` (map style, hero images, settings) |
| `public:properties` | listing create/update/delete services, approval property side effects, agent suspension/role downgrade |
| `public:areas` | area create/update/delete services, listing-count changes |
| `public:projects` | project create/update/moderation/delete services, approval project side effects |
| `public:content` | blog/news create/update/status/delete services, approval content side effects, scheduled blog publishing |
| `public:market` | admin transaction create/delete and AI transaction write/import/update |

## Per-request work

- Listing search (`src/lib/services/property-search.ts`) runs filters, sorting, pagination and
  count in Postgres: one windowed query returns the page rows plus total, with a count fallback
  only when the page is empty. No more loading every matching Property row into memory.
- Supporting indexes live in `prisma/migrations/20261219000000_public_read_indexes` for active
  listing ordering, area/agent/project listing sets, transaction history and published
  content ordering.
- Detail pages define one `cache(cachedPublicQuery(...))` loader per slug. `generateMetadata`
  and the page share it: one lookup per request and one cached value across requests.
  Related queries on blog detail run in parallel.
- `recordPropertyView` and `recordBlogPostView` run through `after()` so the write happens after
  the response starts.
- Public layout performs no database work. `MapStyleProvider` renders the default immediately and
  fetches admin-selected settings through the cached `GET /api/map/style` endpoint.
- Homepage returns its shell synchronously; hero and CTA data stream through Suspense with
  matching fallback height.

## Navigation boundaries

- `src/app/(public)/loading.tsx`, `(account)/account/loading.tsx`, `(admin)/admin/loading.tsx`
  and `(agent)/agent/loading.tsx` render `RouteLoading` immediately while the destination page
  renders on the server.
- Existing `areas/[slug]` and `projects/[slug]` loading files remain the more specific fallbacks.

## AI dock bundle

- Root layout mounts `AiDockLoader` (`src/components/chat/ai-dock-loader.tsx`), not `AiDock`.
- `AiDockLoader` renders the small launcher for signed-in users and dynamically imports the full
  chat dock only on first open or when a page requests `?aiChat=<sessionId>`.
- Guests and static visitors never download chat markdown, `shiki`, GenUI renderers or chat hooks.
- `AssistantDock` accepts `hideLauncher`; the loader owns the launcher and the dock keeps its state
  mounted after first open.

## Known tradeoffs

- Dynamic routes still hit the server on every client navigation; cached reads plus loading
  boundaries keep that round trip fast. `next.config.ts` sets `experimental.staleTimes.dynamic`
  to 30 seconds so the client router reuses a recently visited route payload instead of sending
  a fresh RSC request for every back/forward or repeated link click. Server caches remain
  authoritative for data. Full static/ISR routes would require a build-time data source or a
  cacheComponents migration.
- Router payloads can be up to 30 seconds stale; write flows that need immediate UI refresh must
  call `router.refresh()` after a successful mutation.
- In-process/FS cache invalidation is per deployment instance; TTL bounds cross-instance staleness.
