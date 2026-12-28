# Architecture

```
┌────────────────────────── Browser ──────────────────────────┐
│  App Router pages (RSC + client islands)                     │
│  - (public)  header/footer layout, all discovery/content UI  │
│  - (account) guarded shell for user features                 │
│  - (admin)   AdminShell with role guard (ADMIN only)         │
│  - (auth)    split-screen login/register                     │
│  Client islands: filters, calculators, charts, TomTom maps, R3F │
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
        │            Prisma → Neon Postgres            │
        └───────▲─────────────────────────────────────┘
                │
┌───────────────┴───────────────────────────────────────┐
│  AI automation backend (server-only)                  │
│  - scheduler (self-hosted 60s loop or cron tick)       │
│  - engine: runWorkflow / runAgent                     │
│  - AI provider runtime (src/lib/ai/runtime.ts): LLM   │
│    + provider web search, or source RSS feeds         │
│  - output → Approval Center → publish → public pages  │
└───────────────────────────────────────────────────────┘
```

## Route groups

| Group | Layout | Guard |
| --- | --- | --- |
| `(public)` | SiteHeader + main + SiteFooter (sticky footer via flex column) | none |
| `(auth)` | split-screen brand panel | none |
| `(account)` | account sidebar | fresh session + `status === ACTIVE` required (suspended accounts redirect to `/login?error=ACCOUNT_SUSPENDED`) |
| `(agent)` | Agent shell | fresh session + `status === ACTIVE`; approved/verified checks enforced by API guards |
| `(admin)` | AdminShell sidebar (collapsible) | fresh `ADMIN` role + `status === ACTIVE` (redirects others) |

## Data flow rules

1. **Server components read the DB directly** for SEO-critical pages (listings, areas,
   projects, articles, market pages). `params`/`searchParams` are awaited (Next 16).
   Public routes stay dynamic but read through `src/lib/core/public-cache.ts` tagged caches
   (`cachedPublicQuery`), including detail companion sections and public property API reads, with
   `after()` for view counters, and root layouts use route-group `loading.tsx` boundaries; see
   `docs/PERFORMANCE.md`.
2. **Client interactions use API routes** (`/api/**`) — filters that mutate URL state use
   SSR round-trips; saves/alerts/inquiries/admin CRUD use JSON endpoints.
3. **AI output is approval-gated.** Copilots write `PENDING` records + `Approval` rows;
   admin approval applies real state transitions (publish, verify, activate). The chat assistants
   turn every write into a confirmation card (an `AI_ACTION` approval: PROPOSED → confirmed by the
   user, or PENDING for an admin) — see `docs/AI-ASSISTANTS.md`.
4. **JSON-in-string columns** (Postgres text columns) are parsed with `parseList`/`parseObj` helpers
   from `@/lib/core/format` — never `JSON.parse` ad hoc in components.
5. **Secret boundary** — admin settings APIs return masked placeholders only; real secret values
   never enter the admin browser. AI action secret arguments are AES-256-GCM encrypted before
   persistence and masked in approval API responses.
6. **Analytics boundary** — all PostHog capture and Vercel Speed Insights measurement go through
   `src/lib/analytics/`; both are off by default, start only after explicit visitor/account
   `WEB_ANALYTICS` consent, exclude private portals and auth/payment routes from pageviews, replay
   and speed events, and never send AI content to admin surfaces.

## Key modules

