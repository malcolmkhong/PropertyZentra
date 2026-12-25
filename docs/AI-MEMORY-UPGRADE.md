# AI Memory Upgrade Tracker

Status: complete locally — M0–M4 and the UI/UX transparency layer done 2026-12-22; R8 agency membership/sharing hardening done 2026-12-25; Phase 1 chat memory controls (header badge, notice Undo, context memory tab, chat forget) done locally 2026-12-25; future expansions listed separately
Created: 2026-12-21  
Related: `docs/REMAINING-TASKS.md`, `docs/CRON-JOB-DECISIONS.md`, `src/features/memory/CLAUDE.md`  
Research baseline: 2026 vendor documentation and engineering evidence (links at bottom)

## Objective

Upgrade AI memory from a governed passive fact store into a closed-loop, continuously improving system:

**extract → validate → consolidate → retrieve → use → observe feedback → revise / expire / evaluate**

Constraints:

- keep Postgres as the system of record;
- reuse the existing consent, scope, audit, provider runtime and job ledger foundations;
- keep memory provider-neutral; no vendor lock-in;
- no new infrastructure without a measured need;
- no new cron job without owner approval per `docs/CRON-JOB-DECISIONS.md`;
- preserve the current privacy invariant: chat-derived facts stay hidden from chat until confirmed, unless an explicit opt-in policy is approved.

## Progress summary

| Phase | Status | Verification |
| --- | --- | --- |
| M0 — Research and architecture review | done 2026-12-21 | Vendor docs and code audit completed; this tracker created |
| M1 — Correctness and observability | done 2026-12-21 | Local migration applied; targeted flows and integration tests pass |
| M2 — Autonomous capture and consolidation | done locally 2026-12-21 | Local migration applied; consolidation integration, account/admin flows pass |
| M3 — Retrieval, context and feedback | done locally 2026-12-22 | Query-aware layered retrieval, fenced summary replay, agent/agency read scopes, Sources feedback/correction UI and chat-flow eval pass locally |
| M4 — Evaluation and metrics | done locally 2026-12-22 | 12 golden evals pass, metrics/shadow admin surface and lexical-retrieval decision verified |
| UI/UX transparency layer | done locally 2026-12-22 | Reply memory chip with champagne-gold shimmer, draft suggestion notice, role-scoped memory screen, context note and admin revision timeline verified locally |

## Research baseline

### Existing capabilities in PropertyZentra

- Isolated scopes and deny-by-default access checks in `src/features/memory/permissions.ts`.
- Consent-gated reads and writes (`AI_MEMORY`, `AI_PROCESSING_INTERNAL`), prompt screening and fenced untrusted memory blocks.
- Account memory UI for create, confirm, edit, undo, renew and delete.
- `AiMemoryEvent` audit rows, admin reason-gated access, data-rights export, deletion fulfilment and retention cleanup.
- Provider-neutral completion path (`runAiCompletion`) with operation labels, model/provider overrides, gateway routing and `AiUsageLog`.
- Approved job ledger with atomic claims, retries and dead-letter handling.

### Production-ready patterns observed at Google, Anthropic and OpenAI

| Pattern | Source | Implication for this upgrade |
| --- | --- | --- |
| Async memory extraction separate from the chat turn | Anthropic commerce agent guide; OpenAI Agents SDK sandbox memory; Google Memory Bank `IngestEvents` | Keep the reply latency-free; extract after the response from user and assistant text only |
| Consolidation with revisions instead of overwrite | Google Memory Bank revisions; Anthropic Managed Agents memory versions; Anthropic Dreams | Add immutable revisions and `superseded` lineage; make changes reviewable and reversible |
| Progressive-disclosure retrieval | Anthropic three-layer read; OpenAI Agents SDK `memory_summary.md` / `MEMORY.md` / rollout summaries | Use a small pinned layer, a per-turn relevant layer, and an optional lookup layer |
| User-visible memory sources and feedback | OpenAI ChatGPT Memory summary and Sources | Expose why a memory was used; allow relevant / not relevant / correction |
| Memory poisoning and write-path controls | Anthropic Managed Agents memory warning; Google Memory Bank prompt-injection warning | Screen on write; fence on read; never extract from tool results or third-party content by default |
| Evaluation as a first-class part of memory | OpenAI in-house data agent Evals API; Anthropic commerce agent evals | Add golden memory scenarios before enabling automatic activation |

