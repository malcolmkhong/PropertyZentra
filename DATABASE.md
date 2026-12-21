# Database

Neon Postgres database via Prisma, schema in `prisma/schema.prisma`. `DATABASE_URL` is the pooled Neon URL; `DIRECT_URL` is the direct Neon URL used by Prisma CLI. The database was created with `prisma db push` and seeded on 2026-12-13.
Postgres is the only supported database (`@prisma/adapter-pg` with bounded pool and timeouts in
`src/lib/core/db.ts`):

- **Enums are plain `String` columns** with documented value sets enforced at app level.
- **Arrays/objects are JSON strings** parsed via `parseList` / `parseObj` (`@/lib/core/format`).
- `PaymentOrder.status` includes `PENDING | PAID | FAILED | CANCELLED | EXPIRED | REFUNDED`.
- `User` stores LPEPH verification snapshots (`licenseVerificationStatus`, `licenseVerifiedAt`,
  `licenseVerificationExpiresAt`, verified name/firm/photo) and notification preferences enforced
  by `src/lib/notifications/notify.ts`.
- Better Auth owns `Session`, `Account`, `Verification` rows; suspending an account or requesting
  account deletion revokes the user's sessions.

## Models

### Identity
- **User** — email (unique), password (bcrypt), name, phone, role `USER|AGENT|ADMIN`, bio,
  agency, license, notification flags. Relations: listings (as agent), saved properties/areas/
  searches/alerts, inquiries.

### Geography & stock
- **Area** — slug (unique), name, state, city, district, postcode, description, lat/lng, image,
  medianPrice, medianPsf, avgRentPsf, rentalYield, yoyGrowth, volume12m, and six amenity JSON
  columns (`transit/education/shopping/healthcare/groceries/parks` as `{name,distanceKm,type?}[]`).
- **Project** — slug, name, developer, type `CONDOMINIUM|APARTMENT|SERVICED_RESIDENCE|TOWNHOUSE`,
  tenure, area link, completionYear, totalUnits, blocks, floors (3D visualiser), maintenanceFee,
  facilities JSON, images JSON, lat/lng, medianPsf, priceFrom, status, verified.
- **Property** — slug, title, description, listingType `SALE|RENT`, propertyType (7 codes),
  price, originalPrice (price-reduction tracking), priceHistory JSON `[{price,date}]`, area +
  project links, address/postcode/city/state, lat/lng, bedrooms/bathrooms/carParks, builtUp,
  landArea, floor/totalFloors, tenure, furnish, condition, occupancy, facing, maintenanceFee,
  facilities JSON, images JSON, videoUrl, agent (User link) + denormalised agent contact fields,
  status `ACTIVE|PENDING|SOLD|RENTED|INACTIVE`, verification `VERIFIED|AGENT_SUBMITTED|UNVERIFIED`,
  source, featured, viewCount, postedAt, expiresAt.

### Market data
- **Transaction** — date, price, psf, size, propertyType, tenure, bedrooms, address,
  projectName, area + project links, state, source, verified, **isSample** (honest labelling).
- **MarketStatistic** — unique `(period, scope, scopeValue)`; period `YYYY-MM`, scope
  `NATIONAL|STATE|AREA|TYPE`; medianPrice, avgPrice, medianPsf, volume, yoyChange, source,
  verified.
- **RateRecord** — BNM OPR/SBR history with notes and source (feeds the home-loan page).

### Content
- **BlogPost** — slug, title, excerpt, content (markdown), cover, category (11 fixed),
  tags JSON, author, status `DRAFT|IN_REVIEW|APPROVED|SCHEDULED|PUBLISHED|ARCHIVED`,
  scheduledAt, **version** + `ArticleVersion` history (title/content/editedBy), seoTitle/
  seoDescription, readingMinutes, references JSON, relatedAreas/relatedProjects JSON, views,
  publishedAt.
- **NewsArticle** — slug, title, summary, content, publisher, sourceUrl (original reporting),
  cover, category `MARKET|POLICY|FINANCING|INFRASTRUCTURE|INDUSTRY|LEGAL`, **aiSummary** flag,
  relatedAreas/relatedCategories JSON, status `PENDING|PUBLISHED|ARCHIVED`, publishedAt,
  verifiedAt.

### User features
- **SavedProperty** / **SavedArea** — unique `(userId, targetId)` joins with notes (property).
- **SavedSearch** — name + JSON query snapshot + alertsEnabled.
- **PriceAlert** — property XOR area target, targetPrice, condition `BELOW|ABOVE`, active,
  lastNotifiedAt.

### Banking
- **Bank** — name, code (unique), website, blr, benchmark, description, lastVerified.
- **LoanProduct** — bank link, name, type `CONVENTIONAL|ISLAMIC`, rateFrom/rateTo, margin,
  maxTenure, min/max loan, lockInYears, fees/eligibility/features JSON, sourceUrl, lastVerified.