- `src/lib/auth/better.ts` / `server/session.ts` — canonical Better Auth runtime, Google OAuth, email/password sign-up and sign-in, Prisma adapter, Better Auth Infra `dash()` and `sentinel()` plugins and all server guards (`requireAdmin`, `requireAgent`, `requireVerifiedAgent`, `requireActiveUser`). `databaseHooks` creates default consent rows, copies Google avatar images and blocks suspended sessions. Runtime uses trusted proxy IP header, encrypted JWE session cookie cache and `/auth/error` for OAuth failures. `client.ts` and `client/use-session.ts` — browser auth client with `sentinelClient()` fingerprint/PoW protection plus the compatibility hook used by existing UI; `layout.tsx` publishes `BETTER_AUTH_IDENTIFY_URL` as the `better-auth-identify-url` meta tag. `google.ts` is the shared Google-provider capability check.
- `src/lib/services/license-verification.ts` — automatic LPEPH BIS verification for Firm, Member and Negotiator records. Parses the public search page, saves the minimal profile snapshot on `User`, copies the Negotiator photo to R2 when available, and writes audit rows. `requireVerifiedAgent()` guards agent writes, enquiries, leads, viewings, uploads, AI tools and API v1 keys; the public directory reads only verified, unexpired agents. Plan: `docs/LPEPH-VERIFICATION-PLAN.md`.
- `src/app/(auth)/` — login, registration and the OAuth failure page at `/auth/error`. The failure page turns Better Auth `error` / `error_description` query values into user-facing text and links back to `/login`.
- `src/lib/format.ts` — RM/psf/date formatting, AI credits / tokens / USD (`formatCredits`,
  `formatTokens`, `formatTokenCount`, `formatUsd`) + JSON parsers + label maps (shared everywhere).
  `src/lib/status-badges.ts` — badge classes per domain status (incl. `AI_ACTION_STATUS_BADGE`, the
  approval lifecycle shared by the Approval Center and the chat cards).
  **Time zone:** every date and time is Malaysia time (`APP_TIME_ZONE` = Asia/Kuala_Lumpur, fixed
  +08:00) on any server or browser — show dates with `formatDate` / `formatDateTime`, build
  `YYYY-MM-DD` values (CSV, `<input type="date">` defaults, month keys) with `malaysiaIsoDate`, and
  filter a calendar day with `malaysiaDayRange` (start / end instant). Never use `getHours()`,
  `toISOString().slice(0, 10)` or zone-less `toLocale*` for user-facing dates; a date-time typed by a
  user or the AI is Malaysia time (`…T15:00+08:00`). This includes AI tool output.
- `src/lib/media-rules.ts` — image upload limits, accepted types, WebP pipeline settings and
  `formatBytes` (DB-free, shared by browser and server); `src/lib/webp-client.ts` — browser WebP
  converter (`convertToWebp`, `webpFile`); `src/lib/media.ts` — server side (`saveWebpUpload`,
  `encodeWebpLikeClient`), used by both upload routes and the AI `media_upload` tool.
- DB-free rule modules next to a server-only service (client components may import them):
  `media-rules.ts` (above), `appointment-rules.ts` (requester cancel statuses and note, used by
  `services/appointments.ts` and the account viewings page).