### Research concepts — not production-ready dependencies

- External memory moves the continual-learning bottleneck to memory access; abstract procedural memories transfer better than detailed trajectories, and negative transfer can hurt hard cases (arXiv 2604.27003).
- Memory-centric continual learning separates the inner loop that updates memory state from the outer loop that refines memory-management policies from feedback; evaluate retention, adaptation and transfer, not recall alone (arXiv 2610.29357).
- Modular memory combines in-context adaptation with stable in-weight updates (ICML 2026 position paper).
- These are design guidance only. Do not add model fine-tuning, learned memory policies or autonomous self-modification in this upgrade.

### Proposed improvements

1. Keep Postgres and the existing provider runtime; add a memory lifecycle layer.
2. Extract and consolidate asynchronously through the existing `AiJobLedger` or post-response work; do not add a new cron without approval.
3. Add immutable memory revisions and explicit lifecycle timestamps.
4. Replace static top-20 retrieval with relevance plus confidence, recency and usage scoring.
5. Add feedback and golden memory evals before enabling any automatic activation.
6. Keep vendor managed-memory services optional adapters only; never dual-write or make them the primary store.

## Current gaps (audited 2026-12-21)

| Area | Evidence | Gap |
| --- | --- | --- |
| Capture | `src/lib/ai/chat-turn.ts` only recognises explicit `remember that ...` | No automatic extraction of preferences, corrections, constraints or outcomes |
| Draft safety | `proposeMemory()` updates the same unique key and writes `status: "draft"`, `confidence: 0.5` | A draft proposal can downgrade an active fact and hide it from chat |
| Retrieval | `readMemory()` orders by confidence, `lastUsedAt`, `updatedAt` and takes 20 rows | No relevance to the current message; `lastUsedAt` and `useCount` are never updated; an oversized first fact can exceed the token cap |
| Consolidation | Unique-key upsert; `superseded` is never written; `compressMemory()` is unused and tombstones extra rows | No merge, contradiction handling, revision history or safe rollback |
| Undo | `undoMemory()` restores status only | Value and expiry edits cannot be rolled back reliably |
| Expiry | `expireMemory()` is called only from the account memory `GET` route | Expired active rows can remain active forever and escape retention deletion |
| Tombstones | `forgetMemory()` has no `deletedAt`; retention uses `updatedAt` | The tombstone clock is implicit; purged tombstones can allow relearning |
| Categories | Every fact defaults to 180 days, including `temporary` | No per-category TTL or structured profile policy |
| Agency scope | `resolveChatMemoryScope()` returns one private scope | Agency memory exists in `permissions.ts` but is not wired into agent chat |
| Summaries | `AiChatSummary` exists but is never replayed into chat | No rolling summary or provider-neutral compaction in prompts |
| Feedback | No retrieval feedback or memory quality metrics | The learning loop is open; no measure of whether memory helped or hurt |
| Admin edit | `updateAdminMemory()` writes `sourceType: "user_edit"` and does not screen the value | Provenance is misleading and admin edits bypass prompt screening |
| Evals | Flow tests cover consent, isolation and CRUD | No extraction, conflict, staleness, poisoning, retrieval or answer-change evals |

## Target architecture

```text
Chat turn
  ├─ Read path
  │    policy + consent → scope resolver → retriever
  │      layer 1: pinned/core facts (small, always in prompt)
  │      layer 2: per-turn relevant facts (query-aware)
  │      layer 3: optional read-only lookup tool
  │    → token-budget packing → fenced UNTRUSTED_DATA block
  │    → batched useCount / lastUsedAt update
  │
  └─ After response
       extractor (user + assistant text only; never tool results)
       → structured candidate → screener → policy
       → consolidation (ADD / UPDATE / MERGE / SUPERSEDE / NOOP)
       → immutable revision → audit row → draft or policy-approved active

Maintenance
  expiry sweep → retention cleanup → optional consolidation pass
  bounded batches, idempotent, audited; new cron only with owner approval

Feedback / evaluation
  user relevance / correction + retrieval metrics + golden evals
  → tune retrieval score, confidence thresholds, topics and TTLs
```

