# Technology Stack

## Why these choices (and where we adapted)

The original specification suggested PostgreSQL + Drizzle + Redis + BullMQ + MapLibre + ECharts.
This deployment runs in a single-container environment, so the stack was adapted pragmatically
while keeping the same architecture boundaries:

| Layer | Chosen technology | Rationale |
| --- | --- | --- |
| Framework | **Next.js 16 (App Router) + React 19 + TypeScript 5** | SSR/RSC for SEO-critical listing, area and article pages; typed end-to-end |
| Styling | **Tailwind CSS 4** + design tokens (`globals.css`) | Light-grey/white/charcoal/bronze design system, responsive by default |
| UI kit | **shadcn/ui (New York)** + lucide-react | Accessible primitives, consistent components, no lock-in |
| Database | **Neon Postgres via Prisma** (confirmed target; local SQLite remains temporarily) | Serverless Postgres scales from 100 to 500 DAU without migration. |
| Auth | **Better Auth (confirmed target) + Google OAuth + Prisma adapter** | Google primary sign-in. Users do not manage API keys. NextAuth v4 remains temporarily until cutover. |
| Maps | **TomTom Maps SDK for JavaScript** | One renderer for the whole platform: TomTom owns the style, vector tiles, traffic layers and attribution. The API key stays server-side — the browser talks to `/api/map/tomtom`, which injects it. MapLibre GL is the SDK's own map instance (pins, radius circles, zoom control) |
| 3D | **Three.js via @react-three/fiber + drei** | Parametric building/house models with orbit controls and floor picking; lazy-loaded with `ssr:false` |
| Charts | **Recharts** | Already integrated with the shadcn ecosystem; bronze/charcoal themed |
| Markdown | **react-markdown + remark-gfm** | Tables/lists render correctly for seeded and AI-drafted articles |
| AI | **Cloudflare AI Gateway in production**; existing MiniMax adapter remains dev/test fallback (`AI_RUNTIME_MODE=dev-direct`) | Admin picks models in internal dashboard. No direct provider runtime in production. |
| Validation | **Zod available; manual validation in API routes** | Every endpoint validates/clamps inputs (see `API.md`) |
| Cache | **DB-backed quotas; no Redis at 100–500 DAU** | Neon tables hold usage, limits, and job claims. Add Redis only if DB counters become hot. |
| Background jobs | **Cloudflare Workers Cron → protected `/api/jobs/tick` + DB job ledger** | Avoid Vercel Hobby once/day cron restriction and in-process scheduler limits at scale. |

## Explicitly avoided

- **No satellite/aerial tile layers** — spec requirement for grey-and-white vector maps.
- **No blue/indigo/purple UI** — the design language is light grey `#F3F4F4`, white, charcoal `#252B30`, muted bronze `#A88B63`.
- **No client-side AI** — the AI runtime is imported exclusively in server code (`src/lib/ai/*`, `src/lib/automation/*`, API routes).
- **No fabricated live data** — seeded records are flagged `isSample`/`verified:false` and labelled in the UI.

## Package inventory (key)

`next@16`, `react@19`, `next-auth@4`, `@prisma/client@6`, `maplibre-gl@6`, `three`,
`@react-three/fiber@9`, `@react-three/drei@10`, `recharts@2`, `react-markdown@10`,
`remark-gfm`, `bcryptjs`, `sonner`, `lucide-react`, `tailwindcss@4`,
`tw-animate-css`, full shadcn/ui radix primitive set.