- `src/components/map/map-view.tsx` — TomTom Maps SDK wrapper (style from Admin → Settings → Maps, markers, popups, radius circles, optional live traffic layers).
- `src/lib/map/tomtom/` — server-side TomTom access: `server.ts` (key + cache), `services.ts` (traffic flow, incidents, routing, place search), `sanitize.ts` (keeps the key out of proxied JSON).
- `src/components/three/building-3d.tsx` / `house-3d.tsx` — interactive 3D visualisers.
- `src/components/property/property-card.tsx` — shared card with save + compare actions.
- `src/lib/automation/` — `engine.ts` workflow runner (claim, retry, recovery, cross-instance active-run check), `copilots/` agent implementations, `research.ts` sources/feeds, `scheduler-gate.ts` timer gate, `scheduler.ts` stateless tick (see `src/lib/automation/CLAUDE.md`).
- `src/lib/core/validation.ts` + `src/lib/core/pipeline-status.ts` — central validation and status system. `validation.ts` owns `ValidationResult`/`PipelineStage`/`StageStatus`, the strict parsers, `ServiceError`, `serviceErrorBody`, `runPipeline`, `validateToolArgs` and the persisted `pipelineStatus` component store (Setting row, blocked from generic settings). `pipeline-status.ts` collects one `SystemStatusReport` from existing probes (AI diagnostic/incident, scheduler Worker header, workflow/job rows, storage/payment readers, background outcomes) for `/api/admin/ai/diagnostics`, `/admin/ai`, nav badge, incident banner, `/admin/workflows`, settings and `/api/health` dependencies. Status values are `ok | disabled | misconfigured | failing | unknown`; disabled/unknown are never shown as green.
- `src/lib/services/` — business rules shared by the API routes, AI tools and the scheduler (`market-data.ts` admin market-statistic and transaction writes, `agents.ts` agent lifecycle and applications, `blog.ts` scheduled publishing, `listings.ts`, `content.ts` (blog + news), `areas.ts`, `projects.ts`, `leads.ts`, `appointments.ts`, `enquiries.ts`, `workflows.ts`, `copilots.ts`, `sources.ts`, `settings.ts`, `profile.ts`, `alerts.ts`, `api-subscriptions.ts`, …). All service errors extend the central `ServiceError` and carry component/stage/code; routes map them only through `serviceErrorBody()` instead of local `instanceof` branches. Status flows are exported maps (`ENQUIRY_STATUS_FLOW`, `APPOINTMENT_STATUS_FLOW`, `AGENT_STATUS_FLOW`).
- `src/components/genui/blocks/source-list/` — citation chips presented only from `knowledge_search` results. It shows `[S1]` markers, title and version, and has a plain-text fallback.
- `src/features/consent/` — PDPA consent service for AI memory, AI usage analytics, internal processing, model training, cross-border processing, website analytics (including Vercel Speed Insights), session replay and AI content diagnostics. `/account/consent` lets the owner change consent; the anonymous analytics banner stores a first-party cookie; `/admin/data/consent` is read-only audit. All checks fail closed before migration.
- `src/lib/analytics/` — consent-gated PostHog gateway and Vercel Speed Insights event policy. `client.ts` lazy-loads `posthog-js` only after consent, disables autocapture/remote config, identifies with internal user id only, captures manual public pageviews and allowlisted events, masks/stops replay outside public routes and exposes `hasWebAnalyticsConsent()`. `observability.ts` sends metadata-only AI generation/tool spans for signed-in users with `AI_PRODUCT_ANALYSIS`, adds content only with `AI_CONTENT_DIAGNOSTICS` and never for admin roles, and emits consent-gated `credits_purchased` after payment commit without blocking webhooks. `speed-insights.ts` gates Vercel Speed Insights by `WEB_ANALYTICS`, public route and sanitized path; the root consent bridge mounts the Speed Insights component only after the first opt-in and drops events after withdrawal. `paths.ts`, `events.ts`, `redact.ts` and `policy.ts` enforce route, property, secret and consent rules. Empty `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` disables all PostHog capture.
- `src/lib/automation/cloud-retention.ts` — R2 archive key/envelope contracts shared with `src/features/archive/service.ts`; archive role mapping keeps MEMBER local, archives only INVESTOR/AGENT, and archive upload fails closed when encryption/R2 config is missing.
- `src/features/archive/` — encrypted R2 chat archive and retention. `service.ts` resolves personal/agency archive owner, stores encrypted `ChatArchive` objects, verifies checksum/envelope, and serves admin or owner-scoped restore; `retention.ts` runs the approved `CHAT_ARCHIVE_RETENTION` job from Settings `retentionChatHistoryDays` and `retentionChatArchiveDays` (default 90 each), archives INVESTOR/AGENT before source deletion, deletes MEMBER locally, and deletes R2 objects then marks old archives `EXPIRED` in bounded batches. Owner API lives at `/api/account/chat-archives`; admin API at `/api/admin/data/archive`.
- `docs/CRON-JOB-DECISIONS.md` — dynamic cron decision system. Every new feature is evaluated for scheduled execution. The AI recommends, owner approves, then code and schedules change. Approved jobs: `CHAT_ARCHIVE_RETENTION` daily at 03:00 Malaysia, `DATA_GOVERNANCE_RETENTION` daily at 03:30 Malaysia, and `AUTOMATION_SCHEDULER_TICK` every minute (Worker trigger enabled on Vercel Pro; in-process timer only on self-hosted production).
- `src/app/api/jobs/tick/route.ts` — protected Cloudflare Cron entry point. Requires Bearer `CRON_SECRET`; default mode enqueues approved daily recurring rows and claims due `AiJobLedger` rows in bounded batches through `src/features/jobs/registry.ts`; `?run=scheduler` runs one `runSchedulerTick()` pass and keeps workflow promises alive with `after()`.
- `src/instrumentation.ts` — starts the self-hosted in-process scheduler only when `scheduler-gate.ts` allows (`NODE_ENV=production` outside Vercel); Vercel Container instances never start timers.
- `src/features/memory/` — centralized memory services. One engine, isolated scopes (`MEMBER`, `INVESTOR`, `AGENT`, `AGENCY`, `ADMIN`, `VISITOR`). `read-memory.ts` owns core reads/writes, conflict-safe draft proposals, category TTLs, deletion tombstones with `deletedAt`, and `AiMemoryRevision` snapshots; `agency.ts` owns authoritative `AgencyMembership` resolution, admin-enabled sharing rules, `AgencyMemoryAudit` writes and admin sharing-rule mutations; `retrieval.ts` ranks active facts for the current message and packs core/relevant layers within the token budget, with optional read-only `lookupMemory()`; `feedback.ts` records retrieval and feedback audit metadata (ids/scores only) and lists member sources; `extraction.ts` and `consolidation.ts` run provider-neutral post-turn capture and ADD/UPDATE/MERGE/SUPERSEDE/NOOP decisions under a per-scope advisory lock, keeping active conflicts as superseded history with `supersededBy` and logging shadow-only activation decisions while auto-activation stays off; `metrics.ts` aggregates memory quality/retrieval/shadow/eval metrics and `evals.ts` runs the golden eval harness (`bun run eval:memory`). `permissions.ts` resolves scope from server-side membership data and denies cross-user/cross-role access. The model never calls memory writes as tools.
- `src/features/memory/admin.ts` — governance services for `/admin/data/memory`: masked list, reason-gated detail, screened edit/delete with `admin_explicit` provenance, revision snapshots and `AiMemoryEvent` audit rows. All database access fails closed before migration.
- `src/lib/ai/chat-memory-context.ts` — chat-to-memory bridge. Resolves write and read scopes from server account data only (agent chats read private plus membership-resolved agency scopes when admin sharing is enabled), retrieves query-aware memory lines, records usage and retrieval audit for facts placed in the prompt after the turn, and runs post-response consolidation from stored USER/ASSISTANT text; `chat-engine.ts` fences memory facts as an untrusted `memory` block and rolling summaries as a fenced `history` block (never system instructions). `chat-turn.ts` reads only when `AI_MEMORY` consent is active and fails soft when the table is absent; an absent memory table or feature flag never blocks chat.
- `src/lib/ai/policy/index.ts` — central authorization policy kernel. Resolves fresh account, assistant, actor role, enabled tools, LPEPH state, permission matrix and quota key; authorizes live tool calls and re-authorizes stored `AI_ACTION` approvals with canonical argument hashes.
- `src/lib/ai/prompt-safety.ts` — untrusted data boundary helpers. Normalizes and screens memory, attachment and tool-output text, and formats fenced `<<<UNTRUSTED_DATA>>>` blocks; trusted system prompts never embed those values.
- `src/lib/ai/chat-attachments.ts` — pure validation for structured chat attachments (count, safe file names, size budget within the message limit and strict injection screening).
- `src/features/knowledge-base/` — role-isolated KB retrieval. `search.ts` filters approved sources before ranking and returns citation-ready chunks. `admin-workflow.ts` imports draft documents, chunks text, publishes approvals and writes `KbChange` audit rows. `knowledge_search` is a registered read tool with `KB1` permission and a fail-soft executor; profiles must enable it explicitly. `/admin/data/knowledge` lists, imports and publishes documents.
- `src/lib/ai/discovery/` — Cloudflare Workers AI discovery adapter and `pricing-sync.ts` compatibility wrapper; `src/lib/ai/model-catalog.ts` is the canonical runtime model catalog over `AiModelCatalogue`. Provider sync (`/api/admin/ai/models {providerId}`), assistant model choices, Settings model lists, credit pricing and `/admin/ai/models` controls all read/write catalog state.
- `src/lib/ai/contracts/` — neutral protocol, gateway and runtime-configuration contracts; no runtime or vendor implementation imports.
- `src/lib/ai/runtime.ts` + `src/lib/ai/runtime-config.ts` — single server-only completion entry point (`runAiCompletion`), model sync (`syncAiModels`), connection probe (`testAiConnection`), usage ledger and readiness/routing config. Shared `checkAiReadiness()` runs before chat quota/message writes, copilot/workflow execution and `runAiCompletion`; setup failures stop before provider work without an ERROR usage-ledger row. `runAiCompletion` also fires non-blocking PostHog AI Observability metadata (no prompt/output unless content consent is active; admin content excluded). `readAiConfig(providerId?)` resolves the selected or named provider; `runtimeReady` fails closed when required provider fields are missing or, in gateway mode, the active gateway is unconfigured (native Workers AI uses explicit native-direct policy); async `withGatewayRoute` resolves the effective route from `egress.ts` and gateway route mappings. `src/lib/ai/egress.ts` records explicit gateway/direct/native-direct decisions and discovery gateway routing; `src/lib/ai/url-safety.ts` adds DNS checks and validated redirect-limited `safeFetch`; `src/lib/ai/error-taxonomy.ts` and `src/lib/ai/retry.ts` centralize error classification and bounded discovery retry; `src/lib/ai/diagnostics.ts` backs `/api/admin/ai/diagnostics`.
- `src/lib/ai/gateway/` — AI Gateway abstraction: `GatewayAdapter` contract (`isConfigured`, `configProblem`, `resolve`), registry (`AI_GATEWAY_ID`, default `cloudflare`; `registerGateway` for future adapters), and the Cloudflare adapter that owns its env keys, base URL normalization, protocol prefix, `providerPath` composition and `cf-aig-authorization`. Gateway-specific provider paths live in `AiGatewayRoute` through `src/lib/services/ai-gateway-routes.ts`; legacy `AiCustomProvider.gatewayProviderPath` is retained empty-only for the compatibility window and is not read by runtime. Wire adapters in `src/lib/ai/adapters/` are gateway-agnostic and consume neutral contracts plus `baseUrl`, `chatPath` and merged `headers`; the native `cloudflare-workers-ai` adapter is selected only by the explicit native protocol preset. Production routes completion through the active gateway except native-direct providers and fails closed when the active gateway is unconfigured; `AI_RUNTIME_MODE=dev-direct` is limited to non-production. `src/lib/ai/errors.ts` redacts URLs and credentials from AI errors, and `src/lib/ai/url-safety.ts` validates public HTTPS URLs with DNS and bounded redirects through `safeFetch`.
- `src/lib/ai/providers/` — client-safe static presets/model metadata/pricing/provider strategies plus server-only `custom.ts` (`AiCustomProvider` metadata CRUD, validation, `customProviderPresetFrom`) and `secret-box.ts` (AES-256-GCM credential encryption via `PROVIDER_KEY_ENCRYPTION_SECRET`). `src/lib/ai/model-catalog.ts` owns `AiModelCatalogue`: discovery sync upserts discovered rows while preserving admin controls (`isEnabled`, availability/role/defaults), static preset `knownModels` seed missing rows, and runtime model lists, assistant choices, pricing tiers and direct execution read catalog enablement/availability. `src/lib/ai/provider-config.ts` stores per-provider base URL, selected model, cache and connection state in normalized `AiProviderConfig` rows and credentials in `AiProviderCredential`; `src/lib/ai/platform-selection.ts` stores the selected provider in `AiProviderSelection`; provider mutations serialize transactionally through `src/lib/ai/provider-config-lock.ts`. Admin → AI & Automation → AI Providers (`/admin/ai/providers`) manages dynamic providers and gateway route mappings; Settings → AI provider selects the platform provider/model and runs `/api/admin/ai/models` (`{ providerId }`) and `/api/admin/ai/test`.
- `src/lib/ai/assistants/` — the three chat assistants (Console / Agent / PropertyZentra): contract
  `types.ts` (client-safe), routing + Auto `routing.ts`, profiles (`defaults.ts`, `profiles.ts`,
  `store.ts`), `models.ts`, `billing.ts`, card lifecycle `actions.ts`; engine around them in
  `src/lib/ai/chat-*.ts` (`chat-turn.ts` per request, `chat-engine.ts` tool loop), policy kernel in
  `src/lib/ai/policy/`, gate in `src/lib/ai/tools/gate.ts`. Stored actions and confirmed cards
  revalidate fresh policy and argument hashes in `action-runner.ts` before executing through
  `executeAuthorizedTool`. Wire adapters in `src/lib/ai/adapters/` share `adapterMessages()`
  normalization. Credit prices: `src/lib/credits.ts` + `src/lib/ai/providers/credit-pricing.ts`.
  See `docs/AI-ASSISTANTS.md` and `.claude/CLAUDE.md`.