### Module boundaries

| Module | Responsibility | Implementation choice |
| --- | --- | --- |
| `MemoryPolicy` | Topics, categories, per-type TTL, auto-activation rules, confidence thresholds, token budgets, scope rules, sensitive-data rules | Pure server module extending existing consent and scope helpers |
| `MemoryStore` | Scoped CRUD, active retrieval, revisions, lifecycle operations | Interface with `PostgresMemoryStore` as the only default adapter |
| `MemoryExtractor` | Bounded conversation text → structured candidates with evidence quotes | Provider-neutral `runAiCompletion()` call (`memory:extract`), strict JSON validation and deterministic fallback |
| `MemoryConsolidator` | Compare candidates with existing facts; choose ADD/UPDATE/MERGE/SUPERSEDE/NOOP; write revision | Existing job ledger or post-response trigger; idempotency key; per-scope advisory lock |
| `MemoryRetriever` | Build the three prompt layers and score facts | Postgres matching first; lexical relevance, confidence, recency and usage; embeddings only after measured need |
| `MemoryLifecycle` | Statuses, revisions, expiry, retention, tombstones, export and delete | Extend existing retention and data-rights flows |
| `MemoryEvaluator` | Golden fixtures, metrics and feedback aggregation | Existing test and analytics layers; no new service |
| `MemoryContext` | Rolling summary and prompt packing | Upgrade `chat-summary`; feed a fenced digest into chat context |

### Proposed schema changes

- `AiMemory` additions: `deletedAt`, `supersededAt`, `supersededBy`; start writing existing `lastUsedAt` and `useCount`; add a composite retrieval index covering scope, assistant, namespace, status and expiry.
- New `AiMemoryRevision` table: immutable snapshot per mutation with memory id, revision number, status, key, value, category, confidence, source type, source chat/message, reason, actor and timestamp.
- Keep `draft` for unconfirmed facts. Add a separate candidate queue only if extraction volume requires it.
- No new vector database or embedding table in the first implementation.

### Provider policy

| Layer | Decision |
| --- | --- |
| Model calls | Use existing provider registry and gateway. Configure workload-specific model refs for extraction, consolidation and summarization. Record every call in `AiUsageLog`. |
| Memory storage | Postgres is the system of record. Anthropic Memory Stores and Google Memory Bank remain optional adapters, not primary storage. |
| Context compaction | Build provider-neutral rolling summaries first; adapt provider compaction only if a runtime needs it. |
| Background work | Reuse `AiJobLedger` and the approved job pattern. Add a nightly consolidation job only after an owner-approved cron decision. |
| Vendor APIs | If added later, keep them behind `MemoryStore`; no dual-write and no leakage of vendor paths/scopes into domain logic. |

## Work plan

### M0 — Research and architecture review — done 2026-12-21

- [x] Review 2026 Anthropic, OpenAI and Google memory documentation and engineering evidence.
- [x] Audit current memory services, chat integration, retention, data rights, admin governance and provider runtime.
- [x] Separate existing capabilities, production-ready patterns, research concepts and proposed improvements.
- [x] Create this tracker and link it from the project router.

### M1 — Correctness and observability — done 2026-12-21

- [x] M1.1 Stop `proposeMemory()` from downgrading an active fact to a draft; record a conflict event or revisioned candidate instead.
- [x] M1.2 Update `lastUsedAt` and increment `useCount` for facts actually selected by retrieval; batch writes after the turn.
- [x] M1.3 Enforce the token cap: truncate or skip an oversized fact instead of always keeping the first row.
- [x] M1.4 Run an expiry sweep inside the retention job before deleting expired rows; add explicit `deletedAt` for tombstones.
- [x] M1.5 Add category-based TTL policy (`temporary` short-lived; preferences/habits default; explicit profile facts eligible for longer or reviewed expiry).
- [x] M1.6 Screen admin-edited memory values and preserve `admin_explicit` provenance instead of writing `user_edit`.
- [x] M1.7 Add tests for draft/active conflict, usage counters, token-cap packing, expiry sweep and admin screening.

