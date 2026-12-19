# PropertyZentra — Agent Build Guide (READ FIRST)

You are building pages for **PropertyZentra**, a production Malaysian subsale property platform.

> Hardening note (2026-12-20): public listing cards use sibling action buttons (no nested interactive elements inside `<Link>`); admin settings secrets are write-only masked fields; account saved areas live at `/account/saved-areas`; agent availability settings live on `/agent/profile`.
Next.js 16 (App Router, Turbopack) + TypeScript + Tailwind CSS 4 + shadcn/ui (New York) + Prisma (SQLite).

## Absolute rules

1. **Do NOT modify** these files (shared foundation): `src/app/layout.tsx`, `src/app/globals.css`, `src/components/layout/*`, `src/components/admin/admin-shell.tsx`, `src/components/map/*`, `src/components/three/*`, `src/components/property/property-card.tsx`, `src/lib/*`, `prisma/schema.prisma`, `package.json`, `next.config.ts`. If you need a change there, report it in your final message instead.
2. **Only create/edit files inside your assigned paths** (listed in your task prompt).
3. No emojis anywhere. No test files. Do NOT run `bun run dev`, `bun run build`, or `bun run lint` (the coordinator runs lint centrally).
4. Every page: `export const metadata` (title + description) or `generateMetadata` for dynamic pages. Server components for data fetching (SSR) — query the DB directly via `import { db } from "@/lib/core/db"`. Use API routes for client-side interactions (filters, saves, forms).
5. Use `"use client"` only where interactivity is needed. Keep pages as server components + small client islands.
6. Loading/empty/error states are mandatory for data-driven pages. Use `<Suspense>` + skeletons or the shared components.
7. All monetary values are Malaysian Ringgit. Use helpers from `@/lib/format`.
8. NO blue/indigo/purple colors. Palette: background `#F3F4F4`, cards white, charcoal `#252B30`, bronze accent `#A88B63` (tokens: `bg-bronze`, `text-bronze-dark`, `bg-bronze-50`, `bg-charcoal`). Headings use `font-serif` (already styled via globals for h1/h2/h3).
9. Buttons/cards: `rounded-lg border bg-card shadow-sm` style, subtle not flashy. No heavy gradients.
10. Mobile-first responsive: works at 375px, 768px, 1280px. All interactive targets >= 44px on mobile.

## Data layer cheat-sheet

```ts
import { db } from "@/lib/core/db";                    // Prisma client
import { getSessionUser, requireAdmin, requireActiveUser } from "@/lib/auth/server/session";
import { formatRM, formatPsf, formatSqft, formatDate, formatDateTime, timeAgo,
         parseList, parseObj, labelize,
         PROPERTY_TYPE_LABELS, TENURE_LABELS, STATUS_LABELS } from "@/lib/core/format";
```

**JSON-string columns** (SQLite has no JSON type — always `parseList`/`parseObj`):
`Property.images` (string[] of URLs), `Property.facilities` (string[]), `Property.priceHistory` (`{price,date}[]`),
`Area.transit/education/shopping/healthcare/groceries/parks` (`{name,distanceKm}[]`, transit items also have `type`),
`Project.facilities` (string[]), `BlogPost.tags` (string[]), `references` (`{label,url}[]`), `relatedAreas` (string[]),
`NewsArticle.relatedAreas` (string[]), `relatedCategories` (string[]), `Workflow.steps` (`{agentKey,params}[]`),
`Workflow.sourceNames` (string[]), `WorkflowRun.logs`, `LoanProduct.fees/features` (arrays), `SystemLog.meta`.

**Enums are plain strings**:
- Property.status: ACTIVE | PENDING | SOLD | RENTED | INACTIVE
- Property.listingType: SALE | RENT ; Property.verification: VERIFIED | AGENT_SUBMITTED | UNVERIFIED
- Property types: CONDOMINIUM | SERVICED_RESIDENCE | APARTMENT | TERRACE | SEMI_DETACHED | BUNGALOW | TOWNHOUSE
- BlogPost.status: DRAFT | IN_REVIEW | APPROVED | SCHEDULED | PUBLISHED | ARCHIVED
- NewsArticle.status: PENDING | PUBLISHED | ARCHIVED ; categories: MARKET | POLICY | FINANCING | INFRASTRUCTURE | INDUSTRY | LEGAL
- Approval.status: PENDING | APPROVED | REJECTED ; types: PROPERTY | PROJECT | BLOG | NEWS | TRANSACTION | MARKET_DATA
- Workflow.trigger: MANUAL | SCHEDULE ; status: ACTIVE | PAUSED ; AiAgent.status: IDLE | RUNNING | PAUSED | ERROR
- User.role: USER | AGENT | ADMIN ; User.licenseVerificationStatus: UNVERIFIED | PENDING | VERIFIED | REJECTED | ERROR ; User.licenseVerificationCategory: FIRM | MEMBER | NEGOTIATOR
- MarketStatistic.scope: NATIONAL | STATE | AREA | TYPE (key: period "2025-06" + scope + scopeValue)

**Important quirk**: the AiAgent model delegate is `db.aiAgent` (model renamed to AiAgent).

## API conventions

- List responses: `NextResponse.json({ items, total, page, pageSize })`
- Errors: `NextResponse.json({ error: "message" }, { status: 400|401|403|404|500 })`
- Guards in API routes:
```ts
const { user, error } = await requireAdmin();   // or requireActiveUser()
if (error) return error;
```
- Validate input manually (no zod dependency needed, but it is available). Clamp numeric inputs, cap pageSize at 60.
- Always await db calls; wrap in try/catch returning 500 with `{ error }`.