- `src/components/chat/` — AI assistant dock on the prompt-kit kit (one root mount, one window per
  assistant). `ai-dock-loader.tsx` is the root-layout mount: it renders the launcher and lazily
  imports `ai-dock.tsx` on first open so chat chunks stay out of public initial JS. Streamed
  progress, thinking process, cards and kit wiring audit in `docs/AI-CHAT-UI.md`.
- `src/lib/core/public-cache.ts` — public read cache boundary: encodes `Date` values into
  `unstable_cache`, exposes tagged invalidation (`PUBLIC_CACHE_TAGS`) used by write services;
  details and tag writers in `docs/PERFORMANCE.md`.
- GenUI (`docs/AI-GENUI.md`): `src/lib/genui/` (contract `types.ts`, React-free `registry.ts`,
  pipeline `present.ts`, `ChatBlock` store, interactions, legacy adapter, prompt section) and
  `src/components/genui/` (renderer, lazy `views.ts`, one folder per component under `blocks/<id>/`
  with a pure `spec.ts` and a client `view.tsx`). Views wrap the site's own components (moved to
  `src/components/finance/`, `src/components/property/compare/`, `src/components/public/area-table.tsx`
  so pages and the chat share them). Interactions: `/api/ai/chat/blocks/[id]` (+ `/events`).
  A fixed bottom bar registers its height with `useDockBottomOffset` (`src/hooks/use-dock-bottom-offset.ts`,
  CSS variable `--dock-bottom-offset`) so the dock launcher stays above it.