**Implementation notes:** Migration `20261221120000_memory_lifecycle_m1` adds nullable `AiMemory.deletedAt`. `proposeMemory()` writes audit action `proposed_conflict` and throws `MemoryConflictError` for live active keys. Category TTLs: temporary 7d, preference/habit/style 180d, fact 365d. `recordMemoryUsage()` uses raw SQL to bump `lastUsedAt`/`useCount` without moving `updatedAt`, invoked once in `completeChatTurn()`. Retention sweeps active expired facts to `expired` in bounded batches before pruning, reporting `markedExpired`. Admin edits require strict prompt screening and store `admin_explicit`.

**Acceptance:** an active fact cannot be hidden by a draft; used facts gain usage metadata; expired rows are swept without requiring an account-page visit; admin edits are screened and correctly attributed; existing memory flows stay green.

### M2 — Autonomous capture and consolidation — done locally 2026-12-21

- [x] M2.1 Add `AiMemoryRevision` and revision writes for create, edit, confirm, supersede, delete and restore.
- [x] M2.2 Add an async extractor after the chat response; read only user and assistant text, never tool results, system prompts or third-party content.
- [x] M2.3 Define a strict candidate schema: `key`, `value`, `category`, `confidence`, `evidenceQuote`, `sourceMessageIds`, proposed action and reason.
- [x] M2.4 Implement consolidation decisions: ADD, UPDATE, MERGE, SUPERSEDE, NOOP and tombstone rejection.
- [x] M2.5 Write contradictory facts as `superseded` with `supersededBy`; never delete history during consolidation.
- [x] M2.6 Keep chat-inferred facts as drafts by default; add automatic activation only as an explicit opt-in policy after evals.
- [x] M2.7 Reuse the job ledger or post-response work with an idempotency key and per-scope lock; add manual "Consolidate now" for account/admin.
- [x] M2.8 Verify extraction reads no tool results and that prompt-injection text cannot become an active memory.
- [x] M2.9 Verify tombstoned keys stay blocked; verify deterministic fallback when no provider or consent is available.

**Implementation notes:** Migration `20261221130000_memory_lifecycle_m2` adds `AiMemory.supersededAt`, `AiMemory.supersededBy`, the `AiMemoryRevision` table (FK cascade on owning fact) and a scoped retrieval index. `revisions.ts` snapshots create/edit/confirm/restore/delete/supersede; admin edits and deletes also write revisions. `candidate.ts` enforces the strict candidate schema, strict screening, allowed source ids and exact evidence-quote grounding. `extraction-gate.ts` skips provider extraction for greetings/transient questions unless the user message carries a durable preference/fact/constraint/correction cue; explicit `remember that …` stays deterministic and manual consolidation can force the provider. `extraction.ts` reads only stored USER/ASSISTANT text; otherwise `runAiCompletion()` runs `memory:extract` with fenced untrusted blocks after the gate passes. `consolidation.ts` runs under a per-scope `pg_advisory_xact_lock`, keeps inferred facts as drafts, archives active conflicts as `superseded` rows with `supersededBy` and key `superseded:<id>`, and rejects tombstones with `consolidation_blocked`. `chat-consolidation.ts` skips failed/partial/stopped replies. `POST /api/ai/chat` schedules post-response consolidation via `after()` only when memory consent and the local durable-signal gate allow it; account and admin screens/endpoints expose manual `Consolidate now`. Retention prunes aged `AiMemoryRevision` rows and FK cascade cleans revisions with purged facts. Automatic activation remains off.

**Acceptance:** a real conversation produces a reviewable candidate without adding turn latency; a corrected preference supersedes the old fact with a revision; a forgotten key never returns; no tool result or injected instruction becomes memory.

### M3 — Retrieval, context and feedback — done locally 2026-12-22