## Component inventory (all exist — do not recreate)

```tsx
// Layout (used automatically by group layouts):
import { Breadcrumbs } from "@/components/layout/breadcrumbs";       // <Breadcrumbs items={[{label,href?}]} />
import { PageHeader } from "@/components/layout/page-header";        // <PageHeader title description crumbs actions />
import { Section } from "@/components/layout/section";               // <Section title description action className contentClassName id>
import { Logo } from "@/components/layout/logo";
// Shared:
import { EmptyState } from "@/components/shared/empty-state";        // <EmptyState icon={Icon} title description action />
import { StatCard, StatCardSkeleton } from "@/components/shared/stat-card";  // <StatCard label value sub icon trend />
import { Pagination, PageSizeSelect } from "@/components/shared/pagination"; // client comps, URL-preserving
import { cn } from "@/lib/core/utils";
// Property:
import { PropertyCard, PropertyCardSkeleton, PropertySaveButton } from "@/components/property/property-card";
// PropertyCard data: { id, slug, title, price, originalPrice?, psf?, listingType, propertyType, tenure,
//   bedrooms, bathrooms, carParks, builtUp, address, images (JSON string), featured?, verification?, status?, areaName?, projectName? }
// It is a client component with built-in Save + Compare buttons. Grid: grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4
// Map (client island — import dynamically in a client wrapper with next/dynamic):
import type { MapMarker } from "@/components/map/map-view";
const MapView = dynamic(() => import("@/components/map/map-view"), { ssr: false, loading: () => <div className="h-[420px] animate-pulse rounded-lg bg-muted" /> });
// <MapView markers={[{lat,lng,label,price?,href?,kind?}]} center={[lng,lat]} zoom height className fitMarkers radiusKm radiusCenter />
// NOTE: MapView center prop is [longitude, latitude]. marker kinds: property | area | transit | education | shopping | healthcare | groceries | parks
// 3D (client islands — import dynamically with ssr:false):
const Building3D = dynamic(() => import("@/components/three/building-3d"), { ssr: false });
// <Building3D floors={30} name="..." unitsPerFloor={6} className height={420} onFloorSelect={(f)=>...} />
const House3D = dynamic(() => import("@/components/three/house-3d"), { ssr: false });
// <House3D name bedrooms />
// Charts: recharts is installed. Use shadcn chart wrapper or plain recharts (ResponsiveContainer + LineChart/BarChart/AreaChart).
// Bronze line color #A88B63, grid #E2E4E5, axes #5D666D. Wrap charts in a white rounded-lg border bg-card p-4.
```

UI primitives in `@/components/ui/*`: button, badge, card, input, label, select, checkbox, radio-group, slider, switch, tabs, table, dialog, sheet, dropdown-menu, accordion, tooltip, separator, skeleton, scroll-area, textarea, avatar, alert, alert-dialog, progress, breadcrumb, pagination, calendar, popover, command, sonner (toast via `import { toast } from "sonner"`).

next/image usage: `<Image src={url} alt={desc} fill sizes="..." className="object-cover" />` inside a relative container (all seeded image URLs are https and whitelisted).

## Route groups (already scaffolded)

- `src/app/(public)/layout.tsx` — header/footer wrapper. ALL public pages live here.
- `src/app/(auth)/layout.tsx` — split-screen auth layout (login/register pages only).
- `src/app/(account)/account/layout.tsx` — guarded (redirects to /login if unauthenticated) with sidebar.
- `src/app/(admin)/admin/layout.tsx` — guarded (ADMIN role) with AdminShell sidebar (client comp exists).

Dynamic page metadata pattern:

```tsx
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const item = await db.xxx.findUnique({ where: { slug } });
  if (!item) return { title: "Not found" };
  return { title: item.title, description: item.excerpt?.slice(0, 155), alternates: { canonical: `/blog/${item.slug}` } };
}
export default async function Page({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params;
  ...
  notFound(); // when missing
}
```
**Next.js 16: `params` and `searchParams` are Promises — always await them.**

## Data honesty labels

Transactions have `isSample: true` and MarketStatistic `source: "NAPIC (sample)"` — market-facing pages must display a small disclaimer: "Sample market data for demonstration — connect NAPIC/JPPH sources in Admin for live data." Loan rates are "indicative" with `lastVerified` + `sourceUrl` shown. Never present seeded data as live official data.

## Accounts (for testing flows)

- Admin: admin@propertyzentra.my / Admin123!
- Agent: sarah.lim@propertyzentra.my / Agent123!
- User: user@propertyzentra.my / User123!

## External workspaces

- `A:\rq-work` is the external planning, design, QA, and work-board folder. Use it for briefs, task boards, design notes, historical test scripts, and coordination files. Key files: `TASKBOARD.md` for work status, `PROJECT-FACTS.md` for old workspace facts, and brief files such as `QA-BRIEF.md` or `REALCASE-BRIEF.md`. Treat it as historical/context material, not as current source code unless the owner asks.
- `A:\rq-chat-test` is the external isolated chat/map testing folder. Use it for real browser/CDP test scripts, test logs, screenshots, and the copied database `chat-test.db`. It is for testing on the test server, not for production code or live data. The old rule was: use `http://127.0.0.1:3001` and `chat-test.db`; never touch `localhost:3000` live dev DB. Confirm current server/db details before use because this folder is outside the repository and may drift.
- Neither folder is part of this repository. Do not assume files there are current. Read only when the task needs briefs, historical QA evidence, or isolated test fixtures. Do not copy old brand names, old auth names, old paths, or stale decisions from those folders into the repository.
