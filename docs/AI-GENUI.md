# AI assistants — Generative UI (GenUI)

Status: **built** (phases 0–4, December 2026). Design and owner decisions:
`A:\rq-work\genui\GENUI-DESIGN.md`.

The three assistants (Console / Agent / PropertyZentra) answer with **live pieces of the real website**
inside the chat — listing cards, charts, rate tables, record lists, forms, progress cards — plus a
short written summary. This is *controlled* generative UI:

- the AI only **chooses and fills approved components** from a registry; it never writes layout or code;
- every number comes from a **tool result** on the server (a *presenter* turns it into props, zod
  checks them); the model never supplies data;
- every change still goes through the **confirmation card** and the permission matrix (a form
  only prepares a change: form → card, for everyone);
- old conversations render as before (read-only legacy adapter, no data migration);
- answer text is still revealed after the honesty guards (not token-streamed); blocks stream live.

## Vocabulary

| Term | Meaning |
|---|---|
| Component | An approved UI type in the registry (`listing-cards`, `market-trend`, …), versioned |
| Block | One instance of a component in one assistant reply: id, alias, props, state, status, owner, rev |
| Presenter | Pure server function: one tool result → a block's props |
| View | The React component that draws a block; it wraps an existing site component |

## Files

| File | Side | Role |
|---|---|---|
| `src/lib/genui/types.ts` | both (no React, no server imports) | **the contract**: blocks, specs, actions, stream events, interactions API, `ANY_TOOL`, `UI_SHOW_TOOL`, `GENUI_LIMITS` |
| `src/lib/genui/registry.ts` | both (React-free) | `COMPONENT_SPECS` + lookups (lead-owned, append-only) |
| `src/components/genui/views.ts` | client | lazy view loader per component id (lead-owned, append-only) |
| `src/components/genui/blocks/<id>/spec.ts` | both | one component's spec (zod schemas, presenters, actions …) |
| `src/components/genui/blocks/<id>/view.tsx` | client | `View` + `Skeleton` |
| `src/lib/genui/present.ts` | both, pure | `resolveView`, `skeletonFor`, `present` (fallback chain, secret masking, caps), `mergeProps`, `newBlockId`, `replyUiMeta`, `SECRET_RESULT_TOOLS`, `REGISTRY_SPECS` |
| `src/lib/genui/store.ts` | server | `ChatBlock` rows: `saveTurnBlocks`, `blocksForMessages`, `listSessionBlocks`, `getBlock`, `updateBlock`, `updateBlocksByOwner`, `addReplyBlock` |
| `src/lib/genui/interactions.ts` | server | block events (state / rerun / propose), fresh policy snapshot per event, rerun rate limit, prompt-action context note |
| `src/lib/genui/legacy.ts` | both, pure | old replies → read-only virtual blocks |
| `src/lib/genui/prompt.ts` | both, pure | the "Blocks" section of the system prompt |
| `src/lib/genui/i18n.ts` | both | chrome strings en / zh / ms (Expand, Show all, Updated below, …) |
| `src/lib/ai/chat-blocks.ts` | server | the turn's block builder: ids, aliases, events, `into` / autoMerge, `ui_show`, Stop, anchors |
| `src/lib/ai/chat-protocol.ts`, `chat-steps.ts` | server | `view` / `calls` parsing, parallel-batch rules, `ui_show` steps |
| `src/lib/ai/chat-posts.ts` | server | a carried-out card's result post gets a block (`resultBlockOfPost`: the tool's default component, or the run block of a run it started) |
| `src/components/genui/{block-renderer,message-blocks,block-expand,use-block-event}` | client | renderer + fallbacks, reply ordering, Expand dialog / drawer, action hook |
| `src/components/genui/proposal-note.tsx` | client | live status line of a change a block prepared (Prepared / Submitted / Done / Denied / Couldn't apply), "below / above / in this chat" from the card's real position, "Show card" scrolls to it; a cancelled / expired card lets the block offer its action again. Used by listing-cards, record-list, action-form, run-progress |
| `src/components/chat/result-text.tsx` | client | card result text with same-site paths as buttons (`/api/…` → "Download CSV", a page → "Open: <page>") — only when the post has no block of its own |
| `src/components/chat/chat-blocks.ts` | client | the dock's block map (highest rev wins), anchors (`replyParts`), `runBlockOf` |
| `src/app/api/ai/chat/blocks/[id]/route.ts`, `…/events/route.ts` | server | interactions API |

## Components (17)

`*` = the tool's default component (shown without a `view`); other tools only on request
(`view.component`). Roles: all = ADMIN / AGENT / USER (the assistant's actor role); a bracket narrows
one tool. Actions: n = navigate, s = site, p = prompt, st = state (saved = `persist: true`),
r = rerun (allowArgs), → = propose (write tool). Merge: `into` = accepts `view.into`; auto = autoMerge.

| Id | Shows | Tools | Roles | Actions | Merge |
|---|---|---|---|---|---|
| `data-table` | any result table (≤ 50 rows, ≤ 12 cols), header sort, 10 rows + "Show all"; options `columns`, `title` | `*` any tool with a table (fallback) | all | `sort` st (local) | into |
| `listing-cards` | site `PropertyCard`s (photo, price, save, compare); named listings first and ringed; search / saved / agent variants | `property_search`*, `saved_properties_list`*, `my_listings`* [AGENT] | all | `open` n; `save`, `addToCompare` s; `more`, `moreSaved`, `moreMine` r(limit); `sort`, `sortMine` r(sort); `compare` p; `bookViewing` → `viewing_request_create`, `enquire` → `enquiry_create` (member inline form; agents / admins get one "Open listing" link instead); `editPrice` → `property_update` (agent); `proposed` st saved | into |
| `media-gallery` | photos (≤ 12) linking to the photo, first 6 + "+n more" | `media_list`*, `media_upload`* [ADMIN], `property_get` | all | `open` n | into |
| `action-card` | the confirmation card of a prepared change (`ActionCards`) | `*` PROPOSED / PENDING_APPROVAL only — automatic, never requested | all | card buttons (`/api/ai/chat/actions`) | — |
| `bank-rates` | loan products in the /banking look, Conventional / Islamic tabs, lowest rate marked, per-row site `LoanCalculator` | `bank_rates_get`* | all | `tab`, `calculate`, `inputs` st saved; `open` n | into |
| `loan-calculator` | site `LoanCalculator` (compact) prefilled from a rate in the result or a sale listing's price | `bank_rates_get`, `property_get` | all | `inputs` st (local); `open` n | — |
| `market-trend` | chart per area / state / type (≤ 6 series), metric price / psf / volume | `market_stats_get`* (with `months`) | all | `metric` st saved; `period` r(months: 6 / 12 / 24, single series); `open` n | into, auto |
| `market-kpis` | `StatCard` tiles: transaction summary (count, averages, range, by type) or latest values of 1–4 series | `transactions_summary`*, `market_stats_get` | all | `open` n | — |
| `area-compare` | the site's `AreaTable`, links to `/areas/<slug>`, "Listings in …" chips; option `areas` (1–12 names / slugs, asked order) | `areas_list`* (arg `areas` = only the named areas), `market_stats_get` (latest AREA rows) | all | `open` n; `listings` p | into, auto (same source) |
| `listing-detail` | one listing: `PropertyCard`, photo strip, key facts, facilities | `property_get`* | all | `open` n; `save` s; `bookViewing` p | — |
| `listing-compare` | 2–5 listings in the /compare `CompareTable` (best value per row), link `/compare?ids=` | `property_get` (compare result, via the default chain) | all | `open` n | into |
| `record-list` | rows with status badges: viewings, enquiries, leads, approval queue | `appointments_list`*, `enquiries_list`*, `leads_list`* [ADMIN, AGENT], `approvals_list`* [ADMIN] | all | `open` n; `openConversation` p; `cancelViewing` → `viewing_cancel`; `answerViewing` → `appointment_update`; `replyEnquiry` → `enquiry_reply`; `leadStatus` → `lead_write`; `proposed` st saved | into |
| `action-form` | a fixed form for one write tool, prefilled by the model; submit → card | `ui_show` `{tool, values?, title?}` | all (null when the role cannot call the tool) | one propose per tool: `alert_write`, `lead_write`, `appointment_create`, `appointment_update`, `profile_update`, `property_update`, `enquiry_reply`, `enquiry_create`, `viewing_request_create` | — |
| `follow-ups` | ≤ 3 suggested next questions (≤ 60 chars) | the answer's `[[ask: q1 \| q2]]` marker, or `ui_show` `{chips}` | all | `ask` p | — |
| `run-progress` | a copilot / workflow run: phase, steps or journal, elapsed time, outcome, links | `agent_run`*, `workflow_run`* | ADMIN | `open` n; `cancel` → `run_cancel` | — |
| `map-markers` | map pins (price / active listings) + place list | `property_search`, `areas_list` | all | `open` n | into |
| `file-download` | download chip: logs CSV (rows, "admin sign-in · audited") or a saved upload (WebP size, pixels) | `logs_export`* [ADMIN], `media_upload` [ADMIN] | ADMIN | `download` n | — |

Each spec's `whenToUse` line (≤ 160 chars) is in its `spec.ts`. Field catalog of `action-form`:
`blocks/action-form/fields.ts` (the model never defines fields).

## Registry and views index

- `COMPONENT_SPECS` (registry.ts) and `BLOCK_VIEW_LOADERS` (views.ts) are **lead-owned and
  append-only**: one import + one line each, below the last entry. Block agents send their lines as
  a status-file Request and test with a temporary local entry.
- The registry is React-free (server + client); views load lazily per id, so chart / map code loads
  only when a reply shows that component.
- **One default per tool and role** (contract test). A default that declines a result
  (`present` → null) falls to the tool's other bound components in registry order, then to
  `data-table` (e.g. `property_get`: `listing-detail` → `listing-compare` for a compare result).
  A requested view that cannot show → the tool's default → `data-table` (`ui_fallback`).
- **Wildcard source:** `ANY_TOOL = "*"` (types.ts) — only `data-table` (any result with a table)
  and `action-card` (any PROPOSED / PENDING_APPROVAL) may bind it.
- **Spec files must not import `present.ts`** (cycle present → registry → specs); import
  `ANY_TOOL`, `UI_SHOW_TOOL` and limits from `types.ts`.
- `SECRET_RESULT_TOOLS` (`api_key_create`, `user_create`) never get a block; tools with secret
  args cannot be a source. The turn's secrets are masked in every block.
- `componentsForAssistant(role, enabledTools)` = components with an enabled source tool (plus
  `ui_show`) and an allowed role: switching a tool off removes its components from the prompt.

## Contracts (`src/lib/genui/types.ts`)

### Block — `UiBlock<P, S>`

| Field | Meaning |
|---|---|
| `id` | `blk_…`, generated at `block_start`, stable through stream → DB |
| `alias` | `b1`, `b2` … unique within the reply; the model refers to it (`into`, `ui_show`, `[[b1]]`) |
| `component`, `version` | registry id + props schema version (older versions go through `upgrade()`) |
| `rev` | goes up on every change; **highest rev wins** everywhere (stream, poll, reload) |
| `seq` | order inside the reply |
| `status` | live `loading` · `running` → final `ready` · `empty` · `done` · `error` · `cancelled` |
| `owner` | `{kind:"turn", step}` · `{kind:"run", ref}` · `{kind:"action", ref}` (see Storage) |
| `props` | validated by the spec's zod schema (partial while `loading`) |
| `state` | persisted user state (tab, metric, inputs, `submitted` / `proposed` approval ids …), ≤ 4 KB |
| `fallback` | plain text of the block (copy, history, error boundary, unknown component) |
| `supersedes` | a block of an earlier reply this one replaces (that one shows "Updated below") |
| `legacy` | virtual read-only block rebuilt from an old reply (never stored) |

### Component spec — `ComponentSpec<P, O, S>` (`defineComponent`)

| Field | Meaning |
|---|---|
| `id` (kebab-case), `version` (≥ 1), `title` (en / zh / ms) | identity |
| `whenToUse` | one LLM-facing line (≤ 160 chars) |
| `props` | zod object schema — always filled by a presenter |
| `options` | zod schema of `view.options` (presentation only; may reference only values in the result) |
| `state` | zod schema of the persisted user state (must accept the server's `submitted` key when it proposes) |
| `roles` | actor roles that may get the component |
| `sources` | `{tool, default?, roles?, skeleton?(args, options), checkOptions?(input, options), present(input, options)}` |
| `actions` | named `BlockAction`s the view can emit |
| `variants` | layout per width: `narrow` < 420 px, `regular` 420–599, `wide` ≥ 600 (container queries) |
| `limits` | `maxItems`, `maxBytes` (default 16 KB, ≤ 32 KB) |
| `fallback(props, lang)` | plain text in en / zh / ms, never empty |
| `replay(props, state)` | ≤ 160 chars for the model's history ("UI shown: …") |
| `merge?` | add a later step's props (`view.into`, autoMerge, rerun `append`); may throw → separate block |
| `autoMerge?` | a later step shown with this component in the same turn (default or requested without `into`) joins the turn's latest block of it (charts: one chart, several series); a merge that does not fit → separate block. Needs `merge`; never for lists whose queries must stay apart |
| `upgrade?` | read a block stored with an older version (null → fallback text) |

A presenter returns `{ props, empty? }` or `null`. It reads only `result.data / table / images /
link / running` (`summary` for fallbacks; never `secrets`), plus `args`, `role`, `language`,
`mentionedListings` and, for PROPOSED / PENDING, `action`.

### Actions — `BlockAction`

| Kind | Where | What |
|---|---|---|
| `navigate` | client | link to a site page (same-site paths only) |
| `site` | client | the site's own user action (❤ save, ⇄ compare), same API as the website card |
| `prompt` | client → `POST /api/ai/chat` with `context` | a normal, **charged** chat turn; `template` per language (`{text}`, `{slugs}` …) |
| `state` | client; server when `persist: true` | UI state; `persist: false` is never sent |
| `rerun` | server | read tool re-run without the AI, only `allowArgs`; free, 20 / min / user |
| `propose` | server | write tool → gate → confirmation card (always a card; admins: Approve / Deny at once when approval is needed) |

## Model protocol

| Form | Meaning |
|---|---|
| `{"thought","tool","args","view":{"component","options"?}}` | show this step with that component (must bind the tool for the role) |
| `"view":{"component","into":"b1"}` | merge into block b1 (same component). b1 of this reply (also a call still loading in the same batch) → `block_patch`; b1 of the **previous** reply → a new block that `supersedes` it |
| `"view":"none"` | show nothing (look-ups the user does not need) |
| no `view` | the tool's default component (or `data-table` for a table, `action-card` for a card) |
| `{"tool":"ui_show","args":{"component","options"}}` | a model-only component (`follow-ups`, `action-form`); runs in the engine, never through the gate; not a change for the honesty guard |
| `{"tool":"ui_show","args":{"tool","values","title"?}}` / `{"chips":[…]}` | shorthands → `action-form` / `follow-ups` (loose option keys are moved into `options`; `chat-steps.ts` `uiShowCall`) |
| `{"tool":"ui_show","args":{"block":"b1"}}` | show a block of the previous reply again: a new block, same component / props / state, `supersedes` the old one |
| `{"thought","calls":[{"tool","args","view"?}, …]}` | parallel batch: max **3** (`MAX_PARALLEL_CALLS`), **read** tools only; a write or a 4th call is refused (step ERROR "…call it on its own"), the others run concurrently. One AI call |
| `[[b1]]` in the answer | anchor: the block renders there. First anchor per stored block kept; unknown / repeated anchors, anchors of unstored blocks and of `action-card`s removed. History and guards see the text without anchors |
| `[[ask: q1 \| q2]]` in the answer | ≤ 3 follow-up questions (≤ 60 chars) → a `follow-ups` block under the answer; the marker is removed from the text (`withoutAskMarker`) |

- An invalid view / `into` / option never fails the step: default component + engine check
  `ui_fallback`; a merge records `ui_merge` (`meta.engineChecks`). Tolerated slips: `view` inside
  `args` moves to the top level; `into` inside `view.options` moves to the view. A call the model
  wrote only in its **reasoning** while the answer just announces it (≤ 400 chars, no question) is
  run (`stepInReasoning`, chat-protocol.ts).
- Prompt section (`uiPromptSection(role, enabledTools)`, ~1.9K chars for the Console assistant):
  "Blocks" rules (the result is on screen → the takeaway, ≤ ~120 words, refer to the block), the
  `view` syntax, `ui_show`, anchors, `[[ask: …]]`, and one line per reachable component (tools,
  "(automatic)", enum options, "Can merge into"; `whenToUse` only where the model must choose).
  `action-card` is never offered; empty when no component is reachable (prompt as before GenUI).
- **Placement wording:** blocks without an anchor are drawn **below** the answer, confirmation
  cards **above** it. `withBlockPlacement` (chat-blocks.ts, English answers) rewrites "the chart /
  table … above" to "below" for un-anchored answers and "the card below" to "the card above" when
  the turn prepared a change.
- **Unasked-change guard:** when the user only asked a question and the model calls a write tool,
  the engine nudges once (`unasked_change_nudge` in `meta.engineChecks`); then the model decides.
- The step's TOOL_RESULT gets ` [shown to the user as b1 listing-cards: do not repeat its rows in
  the answer]` (or "added to b1").
- History: the latest reply with `meta.ui` adds one `UI shown: b1 listing-cards (…); …` line
  (≤ 300 chars, from `replay`) — never props.
- Prompt actions: the user message is stored as typed with `meta.context {blockId, alias,
  component, action, note}`; the model gets one wire-only line
  `[Platform: the user pressed "compare" on b1 listing-cards (<replay>) — slugs: a, b]` (only payload
  values that occur in the block's props, ≤ 300 chars). Bad context → 400 / 403 / 404
  `INVALID_CONTEXT`.
- Limits: ≤ 12 blocks per reply.

## Stream events (NDJSON of `POST /api/ai/chat`)

Existing events are unchanged. Added:

```jsonc
{"type":"block_start","block":{…UiBlock, "rev":0, "status":"loading", "props":{"expected":8}}}
{"type":"block_patch","id":"blk_…","rev":2,"set":{"props":{…}}}
{"type":"block_end","block":{…full UiBlock, "status":"ready"|"empty"|"error"|"cancelled"|"running"}}
```

| Case | Order |
|---|---|
| step with a known component | `step_started` → `block_start` (skeleton, rev 0 — sent only when the gate actually runs the tool, `GateInput.onExecute`; a step that becomes a card or is refused never shows a result skeleton) → `step_finished` → `block_end` (rev 1, ready / empty) |
| component decided after the tool ran (`data-table` for a table, `action-card` for a card) | `step_started` → `step_finished` → `block_end` only |
| `into` / autoMerge | `block_patch` of the earlier block **after** the step's `step_finished` |
| refused / failed step, or nothing could show the result | `block_end` status `error` (the dock removes it; never stored) |
| Stop | `block_end` `cancelled` for loading blocks (never stored) |
| parallel batch of N | all `step_started` (+ `block_start`) in call order, then `step_finished` / `block_end` per call in call order; step indexes consecutive |
| started background run | `block_end` status `running`, owner run (stored with the reply) |
| final | `message` event with top-level `blocks: UiBlock[]` (seq order, secret-masked, no `source`); blocks re-presented with the answer's `mentionedListings` may carry rev + 1 (no extra event) |

The client applies events with `applyBlockEvent()` (stale revs ignored).

## Storage — `ChatBlock` (Prisma)

One row per block, deleted with its session or its reply (cascade, so "Clear history" removes
them). Columns: `id`, `sessionId`, `messageId?` (null only while the turn runs), `turnId` (the user
message), `alias`, `seq`, `component`, `version`, `rev`, `ownerKind` (TURN / RUN / ACTION),
`ownerRef?`, `status` (upper case), `props` (JSON ≤ 32 KB; larger → `{}` + fallback), `state?`
(JSON ≤ 4 KB), `fallback`, `source?` (`{tool, step, args}` masked — reruns and audit), `supersedes?`,
`createdAt`, `updatedAt`. Indexes: `(sessionId, updatedAt)`, `messageId`, `(ownerKind, ownerRef)`.

| Owner | Ref | Writes props / status |
|---|---|---|
| `turn` | — (`turnId`) | the live turn; its finished blocks are saved once with the reply (`saveTurnBlocks`; loading / error / cancelled never stored). Reruns write as this owner |
| `run` | WorkflowRun id or copilot token `cop_…` | the run's writer (`updateBlocksByOwner`) |
| `action` | approval id | the approval's `action-card` (the card reads its live status itself) |
| user | — | `state` only, blocks of their own sessions, through the interactions API |

- **Concurrency:** every update is `updateMany where {id, rev: baseRev, owner condition}`. On a miss
  a commutative change (state-only merge, or a run's own update) is re-applied once on the current
  rev; anything else → `conflict` with the current block. State is merged shallowly.
- **Earlier replies are never edited by a later turn:** `into` / `ui_show {block}` create a new block
  with `supersedes`. Blocks added after the turn (a form's card) go to the same reply with the next
  alias / seq and their id appended to `meta.ui` (`addReplyBlock`).
- **Result posts:** when an approved / confirmed card is carried out, its result post
  (action-runner → `chat-posts.ts`) gets one block presented through the registry like a turn's step
  (the tool's default component — e.g. `file-download` after `logs_export`, `data-table` for a
  table; owner turn, `meta.ui` on the post), or the run's `run-progress` block when it started a run.
  Secret results and plain-text results get none.
- A reply with blocks has `meta.ui = { v: 1, blocks: [ids] }`; without it → legacy adapter.
- Session read: `GET /api/ai/chat/sessions/[id]` adds `blocks` + `blocksAt`;
  `?blocksSince=<iso>` returns only blocks changed since (invalid date = all).

## Interactions API

| Request | Response |
|---|---|
| `GET /api/ai/chat/blocks/[id]` | 200 `{ block }`; 404 unknown, legacy or another user's |
| `POST /api/ai/chat/blocks/[id]/events` `{ action, payload?, baseRev }` | 200 `{ block, created?, action? }` or `{ error, code, block? }` |

| Kind | Payload | Server |
|---|---|---|
| `state` (persist) | the state patch | merged into the stored state; the merged state must pass `spec.state` (≤ 4 KB) |
| `rerun` | only `allowArgs` keys, + reserved `append: true` | the read tool runs through the gate with the **current** assistant profile on the stored `source.args` + payload; presented with the block's own options kept (metric, title, sort — `optionsKeptIn`); props replaced (or merged with `spec.merge` when `append`), `source.args` updated (the next "more" continues), rev + 1; empty → status `empty`. Free; 20 per 60 s per user |
| `propose` | the write tool's args (form values / row id) | gate: members / agents `confirmChanges: "always"`; admins `"when_required"` + `reviewAllowedWrites` (gate.ts) — a write the matrix ALLOWS is still a Confirm card, one that needs APPROVAL goes straight to PENDING (Approve / Deny on the card). Response `block` (state `submitted` = approval id), `created` = the `action-card` block (owner action, same reply; reused when the approval already has one), `action` = the proposal |

| Status / code | When |
|---|---|
| 400 `invalid_action` | no such server action (client kinds and `persist: false` are never sent) |
| 400 `invalid_payload` | malformed body, arg outside `allowArgs`, state fails the schema or too large |
| 403 `forbidden` | assistant off / not allowed, component not allowed for the role, gate FORBIDDEN (tool off) |
| 404 `not_found` | unknown, legacy or another user's block |
| 409 `conflict` | stale `baseRev` (body has the current block; rare for state, which is merged and retried) |
| 422 `tool_error` | gate ERROR / preflight failed — `error` is the reason, shown in the form |
| 429 `rate_limited` | rerun over 20 / min (in-memory per server) |

No credits are charged for block events. Dock side (`use-block-event.ts`): `state` is optimistic;
200 updates the block and adds `created` blocks after it (their cards are watched like reply
cards); 409 replaces the copy with the server's block; 429 and other failures toast; 422 / 400
`invalid_payload` show inline. Consecutive actions use the newest rev. Views are read-only for
legacy blocks and while the reply's turn runs. After a propose the view shows `ProposalNote`
(live card status and where the card is, "Show card"); a cancelled / expired card re-enables the action.

## Run progress lifecycle (`run-progress`)

1. `agent_run` / `workflow_run` return `running: true` + `data {kind: "run_progress", runKind, runRef, …}`.
2. The engine stores the block with the reply: owner `{kind:"run", ref: runRef}`, status `running`.
   When the admin assistant asked first (card), the action-runner's result post carries the block
   (`chat-posts.ts`, `meta.ui`).
3. `blocks/run-progress/run-writer.ts` (server only) writes full snapshots through
   `updateBlocksByOwner`: one write in flight, progress throttled to 1.5 s, the final one always
   last, waits up to 6 min for the stored block, never throws. Workflows report through
   `startWorkflowRun(id, trigger, hooks?)` `onProgress` (never awaited, errors swallowed); copilot
   journals are read live.
4. End: status `done` for every outcome, `props.phase` running → success / partial / failed /
   cancelled. The result post has `meta.blockRef` (+ `blockId`): when that block is in the chat the
   dock shows one quiet line "Result is in the progress card above".
5. Cancel run → `run_cancel` card; the block shows "Cancelling…" (a stale run's block is closed).
6. The dock polls `?blocksSince` every 4 s for 5 min while a block is loading / running, then 10 s /
   60 s. A run cut by a server restart stays `running`; the view notes "no progress" after 3 h.

## Legacy adapter (old replies)

Replies without `meta.ui` render through `legacyBlocks({id, content, meta}, {lang, role})` — virtual,
read-only (`legacy: true`), never stored, the old dock's exact rules and order:

1. `media-gallery`: up to 3 tool photos (for replies that name listings, only the named ones);
2. `listing-cards`: the featured listing — the first named listing (`mentionedListings`), or for
   older replies the first listing of the last search — drawn as the old "Featured listing" box;
3. `data-table`: each non-empty step table, none when the answer has its own markdown table.

Action cards, the old "awaiting approval" notice and link chips are not blocks (drawn from
`meta.tools`). An unregistered component keeps the fallback text.

## Dock rendering

- `message-blocks.tsx` puts a reply's blocks in `seq` order after the answer text; blocks with an
  anchor render inside the text (`[[b1]]` hidden while typing, removed on Copy); errors are dropped,
  and an `action-card` whose approval the reply already shows as a step card is not repeated.
- `block-renderer.tsx` draws the view, the skeleton while loading, or the fallback text (unknown
  component, role not allowed, version not upgradable, props failing the schema, empty result,
  throwing view). The block root is an `@container`; Expand (`block-expand.tsx`) shows the wide
  layout in a Dialog (desktop) or nested Drawer (phone). A superseded block shows "Updated below".
- A prompt action's user message shows a small chip with the component title.

## How to add a component

1. `src/components/genui/blocks/<id>/spec.ts` — pure TypeScript (zod only, no `"use client"`, no
   DB, **no import of `present.ts`**): `export const <name>Spec = defineComponent<P, O, S>({…})` with
   schemas, `sources` + presenters, `actions`, `roles`, `variants`, `limits`, `fallback`, `replay`
   (+ `merge` / `autoMerge` / `upgrade`). One default per tool and role.
2. If the tool only returns formatted strings, add an **additive** `data: {kind, …}` with raw values
   to its executor (never change `summary` / `table` / `images` / `link`; compare the model text
   before / after on a DB copy). Existing kinds: `property_cards`, `property_detail`,
   `property_compare`, `market_series`, `summary` (+ `byType`), `loan_products`, `areas`,
   `records`, `run_progress`.
3. `src/components/genui/blocks/<id>/view.tsx` — `"use client"`; wrap the **existing** site
   component (move it to `src/components/…` first if it lives in a route's `_components/`, no
   shim, page DOM unchanged); export `View` (`BlockViewProps`) and `Skeleton`; container queries
   (`@[420px]:`, `@[600px]:`); 44 px touch targets; texts en / zh / ms.
4. Tests: `tests/genui/<id>.test.ts` + fixtures `tests/genui/fixtures/<tool>[.variant].json` — real
   `ToolResult` JSON captured from the executor on a DB copy (or `{tool, args, role, outcome,
   result | action}`; `ui_show` fixtures name their component in `args.component`). Helpers:
   `fixtures/load.ts` (`presentFixture`, `testBlock`, `renderView`, `renderSkeleton`),
   `fixtures/render-context.tsx` (`withBlockProviders`).
5. Ask the lead for the two index lines (registry + views); test with a temporary entry and remove it.
6. Add the row to the Components table above. The prompt section needs no edit (built from the registry).

Checks: `bun test tests/genui`, `bunx tsc --noEmit -p .`, `bunx tsc -p tests` (only the 3 known
vendor-kit errors), eslint on the touched files.

The registry contract test (`tests/genui/registry.test.ts`) checks every spec: unique kebab-case
id, version ≥ 1, `whenToUse` ≤ 160 chars, titles / variants / fallbacks in all languages, at most one
default per tool and role, only `data-table` / `action-card` bind `*`, source tools exist and handle
no secrets, roles reach a source tool, `rerun` targets read tools with known args, `propose` targets
write tools, prompt templates in all languages, `autoMerge` needs `merge`, ≥ 1 fixture per spec,
fixture props pass zod within `maxBytes`, replay 1–160 chars, **no invented numbers** (every number in
props appears in the fixture; small integers allowed as counts), a declining presenter only when the
table or the default chain shows the result, and the view and skeleton render through
`react-dom/server`.