- [x] M3.1 Replace static top-20 retrieval with query-aware scoring: lexical match, confidence, recency, usage and category priority.
- [x] M3.2 Implement the three-layer read: pinned/core facts, per-turn relevant facts and optional read-only lookup.
- [x] M3.3 Replay a rolling chat summary into context as fenced data; upgrade `chat-summary` to support provider-neutral compaction.
- [x] M3.4 Wire agency scope into agent chat with explicit read rules and isolation tests.
- [x] M3.5 Add a memory Sources view and feedback actions: relevant, not relevant, why this memory, correction.
- [x] M3.6 Log retrieval and feedback events without storing secret values in logs or audit metadata.
- [x] M3.7 Add a real chat-flow eval proving a retrieved memory changes the answer and an irrelevant fact is not injected.

**Implementation notes:** `retrieval.ts` scores active facts per message (lexical key/value match, confidence, recency, usage and category priority), pins core facts (`useCount >= 2`, max 2), adds query-relevant facts and packs prompt lines inside the token cap; `lookupMemory()` is the optional layer-3 read-only query and writes nothing. `chat-memory-context.ts` resolves agent chat reads to private `AGENT_WORK` plus membership-resolved `AGENCY_WORK` when the agency rule is enabled, while other assistants stay isolated. `POST /api/ai/chat` refreshes the rolling summary after the response only when the pre-response cadence prediction in `chat-summary/cadence.ts` says it can be due, and the service still requires 10 new eligible messages since the saved summary boundary, so trivial turns register no `after()` work, write no rows and call no provider; `chat-summary` replays the latest digest as a fenced `history` data block and attempts provider-neutral `chat:summarize` compaction only when enabled, provider-ready and both AI processing consents are active, falling back deterministically. `feedback.ts` records per-scope `retrieved` events with ids/layer/score only and feedback events with memory id/verdict only; `/api/account/memory/sources` and `/feedback` plus the account memory screen expose why-this-memory, Relevant, Not relevant and inline correction. No schema migration is needed for M3.

**Acceptance:** retrieval uses the current message and usage data; the prompt stays inside budget; a member can see and correct a used fact; agent/agency isolation still passes.

### M4 — Evaluation and metrics — done locally 2026-12-22

- [x] M4.1 Add golden memory evals: explicit and implicit extraction, contradiction, duplicate merge, tombstone resistance, tool-output exclusion, prompt-injection fencing, scope leakage, expiry and data export/delete.
- [x] M4.2 Add memory metrics: extraction acceptance, conflict rate, stale ratio, retrieval hit rate, memory token cost and eval pass rate.
- [x] M4.3 Run shadow mode before enabling any automatic activation; compare candidate behavior with current drafts.
- [x] M4.4 Evaluate lexical retrieval first; add embeddings/pgvector only if metrics show missed relevant facts.

**Implementation notes:** `evals.ts` owns 12 golden scenarios isolated by a unique run id, cleaning up users, memories, revisions, events, consents, sessions and messages after each run; `bun run eval:memory` executes them explicitly, prints the report and exits non-zero on failure, and stores only aggregate pass counts in Setting `memoryEvalReport` (no fact values). `metrics.ts` + `GET /api/admin/data/memory/metrics?days=30` report fact status/stale ratio, proposal acceptance, conflict rate, tombstone blocks, retrieval events/unique facts/hit rate/average token cost (retrieval event metadata now records `totalTokens`), shadow decisions/would-activate/agreement, and the stored eval pass rate; missing data stays `null` and retrieval samples cap at 5,000 with `sampled: true`. `consolidation.ts` logs `shadow_candidate` events for every non-NOOP outcome comparing a hypothetical activation (`confidence >= 0.8`, non-temporary) with the current draft-only behavior; activation remains disabled. The admin Memory Governance screen renders the metrics panel with no fact values. Lexical retrieval is evaluated by the scope/relevance evals and retrieval metrics; no embeddings or pgvector table is added because there is no measured miss-rate evidence yet. No schema migration is needed for M4.

**Acceptance:** evals protect extraction, consolidation, retrieval and deletion behavior; metrics show whether the loop improves answers; no optional adapter is required for the default path.

### UI/UX transparency layer — done locally 2026-12-22