### AI backend
- **AiMemory / AiChatSummary / AiMemoryRevision** — centralized scoped memory facts (private by `scopeType`, `scopeId`, `assistant`, `namespace`; lifecycle fields include `status`, `expiresAt`, `deletedAt`, `supersededAt`, `supersededBy`, `lastUsedAt`, `useCount`), immutable per-memory revision snapshots (cascade with the fact), and rolling chat summaries.
- **KbDocument / KbChunk / KbChange** — approved role-isolated knowledge documents, chunks, and version/approval history.
- **AiDataConsent / AiMemoryEvent** — PDPA consent state and memory-specific audit events.
- **AiModelCatalogue / AiCustomProvider** — Cloudflare Workers AI model catalogue (pricing/capability metadata, assignments; managed at `/admin/ai/models`, separate from runtime model selection) and dynamic custom providers (`providerKey` unique, displayName, gatewayProviderPath, apiType `openai_compatible|anthropic_compatible`, encryptedApiKey, discoveryEndpoint, pricingEndpoint, isEnabled, syncStatus/lastSyncAt/lastSyncError; managed at `/admin/ai/providers`). Per-provider runtime configuration lives in Setting `aiProviderConfig` JSON (encrypted apiKey, baseUrl, selectedModel, modelsCache, connection status).
- **AnalyticsFact / AiDatasetSnapshot / AiJobLedger** — anonymized aggregates, governed dataset candidates, and durable background-job claims.
- **AiAgent** — key (primary key: news_research, blog_writer, …), name, type, description,
  instructions (system prompt), model, status `IDLE|RUNNING|PAUSED|ERROR`, costLimitUsd,
  tokensUsed, costUsd, runCount, successCount, failureCount, lastRunAt, lastError.
- **ResearchSource** — name (PK), type `GOVERNMENT|PORTAL|BANK|NEWS`, url, method
  `RSS|API|CRAWL|MANUAL`, accessLevel `PUBLIC|LICENSED|RESTRICTED`, status, notes, reliability,
  recordsCollected, lastCheckedAt, lastSyncAt.
- **Workflow** — name, description, trigger `MANUAL|SCHEDULE`, intervalMinutes, status, 
  requireApproval, timeoutMinutes, maxRetries, steps JSON `[{agentKey,params}]`,
  sourceNames JSON, lastRunAt, nextRunAt.
- **WorkflowRun** — workflow link, status `RUNNING|SUCCESS|FAILED|PARTIAL`, trigger, timings,
  itemsCreated, summary, error, logs JSON.
- **Approval** — type `PROPERTY|PROJECT|BLOG|NEWS|TRANSACTION|MARKET_DATA`, refId, title,
  summary, payload JSON, submittedBy, source `AI_AGENT|ADMIN`, status `PENDING|APPROVED|REJECTED`,
  notes, requestedAt, resolvedAt, resolvedBy.
- **SystemLog** — level `INFO|WARN|ERROR|AUDIT`, source, action, message, meta JSON.
- **Setting** — key/value store (siteName, heroImage, aiAutoPublish, listingExpiryDays, …).
- **Inquiry** — type `GENERAL|VIEWING|REPORT|AGENT_CONTACT`, contact fields, property link,
  status `NEW|IN_PROGRESS|RESOLVED`.

## Indexes

High-traffic query paths are indexed: `Property(status, listingType)`, `Property(propertyType, price)`,
`Property(areaId)`, `Property(featured, postedAt)`, `Transaction(areaId, date)`,
`Transaction(propertyType, date)`, `MarketStatistic(scope, scopeValue, period)` (plus a unique
constraint that doubles as an upsert key), `BlogPost(status, category)`, `NewsArticle(status, category, publishedAt)`,
`Workflow(status, nextRunAt)`, `SystemLog(level, createdAt)`, `User(role)`.

## Integrity rules

- `SavedProperty`/`SavedArea` enforce uniqueness at the DB level; API layer maps conflicts to 409.
- `ArticleVersion` cascades on post delete (version history never orphaned).
- `WorkflowRun` cascades on workflow delete.
- Referential links (area/project/agent) use Prisma relations with `onDelete: Cascade` only
  where child data is meaningless without the parent (user saves).

## Seeding

`bun prisma/seed.ts --yes` (idempotent — wipes and reseeds): 5 users, 16 areas, 20 projects,
54 properties (incl. 6 PENDING for the approval queue and 10 rentals), 176 sample transactions,
324 market statistics, 13 rate records, 10 banks / 13 products, 12 blog posts + versions,
13 news articles, 11 agents, 12 sources, 8 workflows, approvals (incl. 2 resolved history),
28 system logs, 15 settings, demo-user saves/alerts. See `docs/SEED-DATA.md`.
Without `--yes` the script only prints a warning — it erases everything, including settings and the AI provider setup.
The seed records every demo row in the `demoDataManifest` setting; Admin → Settings → Danger zone → **Remove demo data**
takes a backup and deletes exactly those rows (`src/lib/services/demo-data.ts`), keeping the admin login, settings, AI setup, areas and banks.