## Code organisation

- **File size limit:** no source file over 500 lines — enforced by ESLint `max-lines` (error) for
  `src/**` and `prisma/**`; `src/components/ui/**` (copied shadcn / prompt-kit kit) is exempt.
- **Screens:** a large client component is a folder — `_components/<name>/index.tsx` (state +
  layout, same export name) with siblings such as `<x>-table.tsx`, `<x>-toolbar.tsx`,
  `<x>-form-dialog.tsx`, `<x>-delete-dialog.tsx` and `<x>-types.ts`. Consumers import the folder.
- **Shared UI:** form fields, pagers, filter selects, confirm dialogs, `apiJson`, badge maps and list
  hooks live in `src/components/{admin,shared}/`, `src/hooks/` and `src/lib/` — see
  `docs/SHARED-UI.md` before adding a helper to a screen folder.
- **Pages:** `page.tsx` stays thin (metadata, data loading, composition); sections live in the
  route's `_components/` folder and stay server components unless they need the browser.
- **Logic:** business rules in `src/lib/services/`, AI tools by category in
  `src/lib/ai/tools/executors/`, provider registry in `src/lib/ai/providers/`, wire adapters in
  `src/lib/ai/adapters/`. Seed data: `prisma/seed.ts` (entry) + `prisma/seed/` (one file per domain).
- **Server helpers:** central parsers (`isBlank`, `parseChoice`, `parseIntInRange`, `parseNumberInRange`, `parseFlag`, `parseNameList`, `validateToolArgs`), `ServiceError`, `serviceErrorBody`, `runPipeline` and stage status types in `src/lib/core/validation.ts`; `service-utils.ts` is only a legacy re-export plus `actorMeta`. Domain allow-lists and slug/field helpers stay in `src/lib/property/server/listing-fields.ts`; `readPagination` in `src/lib/core/pagination.ts`; audit rows through `auditLog` (`src/lib/core/audit.ts`). A route and the AI tool doing the same write call one service (e.g. `services/api-keys.ts`, `services/market-data.ts`).

## Concurrency & safety

- Workflow runs are deduplicated via a global in-flight set (`globalThis`).
- Chat blocks (`ChatBlock`) have one writer for props (turn, run or approval) and the user for
  state only; every update is conditional on `rev` (a conflict is detected, never overwritten).
- Scheduler failures are logged, never fatal (`catch` at every boundary).
- Admin mutations write `AUDIT` rows to `SystemLog`.
- The Prisma client is a singleton (`src/lib/db.ts`).