This layer exposes the memory system through meaningful feedback and transparency only; it adds no decorative elements beyond the requested memory-chip shimmer.

- **Reply memory chip:** `completeChatTurn()` stores safe `meta.memory` (`used: [{id, layer, source}]`, `totalTokens?`, `summaryUsed?`), never fact values, through `chatReplyMemoryMeta()` in `chat-memory-context.ts`. `MemoryChip` renders role/source labels (`Memory used`, `Agent memory`, `Agency shared`, `Agent + agency`, `Admin memory`) and a champagne-gold text shimmer when the chip appears or its popover opens; `prefers-reduced-motion` falls back to static gold. Opening the popover reads the caller-owned `/api/account/memory` list, shows current fact value/key, layer badge (`Pinned`/`Relevant`), source badge (`Agency shared`/`Admin personal`), `Memory removed` for deleted facts, and a `Review memory` link to `/account/home-search`.
- **Draft suggestion notice with Undo:** `GET /api/account/memory/activity?sessionId=` verifies an owned ChatSession, returns only pending draft ids/keys/count from that session's server-derived write scope (empty when `AI_MEMORY` consent is withdrawn, never values), and returns 404 for another user's session. `DELETE /api/account/memory/activity {sessionId}` tombstones those pending drafts for Undo. `useDockTurn` polls at 1.6 s / 3.8 s / 7 s after a reply only when the server reply carries `memoryPending`; `useChatSession` restores the notice on full load and preserves it across refreshes. `chat-scroll.tsx` renders a quiet inline notice (`Memory suggestion ready` / `{count} memory suggestions ready` with `Review memory` and `Undo`), not a modal or toast. Automatic extraction stays draft-only; Undo removes suggestions, never activates or edits active facts.
- **Account memory screen:** `/account/home-search` shows the role-scoped tabs returned by `/api/account/memory` (Home search, Investor portfolio, Agent private, Agency shared, Admin personal), warns on Agency shared that changes affect teammates, keeps the preference fields for Home search, adds a generic key/value/category form for other scopes, shows namespace badges on pending/active/source rows, and labels the page and consent copy `AI memory`. `permissions.ts` includes `ADMIN_PERSONAL` in the account-manageable namespaces but only through server-derived scopes for ADMIN. The same shared client now powers `/agent/memory`; Agency shared requires a resolved `AgencyMembership` with admin-enabled sharing, and permitted agents propose drafts (`Propose` → `Confirm & share`) that write `AgencyMemoryAudit` rows.
- **Agency sharing rules (R8):** migration `20261225000000_agency_memory_membership` adds `Agency`, `AgencyMembership` and `AgencyMemoryAudit`; migration `20261225000010_agency_memory_scope_id_backfill` remaps legacy free-text agency scope ids to `Agency.id`. `permissions.ts` ignores `User.agency` and reads only membership fields. `/api/admin/data/memory/sharing-rules` and `AgencySharingRules` toggle agency sharing, grant/revoke per-agent `canShareMemory`, assign approved agents, and write `memory_sharing_rule_update` audit rows.
- **Phase 1 chat memory controls (2026-12-25):** `/api/ai/chat/capabilities` returns `memory: { enabled, activeCount }`; `dock-header.tsx` renders the server-derived memory status badge (`Memory on · N` / `Memory off`) and opens History → Context → Memory. `context-panel.tsx` has Summary and Memory tabs; `context-memory-tab.tsx` loads `GET /api/account/memory/session?sessionId=` for active facts visible to that assistant (ownership, consent and server-derived read scopes), shows value/key/scope/source/confidence/usage/last-used, edits via `PATCH /api/account/memory/[id]`, forgets one fact via `DELETE /api/account/memory/[id]`, and calls `DELETE /api/account/memory/session?sessionId=` for `Forget what you told me in this chat`. Session forget tombstones facts whose `sourceChatId` matches the owned chat in its write scope; agency-scoped rows stay read-only without explicit sharing permission. Summary tab retains `Included as context in new replies` and `Manage memory`.
- **Admin detail:** `getAdminMemory()` returns masked immutable revisions; `MemoryManager` renders a timeline (`#revision · action`, status, time, actor and reason) without exposing historical raw values. `docs`/API header updates are part of the same change.

