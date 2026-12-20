# PropertyZentra — Malaysian Subsale Property Intelligence Platform

A production-ready, multi-page platform for Malaysian **subsale** (existing/resale) property:
listings with transacted-price context, area research, building profiles, market analytics,
home-loan and banking tools, investment calculators, a knowledge hub, and a real AI research
backend that runs behind the scenes.

## Quick start

```bash
bun install                # install dependencies
cp .env.example .env       # configure DATABASE_URL, DIRECT_URL, BETTER_AUTH_SECRET
bun run db:push            # create/update the Neon Postgres schema
bun prisma/seed.ts --yes         # seed areas, projects, listings, market data, content, AI config
bun run dev                # start on http://localhost:3000
```

### Demo accounts (seeded)

| Role  | Email                  | Password    |
| ----- | ---------------------- | ----------- |
| ADMIN | admin@propertyzentra.my       | Admin123!   |
| AGENT | sarah.lim@propertyzentra.my   | Agent123!   |
| USER  | user@propertyzentra.my        | User123!    |

Public browsing needs no account. Registration only gates personal features
(saved properties, saved searches, price alerts, saved areas).

If the database was seeded before the current demo credentials, repair the three Better Auth
login accounts without erasing data:

```bash
bun run db:demo-accounts
```

## Pages & routes

**Public**

| Route | Purpose |
| --- | --- |
| `/` | Homepage — hero search, featured/recent/reduced listings, areas, market snapshot, projects, news, blog |
| `/properties` | Property discovery — advanced filters, sort, grid/list views, pagination, compare, save |
| `/property/[slug]` | Property details — gallery, agent contact, 3D view, map, price intelligence, mortgage estimate |
| `/compare` | Side-by-side comparison of up to 3 properties |
| `/areas`, `/areas/[slug]` | Area discovery with grey-and-white vector maps, amenities, trends, transactions |
| `/projects`, `/projects/[slug]` | Building directory + profiles with interactive 3D visualisation |
| `/market-intelligence` | National/state/area/type analytics, transaction records, CSV report download |
| `/home-loan` | Loan calculator, DSR eligibility, stamp duty & legal fees, scenarios, financing guides |
| `/banking` | Malaysian bank home-loan product comparison (conventional + Islamic) |
| `/investment` | Rental yield, cash flow, capital appreciation, buy-vs-rent calculators |
| `/news`, `/news/[slug]` | Property news with publisher attribution and AI-summary labelling |
| `/blog`, `/blog/[slug]` | Knowledge hub with markdown articles, TOC, references, version history |
| `/about-us`, `/contact-us` | Organisation info; contact + viewing + report forms |

**User** — `/login`, `/register`, `/account`, `/account/saved-properties`,
`/account/saved-searches`, `/account/alerts`

**Admin (role-guarded)** — `/admin` dashboard, `/admin/properties`, `/admin/projects`,
`/admin/areas`, `/admin/transactions`, `/admin/market-data`, `/admin/blog`, `/admin/news`,
`/admin/ai-agents`, `/admin/sources`, `/admin/workflows`, `/admin/approvals`, `/admin/logs`,
`/admin/settings`

## Feature highlights

- **Real AI backend.** Eleven specialised agents execute genuine research via web search +
  LLM analysis. Output (news drafts, article drafts, research digests) lands in the Approval
  Center; nothing publishes silently. A scheduler runs due workflows every minute
  (`src/instrumentation.ts`), and every run is journalled to `WorkflowRun` + `SystemLog`.
- **Honest data.** Seeded transactions/market statistics carry `isSample` flags and visible
  "sample data" disclaimers; bank rates are marked indicative with `lastVerified` + official
  source links. Restricted portals are research targets only — never crawled.
- **TomTom vector maps.** One renderer everywhere via the TomTom Maps SDK: standard styles
  from light to dark to satellite, amenity markers, radius circles, price pins and live
  traffic layers. The API key never reaches the browser.
- **Interactive 3D.** React Three Fiber building visualiser with floor selection, drag-rotate
  and zoom, clearly labelled as illustrative models.
- **Correct financial math.** Amortisation, DSR, stamp-duty tiers and yield formulas are
  unit-checked; every calculator states its assumptions.

## Documentation

| File | Contents |
| --- | --- |
| `TECH_STACK.md` | Technology choices and rationale |
| `ARCHITECTURE.md` | System structure and data flow |
| `DATABASE.md` | Schema, models and relationships |
| `API.md` | Endpoint contracts |
| `.claude/CLAUDE.md` | Agent roles and responsibilities |
| `AUTOMATION.md` | Workflow engine and scheduler |
| `DATA_SOURCES.md` | Research sources and access conditions |
| `SEO_GEO_AEO.md` | Search optimisation strategy |
| `DEPLOYMENT.md` | Production deployment |
| `SECURITY.md` | Security model and permissions |
| `TESTING.md` | Verification procedures |

## Scripts

```bash
bun run dev        # development server (port 3000)
bun run lint       # eslint
bun run db:push    # push prisma schema
bun run db:generate# regenerate prisma client
bun prisma/seed.ts --yes # reseed demo content
bun run db:demo-accounts # upsert the three demo Better Auth accounts without erasing data
```

## Data disclaimer

Transaction records and market statistics in the seeded database are **sample records**
derived from public market-report figures, clearly labelled in the UI and flagged
(`isSample`) in the database. Connect official NAPIC/JPPH sources via
**Admin → Research Sources** to operate on live data. Bank rates are indicative — verify
with each bank before making decisions.

## Repository

PropertyZentra — Property for everyone
