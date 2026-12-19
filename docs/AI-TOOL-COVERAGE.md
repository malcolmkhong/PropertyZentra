# AI tool coverage

The AI assistant acts on the platform **only through tools** (`src/lib/ai/tools/catalog.ts` →
`src/lib/ai/tools/executors/`). Every tool call passes the permission gate (`gate.ts`), which
applies the matrix the administrator sets in **Admin → Settings → AI permissions**
(ALLOWED / APPROVAL / FORBIDDEN per catalog id in `src/lib/ai/permission-catalog.ts`).

This table compares what a person can do in the admin, agent and account screens with what
the tools accept. Write tools call the **same service** as the screen's API route
(`src/lib/services/*.ts`), so values are validated by the same rules and allow-lists; choice
fields also accept everyday words ("condo", "semi-d", "freehold", "walk in") and reject
anything else with the list of valid values.

Status: **covered** = every field / action of the screen is reachable; **human-only** = a
destructive action that has no tool by policy (always FORBIDDEN); **not for AI** = see note.
"Before" is the coverage before this review (December 2026).

## Admin screens (`src/app/(admin)/admin/**`)

| Entity | UI actions / fields | Tool(s) | Catalog id | Before | Status |
| --- | --- | --- | --- | --- | --- |
| Listings | create / edit: title, description, listingType, propertyType, price, originalPrice, bedrooms, bathrooms, carParks, builtUp, landArea, floor, totalFloors, tenure, furnish, condition, occupancy, facing, maintenanceFee, area, project, address, postcode, city, state, latitude, longitude, images, facilities, featured, agent | `property_create_draft`, `property_update` (service `listings.ts`) | A2, A3 | partial (title/price/description only; free-text enums) | covered |
| Listings | publish, unpublish, reject (note), verify, unverify; featured toggle | `property_moderate`; `property_update {featured}` | A4, A3 | partial (no featured) | covered |
| Listings | delete | — | A5 | human-only | human-only |
| Projects | create / edit all fields; status, verified | `project_create`, `project_update`, `project_publish` (service `projects.ts`) | B2–B4 | covered (enums without synonyms) | covered — one rule set with the screen |
| Projects / areas / transactions / market data / banking | delete | — | B5, C4, D3, E3, F3 | human-only | human-only |
| Areas | create / edit all fields incl. amenity lists | `area_create`, `area_update` (service `areas.ts`) | C2, C3 | covered | covered — one rule set with the screen |
| Transactions | create (date, price, size, propertyType, tenure, bedrooms, address, projectName, area, state, source, isSample) | `transaction_write`, `transactions_import` | D2, D4 | partial (tenure unchecked) | covered |
| Market data | create / edit / upsert | `market_stat_write` | E2 | covered | covered |
| Banking | banks and loan products | `banking_write` | F2 | covered | covered |
| Blog | create (title, slug, category, excerpt, content, cover, author, tags, relatedAreas, references, seoTitle, seoDescription); edit; send to review / approve; publish; schedule; archive | `blog_create_draft`, `blog_update`, `blog_publish`, `blog_archive` (all service `content.ts`) | G2–G5 | partial (create: 4 fields; no references) | covered |
| Blog / news | delete | — | G6, H6 | human-only | human-only |
| News | create (title, slug, publisher, sourceUrl, category, summary, content, cover, relatedAreas); edit; publish; move to pending; archive | `news_create_draft`, `news_update`, `news_publish`, `news_archive` (all service `content.ts`) | H2–H5 | partial (no cover / areas) | covered |
| Users | suspend, unsuspend, set role; create account | `user_update`, `user_create` | I2, I3 | covered | covered |
| Users | delete | — | I4 | human-only | human-only |
| Agent applications | approve, reject (note), suspend, reinstate | `agent_application_decide`, `agent_suspend` | J2, J3 | covered | covered |
| Enquiries | status flow, reply, (reassign) | `enquiry_update`, `enquiry_reply` (service `enquiries.ts`) | K3, K2 | partial (rules copied, not shared) | covered |
| Approvals | approve / reject with notes | `approval_decide` | R2 | covered | covered |
| Copilots | instructions, model, cost limit, run params (maxItems / topics / topic); pause / resume; run now | `copilot_config_update` (service `copilots.ts`), `automation_toggle`, `agent_run` | P3, Q4, Q1 | partial (no params) | covered |
| Workflows | create; edit name, description, trigger, interval, status, requireApproval, timeout, retries, steps, sources; pause; run; cancel run | `workflow_config_update` (service `workflows.ts`), `automation_toggle`, `workflow_run`, `run_cancel` | P4, Q4, Q2, Q3 | partial (no create, steps, sources, timeout, retries) | covered |
| Workflows | delete | — | — | human-only | human-only (no catalog row; deletes are human-only) |
| Research sources | create / edit name, url, feedUrl, type, method, accessLevel, status, notes, reliability; check now | `source_write` (service `sources.ts`), `source_check` | S2, S4 | partial (no feedUrl / status / reliability; silent defaults) | covered |
| Research sources | delete | — | S3 | human-only | human-only |
| Settings — general, listings, data & maps, automation, credits, Stripe, iPay88, tiers | every key the Settings page edits, including seeded tier/governance rows (siteName … heroImage, listingExpiryDays, featuredSlots, aiAutoPublish + approvalPolicy, map*, credits*, payments*, tier*, viewingDailyCaps) | `setting_update` (site configuration), `settings_write` (service `settings.ts`, validators in `settings-validation.ts`) | O2, O3 | covered (secret values masked; masked placeholder treated as unchanged) | covered |
| Settings — hero images | upload | `media_upload` then `setting_update heroImage` | T2, O2 | covered | covered |
| Settings — AI provider | provider, model, base URL, API key, network access, custom protocol, remove key, fetch models | `ai_provider_update` (static and existing `custom_<providerKey>` providers), `ai_models_fetch` | P2 | partial (no fetch models) | covered |
| AI Providers (`/admin/ai/providers`) | create, edit metadata/endpoints/key, enable/disable, delete custom providers; fetch models; test connection | `ai_provider_update` (model/base URL/API key of an existing custom provider), `ai_models_fetch`; create/edit metadata/delete/test are human-only (no catalog tool) | P2 | — | partial — runtime config and model fetch covered; lifecycle/test human-only |
| Settings — AI permissions | the matrix itself | — | P5 | human-only | human-only |
| Settings — remove demo data | delete demo records | — | W3 | human-only | human-only |
| Credits | adjust a balance (+/− sen, note); balances and history | `credits_adjust`, `credits_read` | Y2, Y1 | missing | covered |
| API platform | issue key, revoke key, enable / disable resource; grant / cancel subscription | `api_key_create`, `api_key_revoke`, `api_resource_toggle`, `api_subscription_write` (service `api-subscriptions.ts`) | V2–V4, V6 | partial (no subscriptions) | covered |
| Logs / dashboard / permissions overview | read | `logs_read`, `logs_export`, read tools | U1, U2 | covered | covered |