**Acceptance:** users can see which saved facts entered an answer and review/remove them; draft suggestions surface quietly after consolidation; role-scoped account management and admin revision history are visible without leaking values across scopes; membership-based agency sharing requires explicit permission and audit; the same human using member and agent assistants never merges memory.

## Future expansions

These are outside the completed upgrade. Add only after owner approval and measured need.

### Managed memory adapters (formerly M4.5)

Optional `MemoryStore` bridge to Anthropic Memory Stores or Google Memory Bank. Postgres remains the system of record; an adapter is read/export or explicit-sync only, never dual-write or primary storage.

Prerequisites before implementation:
- owner decision and budget approval;
- privacy/PDPA, consent, data-residency and retention review;
- vendor security/ZDR/HIPAA review;
- measured need from memory metrics and evals;
- export/delete/audit path kept under PropertyZentra control.

Current behavior needs no vendor memory service. No vendor SDK or adapter code exists yet.

### Other deferred work

- Model fine-tuning, learned memory-management policies or autonomous self-modification.
- External vector database or embeddings before retrieval evals justify it.
- Automatic activation of inferred memories without policy and evals.
- New cron schedules without owner approval.

## Decisions and approvals

| ID | Decision | Status | Notes |
| --- | --- | --- | --- |
| D1 | Postgres remains the memory system of record | proposed | Avoids provider lock-in and keeps PDPA export/delete/audit in one place |
| D2 | Chat-inferred facts stay draft until confirmed | existing behavior; keep unless owner opts in | Automatic activation needs a separate consent/policy and eval gate |
| D3 | Provider-neutral extraction and consolidation through `runAiCompletion()` | implemented in M2 | No vendor SDK in the domain layer |
| D4 | No new cron without owner approval | required by project rule | Nightly consolidation or maintenance must use `docs/CRON-JOB-DECISIONS.md` |
| D5 | Optional managed-memory adapters are read/export or explicit-sync only | future expansion | No dual-write; review data-residency and ZDR/HIPAA status first |
| D6 | Rolling summary provider compaction is optional; deterministic local extraction is the default fallback | implemented in M3 | Provider call requires both AI processing consents and provider readiness; API route stays local-only |
| D7 | Shadow activation stays draft-only; lexical retrieval remains default until metrics show misses; managed-memory adapters are future expansion | implemented in M4; adapters future | No automatic activation, embeddings/pgvector or vendor SDK without measured need and approval |

## Verification log

No implementation verification yet. Add dated entries with command, test name, result and any unverified deployment steps after each phase.

