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
| Auth | **Better Auth + Google OAuth + Prisma adapter** | Google is primary sign-in; email/password is optional. Better Auth owns sign-up, sessions and credentials in Neon. Users do not manage API keys. |
| Maps | **TomTom Maps SDK for JavaScript** | One renderer for the whole platform: TomTom owns the style, vector tiles, traffic layers and attribution. The API key stays server-side — the browser talks to `/api/map/tomtom`, which injects it. MapLibre GL is the SDK's own map instance (pins, radius circles, zoom control) |
| 3D | **Three.js via @react-three/fiber + drei** | Parametric building/house models with orbit controls and floor picking; lazy-loaded with `ssr:false` |
| Charts | **Recharts** | Already integrated with the shadcn ecosystem; bronze/charcoal themed |
| Markdown | **react-markdown + remark-gfm** | Tables/lists render correctly for seeded and AI-drafted articles |
| AI | **Pluggable AI Gateway layer** (`src/lib/ai/gateway/`, Cloudflare adapter default) + **OpenAI/Anthropic-compatible wire adapters**; direct provider calls only in non-production (`AI_RUNTIME_MODE=dev-direct`) | Admin chooses the platform provider/model in Settings → AI provider and manages dynamic custom providers at `/admin/ai/providers`; `/admin/ai/models` manages the separate Cloudflare catalogue. Gateway URL/header rules stay in the gateway adapter; wire adapters are gateway-agnostic. Production fails closed if the active gateway is unconfigured. |
| Validation | **Zod available; manual validation in API routes** | Every endpoint validates/clamps inputs (see `API.md`) |
| Cache | **DB-backed quotas; no Redis at 100–500 DAU** | Neon tables hold usage, limits, and job claims. Add Redis only if DB counters become hot. |
| Hosting | **Fly.io (one always-on Docker Machine in Singapore)** | `fly.toml` runs the standalone Next.js image on port 80; the host starts the in-process 60-second scheduler. Neon, Cloudflare R2 and Cloudflare AI Gateway stay external. |
| Background jobs | **In-process scheduler on Fly + Cloudflare Workers Cron for daily retention** | Fly runs due workflows, blog publishing, notifications, appointments, stale recovery, heartbeat and map prune. Worker daily triggers call the protected `/api/jobs/tick`; the every-minute trigger stays off to avoid duplicate ticks. |

## Explicitly avoided

- **No satellite/aerial tile layers** — spec requirement for grey-and-white vector maps.
- **No blue/indigo/purple UI** — the design language is light grey `#F3F4F4`, white, charcoal `#252B30`, muted bronze `#A88B63`.
- **No client-side AI** — the AI runtime is imported exclusively in server code (`src/lib/ai/*`, `src/lib/automation/*`, API routes).
- **No fabricated live data** — seeded records are flagged `isSample`/`verified:false` and labelled in the UI.

## Package inventory (key)

`next@16`, `react@19`, `better-auth@1.7`, `@prisma/client@6`, `maplibre-gl@6`, `three`,
`@react-three/fiber@9`, `@react-three/drei@10`, `recharts@2`, `react-markdown@10`,
`remark-gfm`, `bcryptjs`, `sonner`, `lucide-react`, `tailwindcss@4`,
`tw-animate-css`, full shadcn/ui radix primitive set.