## Agent portal (`src/app/(agent)/agent/**`) — own records only

| Entity | UI actions / fields | Tool(s) | Catalog id | Before | Status |
| --- | --- | --- | --- | --- | --- |
| My listings | create / edit all form fields (incl. contact phone / WhatsApp / email, images, facilities); deactivate, reactivate (approved only), mark sold / rented, withdraw | `property_create_draft`, `property_update` (service `listings.ts`, ownership enforced) | A2, A3 | partial (price / description only) | covered |
| My listings | photo upload | images are passed as https, `/api/media/` R2 URLs, or legacy `/uploads/` URLs | A2, A3 | — | covered by URL (see open items) |
| My listings | delete | — | A5 | human-only | human-only |
| Leads | create / edit name, email, phone, source, status, interest, notes | `lead_write` (service `leads.ts`) | M2 | partial (no length / email checks) | covered |
| Leads | delete | — | M3 | human-only | human-only |
| Enquiries | status flow, reply | `enquiry_update`, `enquiry_reply` | K3, K2 | covered | covered |
| Viewings | confirm, decline, complete, cancel (with note) | `appointment_update` (service `appointments.ts`; admin / agent only) | L3 | partial (no transition rules) | covered |
| Business profile | name, phone, agency, license, bio, avatar | `profile_update` (service `profile.ts`) | Z1 | missing | covered |
| Notifications | mark read | `notifications_read {markRead}` | N1 | covered | covered |

## Account pages (`src/app/(account)/account/**`) — the signed-in user's own records

