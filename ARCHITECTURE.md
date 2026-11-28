# Architecture

```
┌────────────────────────── Browser ──────────────────────────┐
│  App Router pages (RSC + client islands)                     │
│  - (public)  header/footer layout, all discovery/content UI  │
│  - (account) guarded shell for user features                 │
│  - (admin)   AdminShell with role guard (ADMIN only)         │
│  - (auth)    split-screen login/register                     │
│  Client islands: filters, calculators, charts, MapLibre, R3F │
└───────────────┬─────────────────────────────┬───────────────┘
                │ server components (SSR)     │ fetch (client interactions)
┌───────────────▼─────────────┐   ┌───────────▼──────────────────────┐
│  Page data layer            │   │  API routes (/api/**)            │
│  db (Prisma) direct queries │   │  - public read endpoints         │
│  - properties/areas/...     │   │  - user feature endpoints        │
│  - market stats             │   │  - admin CRUD + run endpoints    │
└───────────────┬─────────────┘   └───────────┬──────────────────────┘
                │                             │
        ┌───────▼─────────────────────────────▼───────┐
        │              Prisma → SQLite (db/custom.db) │
        └───────▲─────────────────────────────────────┘
                │
┌───────────────┴───────────────────────────────────────┐
│  AI automation backend (server-only)                  │
│  - scheduler (instrumentation.ts, 60s tick)           │
│  - engine: runWorkflow / runAgent                     │
│  - z-ai-web-dev-sdk: web_search + LLM                 │
│  - output → Approval Center → publish → public pages  │
└───────────────────────────────────────────────────────┘
```

## Route groups

| Group | Layout | Guard |
| --- | --- | --- |
| `(public)` | SiteHeader + main + SiteFooter (sticky footer via flex column) | none |
| `(auth)` | split-screen brand panel | none |
| `(account)` | account sidebar | session required (redirect `/login?callbackUrl=`) |
| `(admin)` | AdminShell sidebar (collapsible) | ADMIN role (redirects USER → `/account`) |

## Data flow rules

1. **Server components read the DB directly** for SEO-critical pages (listings, areas,
   projects, articles, market pages). `params`/`searchParams` are awaited (Next 16).
2. **Client interactions use API routes** (`/api/**`) — filters that mutate URL state use
   SSR round-trips; saves/alerts/inquiries/admin CRUD use JSON endpoints.
3. **AI output is approval-gated.** Agents write `PENDING` records + `Approval` rows;
   admin approval applies real state transitions (publish, verify, activate).
4. **JSON-in-string columns** (SQLite) are parsed with `parseList`/`parseObj` helpers from
   `@/lib/format` — never `JSON.parse` ad hoc in components.

## Key modules

- `src/lib/auth.ts` / `session.ts` — NextAuth options, guards (`requireAdmin`, `requireAnyUser`).
- `src/lib/format.ts` — RM/psf/date formatting + JSON parsers + label maps (shared everywhere).
- `src/components/map/map-view.tsx` — MapLibre wrapper (positron style, markers, popups, radius circles).
- `src/components/three/building-3d.tsx` / `house-3d.tsx` — interactive 3D visualisers.
- `src/components/property/property-card.tsx` — shared card with save + compare actions.
- `src/lib/automation/engine.ts` — agent implementations + workflow runner (see AI_AGENTS.md).
- `src/lib/automation/scheduler.ts` — 60s tick executing due SCHEDULE workflows.
- `src/instrumentation.ts` — starts the scheduler in the Node runtime.

## Concurrency & safety

- Workflow runs are deduplicated via a global in-flight set (`globalThis`).
- Scheduler failures are logged, never fatal (`catch` at every boundary).
- Admin mutations write `AUDIT` rows to `SystemLog`.
- The Prisma client is a singleton (`src/lib/db.ts`).