| Date | Phase | Evidence | Result |
| --- | --- | --- | --- |
| 2026-12-21 | M0 | 2026 vendor documentation review and current-code audit | complete |
| 2026-12-21 | M1 | `bun test tests/integration/ai/memory-lifecycle.integration.test.ts` (4/4), `bun tests/support/run-local-flows.ts` for `data-governance-retention` (4/4), `ai-input-boundaries` (8/8), `governance` (11/11), `home-search-memory` (6/6); `bunx tsc --noEmit`; targeted ESLint | passed locally |
| 2026-12-21 | M1 | Local `bunx prisma migrate deploy` applied `20261221120000_memory_lifecycle_m1` | pending production migration via release workflow |
| 2026-12-22 | M2 | `bun test` for `memory-lifecycle`, `memory-consolidation`, `data-governance-retention` (17/17); real flows `memory-consolidation` account 2/2 and admin 2/2, `ai-input-boundaries` 8/8, `home-search-memory` 6/6, `governance` 11/11, `memory-isolation` 2/2, `platform-features` 11/11; `bunx tsc --noEmit`; targeted ESLint | passed locally; live provider-backed `after()` turn scheduling not exercised E2E (service path, provider extraction with mocked fetch, manual account/admin triggers verified) |
| 2026-12-22 | M2 | Local `bunx prisma migrate deploy` applied `20261221130000_memory_lifecycle_m2` | pending production migration via release workflow |
| 2026-12-22 | M3 | `bun test` memory lifecycle, consolidation, retrieval and governance retention (23/23); real flow `memory-sources` 2/2, `home-search-memory` 6/6, `memory-consolidation` 13/13, `memory-isolation` 2/2, `ai-input-boundaries` 8/8, `governance` 18/18; `bun run test:components` 546/546 across 54 files; `bunx tsc --noEmit`; targeted ESLint | passed locally; M3.7 eval uses the real DB, retriever and chat engine with stub completion (not a live provider model); optional provider summary compaction verified with mocked transport fetch |
| 2026-12-22 | M4 | `bun run eval:memory` (12/12); `bun test` `memory-evals`, `memory-lifecycle`, `memory-consolidation`, `memory-retrieval`, `data-governance-retention` (25/25); real flows `memory-metrics` 2/2, `memory-consolidation` 13/13, `home-search-memory` 6/6, `memory-sources` 2/2, `memory-isolation` 2/2, `governance` 18/18; `bunx tsc --noEmit`; targeted ESLint | passed locally; golden evals are deterministic/local and provider-independent; managed adapters moved to Future expansions |
| 2026-12-22 | UI/UX transparency | `bunx tsc --noEmit`; targeted ESLint for changed files; `bun run eval:memory` (12/12); `bun test` memory-retrieval, memory-evals, memory-consolidation, memory-lifecycle and data-governance-retention (25/25); `bun run test:components` (546/546 across 54 files); real flows `memory-ui` 3/3, `home-search-memory` 6/6, `memory-sources` 2/2, account `memory-consolidation` 2/2, admin `memory-consolidation` 2/2, `memory-metrics` 2/2, `memory-isolation` 2/2, `governance` 11/11 | passed locally; rendered-component flows ran against the real local Next server and DB in happy-dom; shimmer, popover and timeline verified as rendered DOM/CSS classes, not a browser animation E2E |
| 2026-12-25 | Phase 1 chat memory controls | `bunx tsc --noEmit`; targeted ESLint for changed files; `memory-ui` 6/6 (context memory tab edit/forget/chat forget, activity Undo, capabilities memory status + header badge); `home-search-memory` 6/6; `memory-consolidation` 2/2; `memory-sources` 2/2; `ai-input-boundaries` 8/8; `memory-isolation` 4/4 | passed locally against the real local Next server and DB; rendered-component flows use happy-dom; no browser visual E2E |

## Sources

- Anthropic: [Memory tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/memory-tool), [Compaction](https://platform.claude.com/docs/en/build-with-claude/compaction), [Context editing](https://platform.claude.com/docs/en/build-with-claude/context-editing), [Managed Agents memory](https://platform.claude.com/docs/en/managed-agents/memory), [Dreams](https://platform.claude.com/docs/en/managed-agents/dreams), [Managed Agents memory article](https://claude.com/resources/articles/claude-managed-agents-memory), [Commerce agents guide](https://claude.com/resources/articles/the-anatomy-of-effective-commerce-agents)
- OpenAI: [Agents SDK sessions](https://openai.github.io/openai-agents-python/sessions/), [Agents SDK agent memory](https://openai.github.io/openai-agents-python/sandbox/memory/), [Memory in ChatGPT](https://help.openai.com/en/articles/8590148-memory-in-chatgpt), [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), [In-house data agent](https://openai.com/index/inside-our-in-house-data-agent/)
- Google: [Memory Bank overview](https://docs.cloud.google.com/gemini/platform/scale/memory-bank), [Generate memories](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/generate-memories), [Fetch memories](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/fetch-memories), [Memory profiles](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/profiles), [Memory revisions](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/revisions), [Ingest events](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/ingest-events), [Setup and TTL](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/setup), [Use with ADK](https://docs.cloud.google.com/gemini/platform/scale/memory-bank/use-with-adk)
- Research: [When Continual Learning Moves to Memory](https://arxiv.org/abs/2604.27003), [Memory-Centric Continual Learning for AI Agents](https://arxiv.org/abs/2610.29357), [Modular Memory position paper](https://proceedings.mlr.press/v306/dorovatas26a.html)