| Entity | UI actions / fields | Tool(s) | Catalog id | Before | Status |
| --- | --- | --- | --- | --- | --- |
| Profile | name, phone, bio, agency, 7 notification switches | `profile_update` | Z1 | missing | covered |
| Price alerts | create (listing or area, target price, BELOW / ABOVE), pause / resume, change price | `alert_write`, `alerts_list` (service `alerts.ts`) | Z3, Z2 | missing | covered |
| Saved searches | email alerts on / off | `alert_write {savedSearchId, alertsEnabled}` | Z3 | missing | covered |
| Alerts / saved searches / saved listings | delete / remove | — | Z4 | — | human-only |
| Enquiries | reply (reopens a resolved enquiry) | `enquiry_reply` | K2 | missing for users | covered |
| Viewings | cancel own request | `viewing_cancel` (Confirm card, allowed by default) | L5 | missing for users | covered |
| Agent application | apply (agency, license, phone, bio) | `agent_apply` (service `agents.ts`) | J4 | missing | covered |
| Listing page (`/property/[slug]`) | request a viewing (preferred date / time in Malaysia time, note; sent with the member's name, email and profile phone) | `viewing_request_create` (service `appointments.ts`: `checkViewingRequest` / `requestViewing`, same as `POST /api/appointments`; Confirm card, allowed by default) | L6 | missing | covered |
| Listing page (`/property/[slug]`) | send an enquiry to the listing's agent (message, phone) | `enquiry_create` (service `enquiries.ts`: `checkEnquiry` / `submitEnquiry`, same as `POST /api/inquiries`; type Agent contact; Confirm card, allowed by default) | K6 | missing | covered |
| Credits | balance and history | `credits_read` | Y1 | missing | covered |
| Credits | buy a package / admin payment-order review & refund | — | — | — | not for AI: payment needs the user at the gateway; refunds are admin-only in Credits → Payment orders (`PATCH /api/admin/credits/orders/[id]`) |

## Reads (what the model receives)

Every list / search result line carries the record's id (and slug + page link where the record
has a page), the sort order is stated and matches the rows, and the header says whether the
list is complete ("showing 8 of 55 listings" / "all 13 products"). Follow-ups ("compare the first
two", "change its price") therefore never guess a slug.

Results are also shown to the user as GenUI blocks (`docs/AI-GENUI.md`). For that, several
reads return an **additive** raw `data` object next to the unchanged `summary` / table (the model
text is identical):

| Tool(s) | `data.kind` |
| --- | --- |
| `property_search`, `saved_properties_list`, `my_listings` | `property_cards` (items with raw price, psf, codes, coordinates; `total`, `offset`) |
| `property_get` | `property_detail` (one listing incl. images, facts, facilities) / `property_compare` (`items`) |
| `market_stats_get` | `market_series` (rows with scope, period, median price / psf, volume, yoy) |
| `transactions_summary` | `summary` (+ min / max price, year, `byType`) |
| `bank_rates_get` | `loan_products` |
| `areas_list` | `areas` (incl. yoy growth, 12-month volume, coordinates) |
| `appointments_list`, `enquiries_list`, `leads_list`, `approvals_list` | `records` (`recordType`, rows) |
| `agent_run`, `workflow_run` | `run_progress` (`runKind`, `runRef`; `running: true`) |

Block buttons reach the same tools: listing cards' "Book a viewing" / "Enquire" (L6 / K6), a
viewing row's Cancel (L5) or Confirm / Decline, an enquiry's Reply, a lead's status — always as a
confirmation card first.

| Screen / question | Tool | Catalog id | Scope (same as the screen) |
| --- | --- | --- | --- |
| Listing search: area, city, state, type, listing type, tenure, price range, bedrooms, status, sort (newest / oldest / price / size / views), limit 1-20 + offset | `property_search` | A1 | public: ACTIVE; agent: other statuses only on own listings; admin: any status |
| Listing details, or up to 5 side by side | `property_get` | A1 | non-active listings only for admins and the owning agent |
| Agent portal → My listings (counts per status, views, enquiries, viewings) | `my_listings` (new) | A7 (new) | the signed-in agent's own listings |
| Bank loan rates — all active products, lowest rate first | `bank_rates_get` | F1 | public |
| Market statistics — NATIONAL / STATE / AREA / TYPE, latest period per series by default, history by period / year | `market_stats_get` | E1 | public |
| Areas by active listings (or name / median / yield) | `areas_list` | C1 | public |
| One area as its /areas page shows it: description, transit, schools, shopping, healthcare, groceries, parks (with distances), prices, active listings — table → data-table block | `area_get` (new) | C1 | public |
| Approval queue: exact counts per status, and for the chosen status per type and per origin (AI chat = AI actions + assistant drafts / copilots / people); rows newest first; filters type, origin, status ALL, sort oldest | `approvals_list` | R1 | admin |
| Unanswered enquiries: `unanswered: true` = open (New or In progress) with no agent / staff reply in the thread; the summary always states that count and the definition; rows show staff replies | `enquiries_list` | K1 | admin all, agent directed to them, member own |
| Projects (published for members / agents, any status for admins) | `project_search` | B1 | as listed |
| Enquiries with listing, replies count and latest reply | `enquiries_list` | K1 | admin all, agent directed to them, member own |
| Enquiry conversation (original message + every reply) | `enquiry_thread_read` (new) | K5 (new) | admin all, agent directed to them, member own |
| Viewing requests, leads (with phone / email), blog, news, users, approvals (requester name), sources | `appointments_list`, `leads_list`, `blog_list`, `news_list`, `users_list`, `approvals_list`, `sources_list` | L1, M1, G1, H1, I1, R1, S1 | as before |
| All 11 copilots with key, status, model, runs, cost | `copilots_list` (new), `ai_config_read` | P1 | admin |
| Workflows list, one workflow with its run history and latest journal | `workflows_list`, `workflow_get` (new) | P6 (new) | admin |
| Settings incl. site name / tagline / contact (secrets hidden) | `settings_read` | O1 | admin |

## Approvals: checked before queueing, honest after

- **Preflight.** Before an APPROVAL action is queued, `previewAction()` (`src/lib/ai/tools/preview.ts`)
  runs the tool's own checks with `ctx.dryRun` — record exists, ownership (agents' own listings /
  leads / enquiries / viewings, members' own alerts), allowed values, required fields, status
  moves against the services' own status-flow maps (`ENQUIRY_STATUS_FLOW`, `APPOINTMENT_STATUS_FLOW`,
  `AGENT_STATUS_FLOW`; e.g. "Cannot change status from COMPLETED to SCHEDULED: a COMPLETED viewing
  request cannot change status."), confirming only an upcoming viewing slot, enquiry reassignment
  to an active approved agent — and
  stops before the first write (`PREFLIGHT_TOOLS` in `executors/index.ts`). An invalid request is
  refused at once ("Not sent for approval — Area "Bukit Jelutong" not found …") and never
  reaches the Approval Center. A valid one is stored with the preview (target + changes
  before → after), which the Approval Center shows on the card.
- **Failure.** When an approved action fails at execution, the approval is marked **FAILED**
  (Approval Center → Failed tab, red badge, the error in the notes), the requester's chat and
  notification say "Approved but failed: …", never "approved and executed".
- **Requester.** Approval cards and `approvals_list` show the person or copilot name, not the raw id.
- **Malaysia time.** Every date / time in tool output is Malaysia time (`whenText` / `formatDate` /
  `malaysiaIsoDate`); `preferredAt` / `scheduledAt` without an offset are read as Malaysia time
  (`malaysiaDateTimeArg`); `transactions_summary` years are Malaysia calendar years.
- **Background runs.** `agent_run` / `workflow_run` report the items the copilot reported, the
  approvals actually created during the run and the journal warnings; the copilot journal is
  saved to System Logs.

## Refusals

Refusals name the action by its title and say where a person does it — e.g. "Delete listing is
done by a person — Admin → Properties", "Remove demo data — Admin → Settings → Danger zone",
"AI permissions — Admin → Settings → AI permissions" (`humanPath` on the human-only catalog items;
an unknown request such as "delete this listing" is matched to its human-only item). Internal
tool names never appear in a refusal or result text.

## Totals

- Tools: 71 → 79 → 84 → 87 → 88 → **89** (`my_listings`, `enquiry_thread_read`, `copilots_list`,
  `workflows_list`, `workflow_get`; then `viewing_cancel`; the member's listing-page requests
  `viewing_request_create` and `enquiry_create`; `area_get` (C1); now `daily_bonus_set`).
- Catalog items: **109** — Y3 "Give a member extra daily AI messages" (`daily_bonus_set`, APPROVAL by
  default like Y2): N extra free chat messages per Malaysia day for one member, permanent or until a
  date; same rules as `PUT /api/admin/users/[id]/daily-bonus` (`services/daily-bonus.ts`, Setting
  `creditsDailyBonus`, read by `dailyFreeAllowance` in `credits.ts`).
- Leads: CONVERTED is shown as **"Deal closed"** everywhere (`services/lead-status.ts`, DB-free;
  `lead_write` also accepts "deal closed" / "won"). An enquiry or viewing request sent through the AI
  chat (`enquiry_create`, `viewing_request_create`, `appointment_create`) also creates a lead for the
  listing's agent with source **AI chat** (`AI_CHAT`, set only by the platform; skipped when the agent
  already has a lead with that email). Admin dashboard: "Leads from AI chat" / "Deals from AI chat"
  (`aiChatLeadCounts` in `services/leads.ts`, also in `/api/admin/dashboard`).
