# Code quality sweep

Naming, duplicate, unused-code and dead-code pass. Each partition keeps its own section.

## Server partition (`src/lib/**`, `src/app/api/**`, `prisma/**`, dependencies)

### Consolidated (duplicates → one shared piece)

| Duplicate | Shared replacement |
|---|---|
| `num` / `int` / `str` in 7 admin routes + `vNum` / `vInt` / `vStr` in the AI executors + `listing-fields.num/int/str` | `numberOrNull`, `intOrNull`, `textOrNull` (`lib/listing-fields.ts`); `optionalText` (service-utils) and `optText` (services/content) folded into `textOrNull` |
| `slugify` copies (areas ×2, projects routes, copilots research, `contentSlug`'s own rule) | `slugify` (`lib/format.ts`); `contentSlug` = `slugify(s) \|\| fallback` |
| Unique-slug loops (`uniqueAreaSlug`, `uniqueProjectSlug` in routes, `uniqueSlug` in AI listings + copilots research, `uniqueContentSlug`, `uniquePropertySlug`) | `uniqueSlug(base, fallback, isTaken)` + `unique{Property,Project,Area}Slug` (listing-fields), `uniqueContentSlug` built on it |
| Area amenity parsing ×3 (two routes + AI tool) and the 6-column create / update blocks | `parseAmenityList` + `amenityColumns(source, "create" \| "update")` (listing-fields) |
| Market-data scopes ×5, `isValidPeriod` / `STAT_PERIOD` ×3, `"NAPIC (sample)"` ×6 | `MARKET_STAT_SCOPES`, `isMarketPeriod`, `DEFAULT_MARKET_DATA_SOURCE` (listing-fields) |
| Approval status / type lists | `APPROVAL_STATUSES`, `APPROVAL_TYPES` (`lib/approvals.ts`) |
| Page / pageSize parsing in 13 list routes | `readPagination(searchParams, { defaultPageSize, maxPageSize })` (new `lib/pagination.ts`) |
| Local `audit()` helpers (6 routes), ~20 raw `systemLog.create({ level: "AUDIT" … })` blocks, executors' `adminAudit` and `auditAi` | `auditLog` (`lib/audit.ts`, source union gained `"ai_chat"`); executors keep `auditAdmin` / `auditAi` as thin wrappers |
| API key issue / revoke rules in `api/admin/api-keys` routes and the `api_key_create` / `api_key_revoke` AI tools | new `lib/services/api-keys.ts` (`createApiKey`, `revokeApiKey`) |
| 11 identical per-service error classes (`ListingError`, `LeadError`, `ContentError`, `CreditAdjustError` …) | all `extends ServiceError` (names kept for the routes' `instanceof` checks) |
| `toStringArray` (services/content) + `vList` (executors) + project routes' array mapping | `toStringList` (`services/service-utils.ts`) |
| `vChoice` (executors) = `parseChoice` (service-utils) | `parseChoice` |
| `fmtRM` (executors) = `formatRM` (format.ts) | `formatRM` |
| Credit ledger write duplicated in `payments.fulfillOrder` | `applyCreditEventInTransaction(tx, event)` (`lib/credits.ts`), used by `applyCreditEvent` and `fulfillOrder` |
| `e instanceof Error ? e.message : "…"` (~47 server sites) | `errorMessage(e, "…")` (`lib/api-client.ts`) |

### Renamed

- Executor argument helpers: `str/num/bool(args, key)` → `argText/argNumber/argFlag`; `vBool` → `toFlag`; `vEnum` → `toEnumCode`.
- `credits.formatRM(sen)` → `formatSignedSen` (clashed with `format.formatRM(ringgit)`; built on the client-side `format.formatSen`, adds the "-RM" sign for ledger movements).
- Route aliases `ALLOWED_TYPES` / `ALLOWED_STATUS` → `ALLOWED_PROJECT_TYPES` / `ALLOWED_PROJECT_STATUS`; blog / news `[id]` routes' local `slugify` / `uniqueSlug` / `STATUSES` / `CATEGORIES` aliases removed (they shadowed the shared names).
- ~95 cryptic locals in lib, routes and seeds, e.g. `rt` → `runtime`, `cfg` → `config` / `aiConfig`, `wf` → `workflow`, `r` → `result` / `refresh` / `adjustment` / `change`, `p` → `listing` / `property` / `project` / `post`, `t` (timers) → `abortTimer`, `b` / `e` (provider error bodies) → `errorBody` / `errorField`, `g` → `globalState`, `u` → `user` / `sessionUser`, `trig` → `requestedTrigger`, `ag` → `agentAt`, `fmtBytes` → `formatBytes`.

### Removed (unused — verified with a repo-wide search)

- `@auth/prisma-adapter` dependency (`bun remove`; its postinstall `prisma generate` hit EPERM because the running dev server holds the query engine — the generated client is unchanged and still valid).
- Dead exports: `classifyProviderErrorMessage` (model-discovery), `CATALOG_DOMAINS`, `AI_AUX_SETTING_KEYS`, `MAP_AUX_SETTING_KEYS`, `gateFailureText`, `gateLabels`, `hasAny` (permissions), `requireAnyUser` (session); unused re-exports in `lib/ai/permissions.ts` (`readMatrix` made private); unused imports (`NextRequest` in copilots route, `labelize` in gate, `db` in several routes).
- No-op `run()` / `try … catch (e) { if (e instanceof XError) throw new Error(e.message) }` wrappers in 5 executor files (the gate already reports `e.message` for any `Error`).
- `services/content.toStringArray`, `service-utils.optionalText`, executors `adminAudit`, `vChoice`, `vList`, `vStr`, `vNum`, `vInt`, `fmtRM`, `system.parseScopes`.

### Fixed

- `lib/credits.ts` `usdToSen`: "row possibly null" type error (reads the configured rate once).

### Behaviour changes (all deliberate, all small)

1. Audit rows: the converted writes go through `auditLog`, which never throws — a failed audit insert no longer turns an already-saved admin change into a 500.
2. `POST /api/admin/api-keys` now validates scope names against the v1 registry (unknown scope → 400) and accepts a comma-separated string; issuing and revoking keys from the admin page now writes `api_key_create` / `api_key_revoke` AUDIT rows (before: console log only). `DELETE /api/admin/api-keys/[id]` also accepts a key prefix. The AI tools' audit rows moved from source `ai_chat` (meta `via: "ai_assistant"`) to source `admin` with `adminId`, `by`, `via: "ai_chat"` — the same shape as every other service.
3. AI area / project / market writes log via `auditAdmin` — their AUDIT meta now also carries `adminId` and `by`.
4. Blog / news slugs from titles use the shared `slugify`: accented letters are now kept as their base letter instead of being dropped ("Café" → `cafe`; the combining-mark fix in `format.ts` was made by the UI sweep). Copilot research drafts: slugs capped at 80 chars (was 70) and an empty title falls back to `news` / `post` (was `entry-<timestamp>`; the old loop produced `-2`, `-3` for empty titles).
5. `textOrNull` instead of `optText` for blog / news optional texts: a non-string truthy value (number / boolean) is stored as text instead of `null` — only reachable with malformed JSON.
6. Project create / update routes accept `facilities` / `images` as a comma-separated string as well as an array (same as the AI tools).
7. List routes that used `Number(…)` for `page` now use `parseInt` (a fractional page such as `2.5` reads as page 2 instead of producing a fractional offset).
8. `fulfillOrder`: a missing order user now throws "User not found" (was "Order user not found"); the purchase note is capped at 300 chars like every other ledger note.
9. `GET /api/account/credits` also returns `packages: [{ creditsSen, priceSen }]` from the `creditsPackagesSen` setting (new `readCreditPackages` in `lib/credits.ts`, also used by the POST pricing), so the account page can show the admin-edited packages instead of a hard-coded copy.

### Verified

- `bunx tsc --noEmit -p .` and the `--noUnusedLocals --noUnusedParameters` run: no errors in the server partition (credits.ts error gone).
- `bunx eslint src/lib src/app/api src/proxy.ts src/instrumentation.ts prisma`: clean. No file over 500 lines.
- Script against a copy of `db/custom.db` (deleted afterwards): parsers, pagination, amenity columns, unique slugs (area / project / property / blog incl. excludeId), `createBlogPost`, `createApiKey` (all refusals with statuses, scope validation / dedup, audit row), `revokeApiKey` (prefix, idempotent, 404), credit adjust errors, `applyCreditEvent`, `fulfillOrder` (grant + ledger + idempotent), `updateEnquiry` agent assignment, `createWorkflow` / `updateWorkflow` — all pass.
- Dev server: public `/api/blog`, `/api/news`, `/api/properties` answer 200; admin routes compile (401 without a session).

### Found, not changed (needs a decision)

1. (Resolved by the UI sweep) `slugify` in `lib/format.ts` now strips combining marks after NFKD.
2. *(Done)* Blog / news update logic lives in `services/content.ts` (`updateBlogPost` / `setBlogStatus`, `updateNewsArticle` / `setNewsStatus` + `check…` twins); `PATCH /api/admin/{blog,news}/[id]` and the AI `blog_update` / `news_update` / publish / archive tools call it. Optional fields such as `cover` can be cleared from both.
3. *(Done)* Area and project create / update rules live in `services/areas.ts` / `services/projects.ts`, used by the admin routes and the AI tools. The stricter rules won: everyday words via `parseChoice`, case-insensitive duplicate name (area name + state, project name + developer) → 409, unknown values refused with the list.
4. ~45 short block-scoped `v` variables in route `if ("field" in body) { const v = … }` blocks and loop indices (`i`, `m`) were left; `sp` (searchParams) and `q` (query text) kept as the established route convention.
5. Several exports are only used inside their own module (e.g. `testAiConnection`, `ipay88RequestSignature`, `WORKFLOW_TRIGGERS`, `SOURCE_*` lists, `ALLOWED_*` listing lists); left exported as the modules' public rule lists.
6. Client mirrors of server lists (`STATUSES` in blog-types / news-manager) remain — client components cannot import the DB-backed service modules; moving the lists to a DB-free module would let both sides share them.

## UI partition (`src/app/**` pages / layouts / `_components`, `src/components/**` except `ui/**`, `src/hooks/**`, `lib/format.ts`, `lib/api-client.ts`, `lib/status-badges.ts`, `lib/chat-i18n.ts`)

Swept by the coordinator plus three workers (public + auth + map / three / layout; admin data screens; admin ops screens). About 250 files touched.

### Consolidated

| Duplicate | Shared replacement |
|---|---|
| ≈38 toast-and-return `fetch` flows (api-keys, admin enquiries / users / agents, agent appointments / enquiries / leads / listings / profile / listing-form, account alerts / saved searches / saved properties / enquiries / viewings / profile / agent application, `property-card`, `notifications-panel`, settings `danger-zone`, property `agent-card`) | `apiJson(url, init, "same text")` in `try/catch`; new `apiErrorMessage(e, networkText)` keeps the separate "Network error — please try again." texts. Listing photo / hero uploads keep `fetch` (FormData). |
| Blog and news managers' list / filter / debounce / patch / delete / editor-slug / save flow | `useContentManager` (`hooks/use-content-manager.ts`) |
| Status pill tab bars ×6 (agent listings / enquiries / viewings, admin enquiries / users / agents) | `StatusTabs` (`components/shared/status-tabs.tsx`) |
| Enquiry status buttons + staff conversation (agent inbox, admin enquiries) | `EnquiryStatusActions`, `EnquiryThread` (`components/shared/enquiry-thread.tsx`) |
| Local `rm(sen)` ×3 (ai-dock, admin credits, account credits) | `formatSen` |
| `x != null ? String(x) : ""` ×29, split / trim / filter ×12, period labels ×6 (`MONTHS` + `periodLabel` …) | `toInputText`, `splitList`, `formatPeriod` (`lib/format.ts`) |
| AI pipeline step list ×4, copilot status badge ×2 | `AI_PIPELINE_STEPS` (page-guide), `COPILOT_STATUS_BADGE` |
| `"propertyzentra:compare"` / 3 ×4 | `COMPARE_KEY`, `MAX_COMPARE` (property-card) |
| Payment setting key list ×2 (settings-editor, payments-section) | `PAYMENT_SETTING_KEYS` (payments-section) |
| `ChatStrings` type ×2, `CHAT_STRINGS[language]` next to `t` | one widened `ChatStrings` in `chat-i18n.ts`; components use `t` |
| Agent listing-form `labelize` copy, `"none"` sentinel, JSON list parse ×3 | `labelize`, `NO_SELECTION`, `parseList` |
| Account overview card mapping | `toPropertyCardData` |
| Public site: slider, transaction table, trend chart, chart tooltip style ×8, axis formatter ×5, category chips, search-param readers ×6, map card / legend / marker colours / amenity markers, filter keys ×4, PropertyCard mappers ×4 | `components/public/*`, `components/map/*`, `properties/_components/filter-keys.ts` (see SHARED-UI.md) |
| Admin: area select ×3, moderation count queries ×2 (layout + dashboard), active-link check ×3, debounce effect (credits), status / type label lists | `AreaSelect`, `getModerationCounts()` (React `cache`), `isLinkActive`, `useDebouncedValue`, local constants |
| Admin ops: workflow agent / source toggles, copilot list merge ×2, logs security cards ×4, source URL encode ×2 | `toggleInList`, `replaceAgent`, `SecurityCard`, `sourceSegment` |

### Renames (several hundred; examples)

`rm`→`formatSen`, `caps`→`capabilities`, `tl`→`toolCall`, `dir`→`edge` / `direction`, `extractPropertyCards`→`firstPropertyCard` (returns one card), `q`→`search`, `set`→`setField`, `TABS`→`LEAD_STATUSES` (leads), `action`→`updateUser` / `updateAgent`, `Row`→`UserRow` / `AgentRow`, `scroll_to`→`scrollToSection`, `syncValue` (removed), `hiddenCaps`→`hiddenCapabilityCounts`, `window` (shadowed the global in pagination)→`neighbourCount`, `PkgRow`→`PackageRow`, `TxRow`→`TransactionRow`, `firstMsg`→`lastLogMessage` (it is the last line), `suspendedAccounts`→`nonActiveAccounts`, `lastFailed`→`lastSignInEvent`, `SELECT_KEYS`→`SELECT_PRESETS`, `verifyRow`→`approveListing`, map-view `m` (shadowed twice)→`loadedMap` / `marker`, single-letter row / map variables (`a`, `e`, `l`, `p`, `s`, `t`, `u`, `o`, `r`, `v`, `k`, `n`, `d`, `x`) → domain names. `t` kept for the chat i18n object; `i` / `n` kept in `loan-math.ts` (formula names); DB fields, API JSON fields, URL params and setting keys unchanged.

### Removed

Unused imports (`ChevronDown`, `MessageSquare`, `MapPin`, `Building2`, `formatRM` ×3, `SheetTrigger` ×2, `Link` in sitemap, `MAIN_NAV`, `THREE`); unused `PropertySaveButton`, `MAIN_NAV`, `AreaCardSkeleton`, `ProjectCardSkeleton`, `PropertyWithRefs`, map-view `onMarkerClick`, building-3d `floors`, hero-image `sourceType`; never-used props `triggerOnly` (new-alert-dialog), `language` (chat-scroll), `responseNote` param (appointments, never passed); `syncValue` (settings-editor); always-true `showKeySection` (ai-provider-section); unreachable `aiAutoPublish` in `SWITCH_KEYS`; unused re-exports / exports (`ApprovalRow`, `AgentRow`, `RunRow`, `WorkflowRow`, `LogRow`, `SourceRow`, `GuideEntry`, `ResizeDirection`, `ListingsChartData`, `slugifyHeading`); dead `mounted`-ref effects in sources / workflows managers.

### Behaviour changes (bug fixes)

1. **AI dock attach button** passed `onFilesSelected` to the kit's `FileUpload`, whose prop is `onFilesAdded` — choosing or dropping a file threw. Now `onFilesAdded` + `multiple={false}`; verified in the browser ("Attached: notes.txt").
2. **Collapsed sidebars** (agent and admin shells) ignored `exact`, so Dashboard was highlighted on every page; one `isLinkActive` helper now.
3. **Saved-search chips:** tenure `MALAY_RESERVED` showed "Malay_reserved", now "Malay Reserved" (`TENURE_LABELS`).
4. **Admin credits total card** showed the total of the search result; now the all-accounts total.
5. **Workflow presets:** "Monthly (43200 min)" removed — the client and server both cap intervals at 10080, so it always failed.
6. **`slugify`** now strips combining accents after NFKD ("Café Été" → `cafe-ete`, was `cafe-e-te`); ASCII slugs unchanged.
7. **Network failures** in the converted fetch flows now show the screen's own error text instead of an unhandled rejection (busy flags no longer stick).
8. **Leads status select:** `SelectContent` was nested inside `SelectTrigger`; moved out (same look).
9. **Account credits packages** now follow the `creditsPackagesSen` setting (see "Found" 1).
10. Areas / projects pages take the first value of a repeated URL param (was ignored); `formatPeriod` returns malformed periods unchanged.

Type errors fixed: `payments-section.tsx` (string vs number — `Number(row.price) > 0`, same runtime result), `ai-dock.tsx` ×2 (widened `ChatStrings`; `onFilesAdded`), `assistant-message.tsx` / `chat-scroll.tsx` (`MessageAvatar` only takes a string fallback — new `AssistantAvatar` with the same size, kit untouched).

### Found, not changed (needs a decision)

1. *(Resolved)* The account credits page used hard-coded packages while the server priced orders from `creditsPackagesSen`. sweep-server now returns `packages` from `GET /api/account/credits`; the page renders them (names by position, "x% bonus" computed), shows "No top-up packages are available right now." when the list is empty, and keeps the default list only while loading. With the default setting the cards are text-identical to before.
2. *(Done)* **API keys revoke / cancel subscription** use two `ConfirmDialog`s (spinner while working) instead of `window.confirm`.
3. *(Done)* **Agent viewings:** Confirm / Decline / Complete / Cancel open a dialog with an optional note to the requester (max 1000); a status change without a note keeps the earlier note. The requester sees the agent's note on `/account/viewings`, also on a viewing the agent cancelled.
4. *(Done)* **Listing photos**, the settings hero upload and the AI `media_upload` tool share one WebP pipeline: `lib/media-rules.ts` (limits, pipeline, `formatBytes`), `lib/webp-client.ts` (browser), `lib/media.ts` `saveWebpUpload` (server). Photos upload in batches of 6, so 7–12 photos work.
5. **Agent dashboard** viewing badges use `ENQUIRY_STATUS_BADGE` (+ SCHEDULED override), as noted in SHARED-UI.md.
6. *(Done)* **Blog markdown TOC:** markdown is parsed once; unique heading ids (`-2`, `-3`) are the same in the TOC and on the rendered `h2`; formatted heading text is plain text.
7. *(Done)* **Market intelligence** change compares with the same month one year earlier ("—" when that month is missing).
8. **Danger zone** says "No demo data left" while the summary is still loading or failed.
9. Logs page sends `meta` per row that the viewer never shows. *(Done: the hero field no longer accepts BMP — browser and server use the same accepted list.)*
10. `robots.ts` / `sitemap.ts` duplicate `resolveBase()` (belongs in `src/lib`).
11. Public contact-form, register-form and save-area-button keep raw `fetch` with status-specific texts (could use `apiJson` + `apiErrorMessage`).
12. *(Done)* `lib/credits.ts` sen-based `formatRM` was renamed `formatSignedSen` (server partition, see "Renamed").
13. `hooks/use-toast.ts` and `use-mobile.ts` are only used by unused vendor components (`ui/toaster`, `ui/sidebar`); kept as vendor-kit dependencies. `parseObj` has no callers but is the documented JSON-column helper (ARCHITECTURE.md, DATABASE.md) — kept.
14. Agent listing edit page logs a React duplicate-key warning in dev (data-dependent; not introduced by this pass — keys unchanged).

### Verification

- `bunx tsc --noEmit -p .`: only the 3 vendor-kit errors remain (`ui/chat-container` ×2, `ui/response-stream`); the 7 UI errors in the baseline are fixed. `--noUnusedLocals --noUnusedParameters`: nothing left outside `ui/**`.
- `bunx eslint src prisma`: clean. No file over 460 lines.
- Headless Chrome before / after (ports 9511–9519): admin, agent and account portals, public site, admin data and ops screens, dialogs opened and closed only. Page text identical where both runs loaded; differences were timestamps, live data and images / charts loading; several "before" shots of the agent and account portals caught the dev server restarting, so those were checked by eye after. All browser profiles and screenshots deleted.
