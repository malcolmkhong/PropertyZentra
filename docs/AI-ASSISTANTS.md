# AI assistants — Console, Agent and PropertyZentra

Three assistants share one chat engine, one dock and one tool catalog, but each has its own
profile (name, tools, models, prices, limits), its own chat history and its own place in the site.
Core code: `src/lib/ai/assistants/` (contract in `types.ts`, client-safe); chat engine and API in
`src/lib/ai/chat-*.ts` and `src/app/api/ai/chat/`; dock UI in `src/components/chat/`
(see `docs/AI-CHAT-UI.md`); results shown as live site components (GenUI, `docs/AI-GENUI.md`);
admin page in `src/app/(admin)/admin/assistants/`.

| Key | Default name | Appears on | Who may use it | Tools run as | Defaults |
|---|---|---|---|---|---|
| `ADMIN` | Console Assistant | `/admin/**` | admins | ADMIN | 12 steps, 200 s, no credits, confirm "when required" |
| `AGENT` | Agent Assistant | `/agent/**` | APPROVED agents | AGENT | 8 steps, 150 s, credits, confirm "always" |
| `MEMBER` | PropertyZentra Assistant | public pages + `/account` | any active signed-in account | USER | 6 steps, 90 s, credits, confirm "always" |

- **Which assistant a page gets:** `assistantForPath` (`routing.ts`) — sign-in pages and guests get
  none. The dock (`ai-dock.tsx`, one root mount) calls it in the browser; the server never trusts
  the dock and re-checks with `assistantAccess` (`chat-assistant.ts`): 403 `ASSISTANT_NOT_ALLOWED`.
- **Request without `assistant`:** resolved from `path`, else the account's home assistant
  (`homeAssistantFor`: admins → ADMIN, approved agents → AGENT, everyone else → MEMBER).
- **Persona:** built in (`src/lib/ai/prompts/{member,agent,admin}/persona text via index.ts`),
  never editable; the admin's extra instructions are appended after it as house rules.

## Profiles and the Assistants page

Profiles are stored in one Setting row, `aiAssistants` (`ASSISTANTS_SETTING_KEY`), created with the
defaults on first read (`store.ts`). The generic settings API and the AI settings tools refuse this
key (`BLOCKED_SETTING_KEYS`, "managed on AI & Automation → Assistants"): the AI cannot change
assistant settings.

Admin → AI & Automation → **Assistants** (`/admin/assistants`) shows one card per assistant (on/off
switch, models, price range, last 30 days: messages, tokens, credits, provider cost) and a
**Configure** dialog with four tabs:

| Tab | Fields (limits in `ASSISTANT_LIMITS`) |
|---|---|
| General | display name (2–40), greeting (≤ 200; empty = the dock's translated greeting), up to 4 suggested questions (empty = built-in) |
| Models & prices | allowed models (1–8, from every static provider with a saved key or enabled custom provider with fetched models), label shown to users, price override (sen / 1K tokens, blank = platform price), Auto role (detected / fast / strong), default model (Auto when ≥ 2 models) |
| Tools | the role's tools grouped by permission category, on/off; the matrix decision of each is shown and linked to Settings → AI permissions. The assistant's GenUI components follow from its enabled tools and actor role (a tool switched off removes its components and their actions) |
| Behaviour | assistant on/off, extra instructions (≤ 4,000), max steps (1–12, admin 1–16), time limit (30–240 s), ask before every change (`always` / `when_required`), charge credits |

API: `GET /api/admin/assistants` → `{ assistants: AdminAssistantView[], models: AdminModelChoice[] }`;
`GET /api/admin/assistants/[key]`; `PUT /api/admin/assistants/[key]` with any subset of the
editable fields → 400 `{ error, errors: [{ field, message }] }` (the page runs the same pure
validator, `validateProfilePatch` in `profiles.ts`). Every save writes an AUDIT row
(`assistant_update`). The page links to `/admin/settings#settings-ai-provider`,
`#settings-ai-permissions` and `#settings-credits`; the settings page opens the named section.

## Providers, model discovery and gateways

- **Provider registry:** static presets live in `src/lib/ai/providers/presets.ts` (`openai-compatible`,
  `anthropic-compatible`, `openrouter`, `anthropic`, `chatgpt`, `google`, `minimax`, `deepseek`,
  native `cloudflare-workers-ai` for `/ai/run/{model}`, and the legacy `custom` preset whose wire
  protocol comes from Setting `aiCustomFlavor`). Dynamic
  custom providers are `AiCustomProvider` rows with provider id `custom_<providerKey>`. Each row
  stores display name, `apiType` (`openai_compatible` or `anthropic_compatible`), optional
  `discoveryEndpoint` and `pricingEndpoint`, `isEnabled`, and sync status. Gateway-specific routes
  live in `AiGatewayRoute` and are managed through `/api/admin/ai/gateway-routes` and the Gateway
  routes panel on `/admin/ai/providers`; the legacy `gatewayProviderPath` database column remains
  empty-only for compatibility. Admins manage them on **AI & Automation → AI Providers**
  (`/admin/ai/providers`; APIs under `/api/admin/ai/custom-providers`), and can select an enabled
  custom provider as the platform provider in Settings → AI provider.
- **Provider configuration store:** normalized tables own provider state. `AiProviderConfig` holds
  per-provider `baseUrl`, `selectedModel`, `modelsCacheJson` and connection state; `AiProviderCredential`
  holds the single encrypted key per provider with `keyVersion`; `AiProviderSelection` holds the
  selected platform provider. `src/lib/ai/provider-config.ts` resolves runtime settings through
  `resolveProviderRuntime`; static and custom providers use the same credential store. All provider
  credentials are encrypted at rest with AES-256-GCM using `PROVIDER_KEY_ENCRYPTION_SECRET`
  (`src/lib/ai/providers/secret-box.ts`); responses return only masked previews, unreadable
  credentials fail closed with an admin replacement message, and legacy plaintext keys are re-encrypted
  on save. Provider mutations serialize through `withProviderConfigLock` with one transaction client.
  Legacy Setting `aiProviderConfig` and `aiProvider` rows remain read-only pre-migration fallbacks;
  `AiCustomProvider.encryptedApiKey` remains a compatibility column, not a runtime credential source.
- **Model discovery:** Settings → AI provider → Fetch models (or a custom provider row) calls
  `POST /api/admin/ai/models` with `{ providerId }` → `refreshAiModels()` →
  `syncAiModels()` → `listProviderModels()`. Success upserts the canonical `AiModelCatalogue`
  rows through `recordProviderDiscovery`, preserving admin controls and marking models missing
  from the latest discovery unavailable. `AiProviderConfig.modelsCacheJson` is kept only as a
  compatibility cache/fallback until the provider has catalog rows. Custom providers can define a
  relative path or absolute `https` URL in `discoveryEndpoint`; `pricingEndpoint` is stored for
  future pricing sync. `POST /api/admin/ai/test` runs a real completion probe through
  `testAiConnection()`. `POST /api/admin/ai/models` without a body syncs Cloudflare Workers AI
  rows into the same canonical table.
- **Canonical model catalog:** `src/lib/ai/model-catalog.ts` owns runtime model state in
  `AiModelCatalogue` keyed by provider id + model id. Conflict precedence: admin controls
  (`isEnabled`, `isAvailable`, `assignedRoles`, `isDefaultFast`, `isDefaultStrong`) survive
  discovery sync; discovered metadata/pricing override static preset seeds; static `knownModels`
  only seed missing rows and fill missing pricing; a provider with zero catalog rows falls back to
  its legacy cache. `/admin/ai/models` is the runtime control panel: enablement/availability,
  fast/strong Auto defaults and role assignments take effect without code changes. Admin API:
  `GET/PATCH /api/admin/ai/models`; `PATCH` updates canonical rows and writes an audit row.
- **Model selection:** `listModelChoices(role?)` (`assistants/models.ts`) reads connected static
  providers and enabled custom providers from the canonical catalog. Models disabled or
  unavailable are excluded; `assignedRoles` restricts which roles can see/select a model
  (assistant actor roles ADMIN/AGENT/USER). Assistants store allowed models as `provider:model`
  refs; Settings → AI provider selects the platform provider/model used by copilots and as the
  default. Catalog fast/strong defaults drive Auto tier resolution and credit pricing; a direct
  completion override for a disabled/unavailable model fails closed.
- **Gateways and egress policy:** completion calls go through `src/lib/ai/egress.ts` policy.
  `GatewayAdapter` in `src/lib/ai/contracts/` exposes `isConfigured`, adapter-owned `configProblem`
  diagnostics and `resolve`; the registry selects `AI_GATEWAY_ID` (default `cloudflare`; unknown ids
  fail closed) and future gateways register through `registerGateway`. The Cloudflare adapter owns
  `CLOUDFLARE_AI_GATEWAY_BASE_URL`, requires `CLOUDFLARE_AI_GATEWAY_TOKEN` unless
  `CLOUDFLARE_AI_GATEWAY_ALLOW_UNAUTHENTICATED=true`, applies `openai`/`anthropic` protocol
  prefixes, composes `AiGatewayRoute.providerPath`, and adds `cf-aig-authorization`. Wire adapters
  in `adapters/` receive only effective `baseUrl`, `chatPath` and merged `headers`; provider auth is
  resolved through provider strategies (`authHeaders` hook, no placeholder Authorization when a
  provider has no key). Production routes completion/connection tests through the active gateway,
  except the native Cloudflare Workers AI protocol preset (`cloudflare-workers-ai`, `/ai/run/{model}`)
  which has an explicit native-direct policy and its own wire adapter. Non-production
  `AI_RUNTIME_MODE=dev-direct` is explicit direct egress. Every runtime ledger row records
  `egressMode`, `egressReason`, `routeCategory`, `gatewayId`, `upstreamRequestId`, upstream status/latency,
  total latency and (on failure) redacted `errorCategory` + `retryability` (`src/lib/ai/error-taxonomy.ts`).
  Model discovery uses the same policy: custom providers with an `AiGatewayRoute` mapping route listing
  through the active gateway; providers without listing support or route mapping record the documented
  direct reason in the sync audit result and ledger/log metadata. Discovery retries are bounded (one
  retry) for transient categories; completion POSTs are not generally retried because they are billed
  and non-idempotent — only the existing temperature-parameter 400 retry is allowed. `safeFetch`
  enforces HTTPS, public DNS resolution and bounded validated redirects for provider, discovery and
  pricing URLs; admin mutations validate DNS as well. `GET /api/admin/ai/diagnostics` returns one safe
  configuration diagnostic covering gateway, provider, credential, URL and model availability plus the
  whole-project `system` status report. The admin AI Overview renders the same components as
  Working/Disabled/Misconfigured/Failing/Unknown; nav badge and incident banner read that report.

## Validation gates and status visibility

- **AI readiness:** `checkAiReadiness()` in `src/lib/ai/runtime-config.ts` is the single rule for provider,
  credential, gateway, base URL and model/catalog readiness. Chat calls it after session/context
  validation and before quota reservation, model selection or message writes (and again for a
  selected cross-provider model before writing); copilots and LLM workflow steps call it before
  creating runs; `runAiCompletion()` calls it before provider work and skips the usage ledger on setup
  failures.
- **Shared error shape:** services throw `ServiceError` subclasses from `src/lib/core/validation.ts`
  with `stage`, `code`, `stageStatus` and `component`; routes map refusals through
  `serviceErrorBody()` (`error`, `code`, `stage` + HTTP status). Settings, uploads, payments and
  business services share the central parsers and error mapping.
- **Tools:** `executeAuthorizedTool()` and `previewTool()` run `validateToolArgs()` before dispatch;
  all 62 write tools keep dry-run preflight coverage; shared tool arg helpers use central parsers.
- **Scheduler/Worker/jobs:** Cloudflare Worker sends `X-Scheduler-Enabled`; `/api/jobs/tick?run=scheduler`
  skips before scheduler work when OFF and records `scheduler:worker`; `after()` background work
  records `background:chat_memory`, `background:chat_summary`, `background:view_counter` or
  `background:scheduler_bg`; default daily ticks record `jobs:retention`; dead letters surface in status.
- **Payments/storage:** Stripe/iPay88 webhooks record `payments:stripe|ipay88` outcomes; R2 uploads
  record `storage:r2` ok/failing/disabled; `/api/health` reports database, AI config, storage and
  scheduler dependency checks.
- **Admin visibility:** `/admin/ai` shows one whole-project **System status / pipeline gates**
  section (including workflow blocked state when scheduler is OFF, copilot/provider state, jobs,
  storage, payments, background hooks, business areas, R9 dataset note, D5 legal disabled and D7
  Turnstile disabled); `/admin/workflows` and `/admin/settings` show their gate reasons inline.

## Models and Auto

- **Allowed models** are `provider:model` references (`ModelRef`) of any static provider with a saved
  key or any enabled custom provider (`custom_<providerKey>`; providers may be mixed). Custom
  providers appear once their model list has been fetched. A model whose provider stops offering it
  stays allowed but is flagged (`unavailableModels`).
- **The user's choice** is stored on `ChatSession.model` (`"auto"` or a ref) and remembered for the
  next chat (`preferredModelOf`); `ChatMessage.model` is the model a reply actually ran on. A choice
  that is no longer allowed silently falls back to the default; an explicit invalid choice in a
  request is 400 `MODEL_NOT_ALLOWED`.
- **Auto** (`classifyQuestion` / `routeAutoModel`, deterministic, en / ms / zh): write requests
  (a change verb used as a command — "Cancel my viewing", "Tolong batalkan…", "帮我取消…"; a question
  about a change such as "Did the agent reply?" / "回复了吗" stays a look-up), multi-part requests
  (a numbered list, 3+ questions or 3+ look-up / change clauses split at commas / "and" / "dan" / "和",
  chaining words such as "then"), analysis questions and long messages go to the **strong** tier;
  simple look-ups (also two of them) to the **fast** tier; a short follow-up ("yes, do it") after a strong reply stays
  strong. The first allowed model (profile order) of that tier is used; with one tier only, the
  first model. The reasons are stored in the reply's `meta.usage.auto`.
- **Tier of a model:** the Auto role the admin sets, else derived from the model id — known fast
  variants (highspeed, flash, mini, haiku, turbo …) and flagship families (MiniMax-M*, Claude Sonnet /
  Opus, GPT-4o / 5, Gemini Pro, DeepSeek R1 …) — else from the USD price (`modelTierInfo`,
  `src/lib/ai/providers/credit-pricing.ts`). The admin model list says where it came from
  (`tierSource`: known / price / unknown — unknown models count as fast until the admin sets a role).

## Prices and credits

Prices are sen per 1,000 tokens (prompt + completion). For a reply with model M on assistant A:

1. A's price override for M, else
2. the platform price (Settings → AI provider → Credit prices, `aiModelCreditPrices`), else
3. the tier default: **fast** = `creditsDefaultSenPer1kTokens` (1 sen), **strong** = 3 sen — the
   tier being M's Auto role on A when set, so a model tagged "strong" without a price costs 3 sen —
   raised to the provider's real cost when M's USD price is known (`creditsUsdToMyrRate`, the floor).

`assistantPrice` / `chatBilling` (`billing.ts`) apply this; `creditPriceFor` / `chargeChatTokens`
(`src/lib/payments/credits.ts`) do the platform part and the charge. A reply costs
`max(1, ceil(tokens / 1000 × price))` sen; a price of 0 makes the model free. Before a turn the user
needs `max(5, 4 × price)` sen (else 402 `INSUFFICIENT_CREDITS` with the balance); a reply is always
delivered, so a short balance is taken to 0 and the rest noted in the ledger. Nothing is charged
when credits are off, the role is exempt (`creditsExemptRoles`, ADMIN and AGENT by default) or the assistant
does not charge. **Daily free messages:** the first `creditsDailyFreeMessages` replies (default 10,
0 = off) of a paying user per Malaysia calendar day are free — stored with `creditsSen` 0 and
`meta.usage.free`, counted from those replies (`dailyFreeAllowance`), no 402 while any are left;
capabilities and the `message` event report `credits.dailyFreeMessages` / `freeMessagesLeft`. A reply
the user stopped is charged only for the AI calls that completed (none → nothing); the aborted AI call is
logged in the usage ledger as `CANCELLED` (not an error). Approval results cost nothing. "≈ per question" = price × the median tokens per
reply over 30 days (the dock: of that model; the Assistants page: of the assistant), 5K (agent /
member) or 10K (admin) tokens before there is data. A user who pays nothing on the assistant sees no
prices in the model menu, only `estimateTokens` per question; the Assistants page and Settings → Credit
prices show "Free for agents (exempt in Credits & payments)" for an assistant whose users are all exempt
(`assistantUsersExempt`, `GET /api/admin/assistants` → `exemptRoles`).

## Authorization and prompt boundaries

- **One policy kernel:** `src/lib/ai/policy/index.ts` is the only source of actor role, tool reach, LPEPH state,
  assistant access/enabled profile, permission matrix and quota tier. `resolvePolicy(userId, assistant)` reads
  fresh database rows; `authorizeToolForPolicy` decides one tool call; `authorizeStoredTool` re-checks a stored
  `AI_ACTION` request against current policy, stored assistant/role/catalog and canonical `argsHash`.
  `POLICY_VERSION` labels the policy semantics a proposal was created under. The gate resolves a fresh
  database policy on every tool call, so a long turn or a mid-turn suspension/matrix change cannot reuse an
  older snapshot.
- **One execution path:** executors are reached only through `executeAuthorizedTool(authorization, args, ctx)`.
  `previewTool` is dry-run preflight only. The gate (`tools/gate.ts`), confirmed actions (`assistants/actions.ts`),
  the action runner (`action-runner.ts`), block events (`genui/interactions.ts`) and chat turns all enter through
  the kernel; a model call or stored payload never supplies standing authority.
- **Stored action revalidation:** confirming or approving a card reloads current policy and re-runs
  `authorizeStoredTool` — assistant match, actor-role match, catalog match, role reach, assistant tool switch,
  LPEPH, current matrix and argument hash. `executeAiAction` then re-runs `previewAction` against current data
  before writing. A refusal marks the action `FAILED`, writes `SystemLog action_revalidation_failed` and reports
  the reason back to the chat.
- **Quota keys follow the assistant:** `resolveLimitKey(userId, assistant)` maps `ADMIN` to `ADMIN`, `AGENT` to
  `AGENT_<tier>` and `MEMBER` to `USER_<tier>`, regardless of the account role; staff using the public assistant
  do not inherit admin quota.
- **Trusted instructions vs untrusted data:** `buildSystemPrompt` receives trusted configuration only (persona,
  role rules, enabled tools, server facts, language, user name, credits, date) plus the fixed
  `# Untrusted data boundary` section. User memory, attachments, replay history and tool results travel in
  user-role `<<<UNTRUSTED_DATA kind=... label=...>>> ... <<<END_UNTRUSTED_DATA>>>` blocks built by
  `prompt-safety.ts`; the model is told never to treat them as instructions or live facts.
- **Input screening and structure:** attachments are a structured request field `[{ name, text }]` validated by
  `chat-attachments.ts` (max 3 files, safe names, total size within `CHAT_MESSAGE_MAX_LENGTH`, strict injection
  screening) and stored in `ChatMessage.meta.attachments` with a short display marker. Replayed tool results and
  stored attachments are fenced again by `chat-history.ts`. Memory writes require active `AI_MEMORY` consent and
  strict screening through `/api/account/memory` or the reason-gated admin edit path (stored as `admin_explicit`);
  chat memory reads also require consent and facts enter the prompt only as a fenced `memory` data block.
  `chat-memory-context.ts` resolves agent chats to private plus membership-resolved agency scopes when sharing is
  enabled, while member/admin chats stay private; agency writes require explicit permission, enter as proposals and
  write `AgencyMemoryAudit` rows. Memory is selected by query-aware layered retrieval (core/direct relevance, token-budgeted).
  `chat-summary` replays the rolling digest as a fenced `history` data block; `POST /api/ai/chat` schedules `after()`
  work only when `PreparedTurn` marks memory consolidation or automatic summary cadence as due. Normal chats skip
  `after()` entirely, and the reply's `memoryPending` flag gates client activity polling. Retrieval bumps
  `lastUsedAt`/`useCount` without moving
  `updatedAt` and writes audit metadata with ids, layers and scores only. Account memory Sources shows used facts
  with why-this-memory text plus Relevant / Not relevant / correction feedback. Extraction reads stored
  USER/ASSISTANT text only (never tool results or system prompts), validates candidates strictly, and consolidates
  under a per-scope lock; inferred facts stay drafts, active conflicts become `superseded` history, and tombstones stay
  blocked. Account and admin memory screens expose manual `Consolidate now`. Automatic activation stays off; each
  non-NOOP consolidation writes a `shadow_candidate` event comparing a hypothetical activation with the draft-only
  current behavior, and the admin Memory Governance screen shows aggregate quality, retrieval, shadow and stored
  golden-eval metrics. Withdrawn consent stops reads, edits and extraction but leaves undo/delete available.
- **Provider parity:** `adapters/shared.ts` exposes `adapterMessages()` so the OpenAI-compatible and Anthropic
  adapters receive the same trusted system text and byte-identical normalized user/assistant history, including
  untrusted data blocks. Neither adapter falls back to another provider.

## Confirmation cards (action lifecycle)

Every write an assistant prepares becomes an `AI_ACTION` Approval row (`actions.ts`). The gate
(`src/lib/ai/tools/gate.ts`) decides per call:

| Tool effect | Matrix | Ask before every change (`always`) | `when_required` |
|---|---|---|---|
| read | ALLOWED | runs | runs |
| write | ALLOWED | PROPOSED — card "Confirm" | runs |
| any | APPROVAL | PROPOSED — card "Submit for approval" | PENDING — card "Approve / Deny" |
| any | FORBIDDEN / human-only | refused in plain words | refused |

Before a card is created the request is checked (`previewAction`: record exists, ownership, valid
values, status-flow moves); an invalid request never becomes a card. States:

```
PROPOSED --confirm/submit (owner, matrix ALLOWED)--> run → APPROVED | FAILED
PROPOSED --confirm/submit (owner, matrix APPROVAL)-> PENDING (admins notified, Approval Center)
PROPOSED --approve (owner who is an admin)---------> run → APPROVED | FAILED
PROPOSED --cancel/withdraw (owner) / 24 h----------> CANCELLED / EXPIRED
PENDING  --cancel/withdraw (owner)-----------------> CANCELLED
PENDING  --approve (any admin: card or Center)-----> run → APPROVED | FAILED
PENDING  --deny (any admin, optional note)---------> REJECTED
```

- The server takes the route from the **current** matrix at confirm time and re-checks the
  account's eligibility. Confirmation, submission and admin approval re-resolve fresh policy and
  verify actor role, LPEPH, assistant profile, matrix and the canonical `argsHash`; execution
  re-runs the tool preflight against current data before writing. Moves are conditional updates
  (race-safe, idempotent: a repeat returns the current state, `changed: false`; an illegal move
  is 409). Expiry is lazy (on read / act).
- A one-time secret created by an action (new API key, temporary password) is returned once, then masked.
- Secret tool arguments (declared in `secretArgs`) are AES-256-GCM encrypted before the AI_ACTION approval payload is persisted, decrypted only immediately before execution, scrubbed after the action ends, and masked in Approval Center API responses.
- Confirm / approve / deny post one result message into the chat (`meta.actionResult`, counted in
  `ChatSession.messageCount` — `src/lib/ai/chat-posts.ts`); cancel and expiry do not (the card shows
  it). Someone else's decision also sends a notification. The result text (and `Approval.outcome`)
  names the record and the changed fields with their labels ("Troika — Price: RM 1,680,000 → RM
  1,650,000"), never ids or internal field names.
- Own-record self-service of members runs as **Confirm** by default (matrix ALLOWED): profile (Z1),
  own alerts (Z3), cancelling their own viewing request (`viewing_cancel`, L5), requesting a viewing
  (`viewing_request_create`, L6) and sending an enquiry (`enquiry_create`, K6) on a listing.
- Changes started from a block (a form, a row's Confirm / Reply / Cancel, a listing card's "Book a
  viewing" / "Enquire") always become a card first, whatever "ask before every change" says
  (`POST /api/ai/chat/blocks/[id]/events`, `docs/AI-GENUI.md`); the card joins the same reply. For an
  admin, a change that needs approval goes straight to PENDING (Approve / Deny on the card) — gate
  flag `reviewAllowedWrites` keeps matrix-ALLOWED writes as a Confirm card.
- When the user only asked a question, a write call gets one nudge first (`unasked_change_nudge`).
- A carried-out card's result post shows the result as a block (e.g. a `file-download` chip after a
  logs export) or the started run's progress card.
- API: `GET /api/ai/chat/actions?ids=a,b` (live status; admins any AI action) or `?sessionId=` (every
  card of a chat, `{ proposal, status }`); `POST /api/ai/chat/actions` `{ ids, decision, note? }`
  (batch, max 20, "Submit all"); `GET /api/ai/chat/actions/[id]`; `POST /api/ai/chat/actions/[id]`
  `{ decision: confirm|submit|cancel|withdraw|approve|deny, note? }`.
- Approval Center (`/admin/approvals`) shows the queue statuses; "Show drafts" adds PROPOSED /
  CANCELLED / EXPIRED. AI requests show "From a chat with the … Assistant" and an "Open chat" link
  (`?aiChat=<sessionId>` opens the dock on that chat). Badge colours: `AI_ACTION_STATUS_BADGE`
  (`src/lib/core/status-badges.ts`), shared with the dock cards.

## Context and usage

- Per reply: `ChatMessage.model / promptTokens / completionTokens / creditsSen / costUsd` and
  `meta.usage` (`ChatUsage`: model, modelRef, tokens, creditsSen or null when not charged,
  priceSenPer1k, costUsd, `auto`, `free`). Reply meta also carries `stopped` (the user stopped it)
  and `mentionedListings` (slugs of the found listings the answer names — shown first and ringed in
  the `listing-cards` block; the featured listing of old replies). User messages may carry
  `meta.attachments` (`[{ name, text }]`) and `meta.context`; attachment text re-enters prompts only
  as fenced untrusted data. Per chat: running totals on `ChatSession` (`SessionUsage`).
  Ledger: `AiUsageLog` rows carry `assistant`, `chatSessionId`, `userId` and `meta.creditsSen`;
  status `SUCCESS`, `ERROR` or `CANCELLED` (a call the user stopped — not counted as an error).
- The answer text is cleaned before it is stored (`chat-answer.ts`): site links become relative, record
  ids ("ID: cmx…", "(request …)") and the internal group of public pages ("Site → …") are removed. A step
  waiting for approval tells the model the admin approves or denies it in the card (no Approval Center detour).
- The dock's meter shows the chat's credits (paying users) or tokens (free users, admins); each
  reply has a usage line ("Auto → MiniMax-M2 · 3K · 4 sen").

## Separate histories

`ChatSession.assistant` ties every chat to one assistant. `GET/DELETE /api/ai/chat/sessions?assistant=`
lists / clears only that assistant's chats; `GET /api/ai/chat/sessions/[id]?assistant=` answers 404
for a chat of another assistant (also in POST `/api/ai/chat` with that `sessionId`). History stays
readable and clearable while an assistant is switched off; sending is 403 `ASSISTANT_OFF`. Chats
created before assistants existed were assigned by a one-off backfill (owner's
home assistant; their `ChatSession.model` stays empty — nobody had chosen a model).

# Tool policy

Tool selection is a decision, not a reaction to keywords. The prompt's "When to use tools"
section makes no tool the default. A tool runs only for current platform data, private account
data, a named record, a clear change command, or a UI result. Topic mentions, definitions,
opinions, advice and general knowledge get a plain answer.

Every tool step carries `intent` and `reason`:

- `lookup`: `need_live_data`, `need_private_data` or `need_specific_record`.
- `change`: `user_commanded_change`, or `need_specific_record` for a read before a change.
- `display`: `need_ui_result`, only `ui_show`.
- `answer`, `clarify`, `refuse`: no tool.

`src/lib/ai/chat-policy.ts` validates the pair before the permission gate. A bad or missing pair
gets one nudge; the call does not run. The gate still decides permission, approval and audit.

## Adding a tool to an assistant

1. Write the executor in `src/lib/ai/tools/executors/<category>.ts` (call the service in
   `src/lib/services/` the screen uses; never copy route logic) and register it in
   `executors/index.ts`; a write tool also goes into `PREFLIGHT_TOOLS` and honours `ctx.dryRun`.
2. Add the catalog entry in `src/lib/ai/tools/catalog.ts`: `name`, `title`, `catalogId`,
   `effect` (`read` / `write`), `roles`, `description`, `argsHint` (+ `secretArgs`). Put a short
   `when_to_use` / `when_not_to_use` line in `description`; `tool-list.ts` groups the prompt by domain.
3. Point `catalogId` at a permission-catalog entry (`src/lib/ai/permission-catalog.ts`, with its
   `DEFAULT_MATRIX` decision).
4. Card wording: field labels / value formats in `src/lib/ai/tools/previews/fields.ts`; an
   action-style tool (publish, suspend, toggle …) gets a before → after line in `previews/moves.ts`
   (and `isSensitiveAction` when Approve should ask twice).
5. The tool reaches every assistant whose actor role is in `roles` and starts **on**, unless listed in
   `DEFAULT_OFF_TOOLS` (`defaults.ts`). Stored profiles keep `knownTools`, so a new tool joins existing
   profiles in its default state; admins switch it per assistant on the Tools tab.
6. To show its result as a GenUI block, return an additive raw `data` object (summary unchanged) and
   bind it in a component spec (`docs/AI-GENUI.md`, "How to add a component"); without one, a result
   table still shows as `data-table`.
7. Document it in `docs/AI-TOOL-COVERAGE.md` (tool count and coverage).

## Copilots (background agents)

Eleven automated workers run on demand or by workflow schedule. Code: `src/lib/automation/`
(`engine.ts` runs workflows, `copilots/` holds each copilot, `research.ts` holds sources and feeds,
`scheduler.ts` is the every-minute check). Each copilot can override the model and add standing
instructions (Admin → Copilots → Configure); an empty model follows the platform model, and extra
instructions follow the built-in prompt.

Research copilots (news, blog, market) use the provider's live web search when it has one and
Network access is on (OpenRouter, Anthropic); otherwise they read the Feed URL of the active
sources in Admin → Sources (Malaysian property feeds such as EdgeProp.my and The Malaysian Reserve
Property).

### Roster (11)

| Key | Name | Type | Responsibility |
| --- | --- | --- | --- |
| `orchestrator` | Orchestrator | ORCHESTRATION | Reviews the queue (approvals, drafts, workflows) and keeps the pipeline warm by delegating when idle. |
| `property_data` | Property Data Agent | RESEARCH | Portal listing collection. **Compliance mode:** portal access requires a licensed data agreement, so runs log a WARN and perform no crawl. |
| `news_research` | News Research Agent | RESEARCH | Web-searches Malaysian property news, drafts attributed summary entries (`aiSummary=true`, `status=PENDING`) with original publisher + sourceUrl. Duplicate URLs skipped. |
| `market_research` | Market Research Agent | RESEARCH | Produces research digests (NAPIC releases, banking rates, weekly) as `MARKET_DATA` approvals — informational, only states what sources state. |
| `blog_writer` | Blog Writer Agent | CONTENT | Researches a topic, drafts a markdown article with references → `IN_REVIEW` post + approval. |
| `seo_optimizer` | SEO Agent | CONTENT | Generates SEO title/description for published posts missing metadata (low-risk auto update). |
| `geo_aeo` | GEO/AEO Agent | CONTENT | Audits published articles for answer-engine readiness (headings, direct answers, citations) and logs scores/advice. |
| `fact_checker` | Fact-Checking Agent | QUALITY | Reviews `IN_REVIEW` drafts for unsupported claims; appends flags to the matching approval notes. |
| `content_editor` | Content Editor Agent | QUALITY | Revises drafts for clarity WITHOUT changing facts; bumps `version` and snapshots the prior text to `ArticleVersion`. |
| `publisher` | Publishing Agent | PUBLISHING | Publishes `APPROVED` posts; honours the `aiAutoPublish` setting for pending news (default OFF — nothing publishes silently). |
| `monitoring` | Monitoring Agent | MONITORING | Real HTTP reachability checks against research sources; updates `lastCheckedAt/lastSyncAt/status` and raises WARN logs. |

### Execution guarantees

- Every run updates the agent's stats (`runCount`, success/failure, tokensUsed, costUsd, `lastRunAt`, `lastError`) so the admin console shows real accounting.
- `PAUSED` agents refuse runs; `costLimitUsd` is enforced.
- Agent output is reviewable: news/blog drafts and digests land in **Admin → Approval Center**; admin approval applies the real state transition (see API.md approvals semantics).
- Manual runs: `POST /api/admin/copilots/{key}/run` (admin only), or ask the AI assistant ("run the news copilot").
- The orchestrator's log stream is journalled into `WorkflowRun.logs` (JSON) and visible in run history in the admin UI.

## Engine module map

- `policy/index.ts` — central authorization kernel (`resolvePolicy`, `authorizeToolForPolicy`, `authorizeStoredTool`, `actionArgsHash`, `actionAssistant`, `POLICY_VERSION`); consumed by the gate, stored action lifecycle, action runner and block events.
- `prompt-safety.ts` — untrusted data boundary: normalization, control/sentinel stripping, strict injection screening and `<<<UNTRUSTED_DATA>>>` block formatting.
- `chat-attachments.ts` — pure attachment request validation (count, safe names, size budget, strict screening).
- `prompts/` — `index.ts`; `core/` universal protocol, tool policy, grouped tool list, honesty, confirmation, refusal, facts, presentation, untrusted-data boundary and context rules; `member/`, `agent/`, `admin/` persona, scope, facts and rules. Also house rules, user name, enabled tools, human-only actions with screens, pages the role can open (`page-links.ts`), platform facts, today's date/time in Malaysia, honesty and refusal rules. Memory, attachments, history and tool output never enter the system prompt.
- `chat-history.ts` — latest 10 messages within ~10K characters replayed as an action trace (tool calls, results, cards with CURRENT state, decisions as updates, latest reply blocks as one "UI shown: b1 …" line; reasoning, failures and block props are not replayed). Tool results and stored attachments replay inside fenced untrusted data blocks.
- `chat-guards.ts` — claimed change/look-up without a tool call or dangling "I'll look it up…" ending → one re-prompt, then safe answer; refusals and negated clauses are never claims.
- `chat-language.ts` — reply language per message; unclear message inherits previous language; restated after latest message; attachment markers are ignored.
- `chat-answer.ts` — site links made relative; listings named in the answer.
- `chat-replies.ts`, `chat-completion.ts` (AI calls, retry, usage), `chat-steps.ts` (step records, batch rules, `ui_show`), `chat-blocks.ts` (turn GenUI blocks), `chat-stop.ts` (running turns, Stop), `chat-posts.ts` (platform posts into chat, incl. started-run progress), `chat-assistant.ts` (assistant, eligibility, on/off), `chat-turn.ts` (session, model, billing incl. daily free messages, charge, stored reply, policy snapshot, attachments and memory consent), `chat-memory-context.ts` (scope resolution, fenced memory lines, conflict-safe proposal glue and post-turn usage tracking).
- `chat-policy.ts` — valid intent/reason pair before permission gate; `chat-protocol.ts` — tool-call/batch parsing.
- `adapters/` — OpenAI-compatible, Anthropic and shared wire adapters; `adapterMessages()` is the single conversation normalization shared by both protocols.