- New-match notifications (no tool): when a listing becomes ACTIVE (`services/listings.ts`,
  `approvals.ts`), its id is queued (`services/new-match-queue.ts`, Setting `newMatchQueue`,
  compare-and-set claims) and the 60-second scheduler tick notifies owners of saved searches with
  alerts on whose search shows it — at most one per saved search per Malaysia day ("3 new homes
  match …"); `services/search-matches.ts`. Saved searches are stored in one form
  (`src/lib/property/client/saved-search-params.ts`); `POST /api/saved-searches` refuses duplicates (409).
- Price alerts (form, `POST /api/alerts` and `alert_write`): `checkPriceAlert` in `services/alerts.ts`
  refuses an identical ACTIVE alert (same listing / area, condition and price; 409) and the card
  notes the user's other active alerts on the same listing / area. Alert text says "Mont Kiara
  below RM 700,000 — Active", never the codes.
- Listing arguments (`alert_write` property, `appointment_create`, `viewing_request_create`,
  `enquiry_create`) accept an id, slug, pasted `/property/<slug>` link or exact title (any case;
  several listings with that title → the slugs are listed) — `resolveListing` in `executors/shared.ts`.
- Logs export: the link carries `&date=<Malaysia date>` and `/api/admin/logs` names the file
  `system-logs-<date>.csv` (Malaysia today without a valid date), the same name as the download chip.
- Catalog items: 93 → 101 → 105 → **108** (A7, K5, P6 reads; L5; now L6 and K6 — ALLOWED by default).
- Default matrix: members' own self-service Z1 (own profile & notification switches), Z3 (own
  price alerts & saved-search emails), L5 (cancel own viewing), L6 (request a viewing) and K6 (send
  an enquiry) are ALLOWED, as on the account and listing pages; the member assistant still shows a
  Confirm card for each of them (it asks before every change).

