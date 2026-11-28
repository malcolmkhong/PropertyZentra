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
| Database | **SQLite via Prisma ORM** | Zero-ops embedded store that satisfies the relational model; swap `datasource db` to Postgres to scale — schema is portable |
| Auth | **NextAuth v4 (credentials + JWT)** | Email/password with bcrypt hashing; role claims (USER/AGENT/ADMIN) embedded in the JWT; guard helpers in `src/lib/session.ts` |
| Maps | **MapLibre GL JS + OpenFreeMap (positron style)** | True vector tiles, grey-and-white cartography, no API key, no satellite imagery. Worker served from `/public` for bundler compatibility |
| 3D | **Three.js via @react-three/fiber + drei** | Parametric building/house models with orbit controls and floor picking; lazy-loaded with `ssr:false` |
| Charts | **Recharts** | Already integrated with the shadcn ecosystem; bronze/charcoal themed |
| Markdown | **react-markdown + remark-gfm** | Tables/lists render correctly for seeded and AI-drafted articles |
| AI | **z-ai-web-dev-sdk (server-only)** | LLM chat completions + `web_search` function powering the agent backend |
| Validation | **Zod available; manual validation in API routes** | Every endpoint validates/clamps inputs (see `API.md`) |
| Cache | **In-process caching / RSC fetch semantics** | No Redis in this environment; the RSC data layer avoids redundant queries |
| Background jobs | **`instrumentation.ts` + interval scheduler** | Due workflows polled every 60s with dedupe guards; runs journalled in DB (BullMQ equivalent for this scale) |

## Explicitly avoided

- **No satellite/aerial tile layers** — spec requirement for grey-and-white vector maps.
- **No blue/indigo/purple UI** — the design language is light grey `#F3F4F4`, white, charcoal `#252B30`, muted bronze `#A88B63`.
- **No client-side AI** — the SDK is imported exclusively in server code (`src/lib/automation/*`, API routes).
- **No fabricated live data** — seeded records are flagged `isSample`/`verified:false` and labelled in the UI.

## Package inventory (key)

`next@16`, `react@19`, `next-auth@4`, `@prisma/client@6`, `maplibre-gl@6`, `three`,
`@react-three/fiber@9`, `@react-three/drei@10`, `recharts@2`, `react-markdown@10`,
`remark-gfm`, `bcryptjs`, `z-ai-web-dev-sdk`, `sonner`, `lucide-react`, `tailwindcss@4`,
`tw-animate-css`, full shadcn/ui radix primitive set.