## Listing-page requests: one rule set (form and AI)

`POST /api/appointments` and `viewing_request_create` both run `checkViewingRequest` in
`services/appointments.ts` (also used by the preflight; `requestViewing` stores): name / email /
phone checks, ACTIVE listing with an agent, a slot between now and 4 months ahead, **not on the
requester's own listing** (the email's account is the listing's agent) and **no second open
request** (Requested or Scheduled, still upcoming) on the same listing from the same email (409).
`POST /api/inquiries` and `enquiry_create` both run `checkEnquiry` in `services/enquiries.ts`
(`submitEnquiry` stores): name 2-120, valid email, message 10-5000, phone max 40, an existing
listing, **not about the sender's own listing**, and no identical email + message within a minute
(429). The own-listing and open-request rules are new for the forms too (they apply to the
agent's `appointment_create` as well). Members, and agents or admins using the PropertyZentra assistant on
the public pages (actor role USER), send with their own name, email and profile phone; the card
names the listing, the time / message and the agent who receives it.
- Every non-danger action of the admin, agent and account screens has a tool; every danger
  action has none and defaults to FORBIDDEN.

## Open items

- Agent photo upload: agents pass image URLs; `media_upload` (download an https image into
  Cloudflare R2 at `/api/media/`) stays admin-only.
- `api_key_create` / `api_key_revoke` still repeat the owner / scope checks of
  `/api/admin/api-keys` instead of sharing a service.
- Transactions and market-data tools mirror their routes' rules but do not yet share a service
  with them (allow-lists are shared via `src/lib/property/server/listing-fields.ts`).

## One rule set: blog / news / areas / projects (screens and AI)

The admin routes (`/api/admin/blog|news|areas|projects/**`) and the AI tools call the same
service functions (`services/content.ts`: `createBlogPost`, `updateBlogPost`, `setBlogStatus`,
`createNewsArticle`, `updateNewsArticle`, `setNewsStatus`; `services/areas.ts`: `createArea`,
`updateArea`; `services/projects.ts`: `createProject`, `updateProjectDetails`, `moderateProject`),
each with a `check…` twin the AI preflight uses. The stricter rule won everywhere:

- choice fields (blog / news status, news category, project type / tenure / status) accept the
  code or an everyday word and refuse anything else with the valid list (the screen used to
  ignore unknown values silently);
- `"false"` means false (`aiSummary`, project `verified`);
- no second area with the same name in the same state, no second project with the same name by
  the same developer — ignoring case (409);
- a schedule date must be in the future and SCHEDULED needs one; publishing needs excerpt,
  content and category;
- an empty update is refused (400) — no empty audit rows;
- unknown field names are refused for the AI (the screens only send known fields);
- clearing optional fields (cover, SEO title / description, news content, area / project
  optional fields) with null / "" works from both;
- publish / schedule / archive (blog, news) and status / verified (projects) stay separate
  functions, so the AI keeps separate permissions (G4, G5, H4, H5, B4); the admin PATCH calls
  both after checking both, so a refused status never leaves a half-saved edit.
