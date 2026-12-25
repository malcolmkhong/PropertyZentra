# Remaining Tasks Tracker

Status: active tracker  
Last audited: 2026-12-16 (hardening pass 2026-12-20 — see §Verification run)  
Project: PropertyZentra

## Purpose

This file tracks all remaining work from the implementation plan.

The old plan file must stay:

```text
C:\Users\malco\.claude\plans\create-a-comprehensive-implementation-re-streamed-lighthouse.md
```

That file is a reference for design detail. It is not the active tracker.

When a task is completed here:

- update status;
- add date;
- add commit hash;
- keep the old plan unchanged.

## Audit summary

| Phase | Status | Basis |
|---|---|---|
| Phase 0 — Contracts, consent, schema | done locally (2026-12-26) | Schema models, services, scope guards, consent rows and default-off consent checks exist. Memory is controlled by `AI_MEMORY` consent (default `WITHDRAWN`), agency sharing by `Agency.memorySharingEnabled` (default `false`), and automatic activation stays off; no global memory feature-flag Setting is required. Pure non-mutating default-off test added; foundation tests no longer write live DB rows. Commit `4688c22`; production verification remains owner-side. |
| Phase 0.5 — Cloudflare AI Gateway and model dashboard | mostly complete (2026-12-24) | R1/R2: gateway adapter separation, canonical catalog runtime controls, gateway routes, egress/security/observability done; remaining post-deploy live verification, compatibility cleanup, `/admin/ai/models` token usage metrics. |
| Phase 1 — Member home-search memory | done locally (2026-12-25) | Backend memory lifecycle, post-turn extraction/consolidation, M3 retrieval/Sources feedback, header memory badge, suggestion notice with Undo, context-panel Memory/Summary tabs with edit/forget and chat forget are implemented and verified locally against the real local app and DB. Commit `7513405`; production verification remains owner-side. |
| Phase 2 — Knowledge base and citations | done locally (2026-12-26) | Postgres full-text/ILIKE search with permission filtering in SQL before ranking, source dates/version/scope, citation reply metadata and source-list dates, knowledge unavailable state, context panel Knowledge tab, admin import/edit/publish/archive/stale/overdue/rollback/search-test with KbChange snapshots and built-in seed drafts are implemented and verified locally. Commit `161e9fd`; production verification remains owner-side. |
| Phase 3 — Chat summaries and context controls | done locally (2026-12-26) | Summary storage/API/panel and fenced replay/compaction exist; added reason/consent-gated admin summary inspection with audit, reply `contextMeta` token split and retrieval failure flags, context panel Usage tab, message tooltip split and USER-boundary history replay that preserves the latest tool/approval exchange. Commit `161e9fd`; production verification remains owner-side. |
| Phase 4 — Full admin data governance | done (2026-12-21) | Deletion fulfilment queue/purge/anonymisation, memory tombstone relearning block, `AI_PROCESSING_INTERNAL`/`MODEL_TRAINING` consent gates, admin search/pagination/CSV exports, cost metrics, and owner-approved daily `DATA_GOVERNANCE_RETENTION` cleanup are implemented and verified. |
| Phase 5 — Agent and agency memory | done (R8 2026-12-25) | R8 closes membership-based agency resolution, explicit sharing permission and audit, agent proposal UI, admin sharing rules UI, agent/agency badges and member+agent non-merge tests. R6 production cron rollout/monitoring remains separate. |
| Phase 6 — Owner intelligence and evaluation | partial | Dataset governance passes basic flow but export has no audit trail/exported basis; `AnalyticsFact` has no aggregation job, anonymization service/daily batch missing, owner dashboard cohorts are not suppressed. |
| Phase 7 — R2 archive and restore workstream | partial | Archive, restore, retention and R2 media tests pass; policy/config gaps remain: MEMBER chats are archived to R2 despite plan §3.3 saying local delete only, tenant is user id not agency, single global key, hardcoded 90-day cutoff, no media delete/orphan cleanup. Legal retention wording remains under R10. |

## Priority order

1. Verify production Gateway calls (R1); finish remaining model catalogue runtime wiring and dashboard usage metrics (R2).
2. Phases 0–3 contracts/consent, chat memory, knowledge-base/citations and summary/context controls are complete locally (2026-12-25/26). The closed-loop AI memory upgrade is tracked separately in `docs/AI-MEMORY-UPGRADE.md`.
3. Phase 4 admin governance is closed, including the owner-approved `DATA_GOVERNANCE_RETENTION` job; deploy the updated cron Worker schedule when shipping.
4. R8 agent/agency memory sharing and UI indicators are complete locally (2026-12-25); next is production migration/deploy verification and R6 cron rollout/monitoring.
5. Verify production cron tick after next production rollout; add alerting (R6).
6. Complete legal and policy final checks; confirm retention periods (R10).
7. Keep the old plan as reference only (R11).

## Phase audit findings (2026-12-16)

- **Phase 0:** done locally 2026-12-26 (rechecked). Schema models, feature services, scope guards, admin guards and consent rows are complete. No global memory feature-flag key by design: `AI_MEMORY` consent and `Agency.memorySharingEnabled` both default off. Non-mutating default-off test added in `tests/phase0/foundation.test.ts`; two live-DB mutation tests removed from that file (real coverage stays in flows and integration tests).
- **Phase 0.5:** Gateway readiness defect fixed and gateway abstraction separated 2026-12-16 (`GatewayAdapter`/registry, Cloudflare adapter, adapters gateway-agnostic; production fails closed). Custom AI providers now have encrypted persistent CRUD, admin UI `/admin/ai/providers`, provider-config/runtime/model discovery/test wiring, model-refresh mode and connection/sync status; provider keys encrypt through `PROVIDER_KEY_ENCRYPTION_SECRET`. Remaining: model catalogue does not drive runtime/killswitch; dashboard lacks usage metrics; production Gateway call verification pending. See R1/R2.
- **Phase 1:** done locally 2026-12-25. Backend memory lifecycle, audit rows, consent gating and account page work (`home-search-memory` 6/6); M2 post-turn extraction/consolidation, revisions and manual `Consolidate now`; M3 retrieval/Sources feedback; header memory badge from capabilities; suggestion notice Undo (tombstones pending drafts); context-panel Memory/Summary tabs with active facts, inline edit/forget and chat forget; session/activity API ownership, consent and scope checks verified in `memory-ui` 6/6. Automatic extraction remains draft-only (no auto activation).
- **Phase 2:** done locally 2026-12-26. Postgres full-text/ILIKE search in `db-search.ts` applies role/access SQL before ranking, excludes non-approved/expired/overdue/stale/archived docs and returns title/version/scope/date. `knowledge_search` returns unavailable vs no-match states; reply meta stores `knowledge`; source-list shows date and context Knowledge tab lists citations and role-visible approved docs. Admin API/UI supports import/edit (new draft version for approved docs), publish, archive, stale, overdue stale review, rollback from full KbChange snapshots and role-filtered search test; built-in seed drafts come from `seed-docs.ts` because BUSINESS-PLAN.md/AI_AGENTS.md are absent in this checkout. No schema migration needed.
- **Phase 3:** done locally 2026-12-26. Rolling summary storage/API/replay/optional compaction remain; reply meta now stores `contextMeta` (system/history/memory/knowledge/tools/cached prompt token estimates + memory/knowledge/summary failure flags) and MessageUsage/ContextPanel Usage tab render it. History replay starts at USER boundaries and keeps the latest tool/approval exchange. Admin summary inspection lists metadata only and requires a reason + owner `AI_PROCESSING_INTERNAL` consent for detail, writing `chat_summary_inspect` audit rows.
- **Phase 4:** done 2026-12-21: deletion fulfilment queue purges member data and anonymises shared records; forgotten memory keys block automatic relearning; `AI_PROCESSING_INTERNAL` gates chat and admin memory detail, `MODEL_TRAINING` gates dataset cohort export; admin memory/consent/access-audit have search/pagination/server CSV; cost page shows messages, cached tokens, RM estimate, model split and trends; `DATA_GOVERNANCE_RETENTION` runs daily at 03:30 Malaysia with settings-driven cutoffs and bounded audited batches.
- **Phase 5:** R8 done locally 2026-12-25: `Agency` / `AgencyMembership` / `AgencyMemoryAudit` schema plus legacy scope-id backfill, membership resolver replacing free-text agency matching, admin-enabled sharing plus per-agent permission with audited proposals/writes, shared agent proposal UI, admin sharing-rules UI, agent/agency reply and row badges, and member+agent non-merge coverage. See R8 verification.
- **Phase 6:** dataset governance flow 3/3 on 2026-12-16 (approval required, aggregate export, cohort suppression below 20; test does not assert a small cohort was actually suppressed). Gaps: `AnalyticsFact` has no reader/writer/aggregation job; `src/features/owner-analytics/aggregate.ts` live-queries tables and returns unsuppressed cohorts; no anonymization service or 7-day analytics copy cleanup; dataset export lacks audit trail, omits basis/approver/expiry, recomputes live data, same admin can create+approve, expiry optional/no default 30-day cleanup.
- **Phase 7:** archive/retention/media tests pass on 2026-12-16. Policy/config gaps: plan §3.3 says MEMBER chats are local 90-day deletion with no cloud backup, but `archiveRoleForAssistant` archives MEMBER/INVESTOR to R2; tenant is user id not agency; one global encryption key; no gzip; 90-day cutoff hardcoded not in `Setting`; admin-only restore; no archive expiry/account-deletion cleanup; media has no delete/orphan cleanup and Preview bucket separation is doc-only. `test:integration` includes the retention and media integration tests.
- **R10 legal:** all 8 `docs/legal/*` files still carry `Draft — final check by the company lawyer.` and drafting notes; legal pages are not published in app. Account consent labels now use shared readable titles/descriptions, but the policy still needs lawyer review and must match operational retention. Privacy policy updated 2026-12-25 for consent-gated PostHog (30-day analytics/replay, 7-day AI content diagnostics), but no code job enforces the 7-day analysis-copy claim, R2 archive retention is documented separately, and PostHog retention is an external project setting that must be verified after deployment. `MODEL_TRAINING` allows provider training while v1 plan says no training. Consent history/expiry claims also incomplete.
- **R12 env:** map refreshed; `PROVIDER_KEY_ENCRYPTION_SECRET` now protects chat archives and AI provider credentials (`aiProviderConfig` + `AiCustomProvider`). `AI_GATEWAY_ID` selects the gateway adapter (default `cloudflare`); `.env.example`/`DEPLOYMENT.md` updated. Vercel/Cloudflare deployment state cannot be verified from repo; no code guard stops Preview using production R2 bucket.

### Verification run (2026-12-26 Phase 0 completion)

- Implemented: pure default-off consent contract test for AI memory, model training, analytics and content diagnostics in `tests/phase0/foundation.test.ts`; removed foundation tests that wrote consent and knowledge rows to the live DB.
- Verified locally: `bun test tests/phase0/foundation.test.ts tests/phase0/analytics-contract.test.ts` 33/33 pass; `bunx eslint tests/phase0/foundation.test.ts` pass.
- Not verified: production deployment; committed as `4688c22`.

### Verification run (2026-12-26 Phase 2 knowledge base and Phase 3 summaries/context)

- Implemented: Postgres FTS knowledge retrieval with SQL role filter/date; executor unavailable/no-match states; source-list dates/scope and reply `knowledge` meta; knowledge context endpoint/tab; admin knowledge import/edit/publish/archive/stale/overdue/rollback/search-test/seed drafts with KbChange snapshots; admin chat-summary list/detail audit page/API; reply `contextMeta` token split and failure flags; usage context tab/message tooltip split; history USER-boundary pair preservation; L2/L3 and source-of-truth docs.
- Verified locally: `bunx tsc --noEmit`; full `bun run lint`; `verify:compat`; `verify:security`; real local flows `knowledge-base` 2/2, `chat-summaries` 2/2, `chat-context-tabs` 1/1, `memory-ui` 6/6, `home-search-memory` 6/6, `ai-input-boundaries` 8/8; integrations `knowledge-search` 1/1, `memory-retrieval` 6/6; `tests/phase0/foundation.test.ts` and `tests/genui/prompt-boundaries.test.ts` 30/30; `test:components` 573 pass / 3 pre-existing prompt-baseline exact-match failures (no prompt files changed).
- Unrelated pre-existing/environment failure observed: `platform-features` quota-cap test (`reserveTurn`) 10 pass / 1 fail from existing reservation state; no related code changed.
- Not verified: browser visual E2E and production deployment; committed as `161e9fd` on `feat/knowledge-summaries-phase2-3`.

### Verification run (2026-12-25 Phase 1 chat memory controls)

- Implemented: `capabilities` memory status; `dock-header` memory badge and context open; `memory-notice` / `chat-scroll` Undo; `activity` DELETE; `session` GET/DELETE; `context-panel` Summary/Memory tabs; `context-memory-tab` fact edit/forget and chat forget; `countActiveMemory` / `listActiveMemory` / `forgetSessionMemory`; L2/L3 and source-of-truth docs.
- Verified locally: `bunx tsc --noEmit`; targeted ESLint for changed files; real local flows `memory-ui` 6/6, `home-search-memory` 6/6, `memory-consolidation` 2/2, `memory-sources` 2/2, `ai-input-boundaries` 8/8, `memory-isolation` 4/4.
- Not verified: browser visual/animation E2E and production deployment; commit `7513405` pushed through the release workflow.
- Invariant kept: automatic extraction writes drafts only; header badge and session memory reads require active `AI_MEMORY` consent; all routes verify session ownership server-side and never accept client scopes.

### Verification run (2026-12-21 retention job)

- Implemented: owner-approved `DATA_GOVERNANCE_RETENTION` handler, settings keys `retentionMemoryDeletedDays` (90 default), `retentionMemoryExpiredDays` (30), `retentionAuditDays` (365), `retentionUsageDays` (365), `retentionConsentDays` (365) under Settings → Data retention, job registry + recurring enqueue at 03:30 Malaysia, and Cloudflare Worker second schedule `30 19 * * *`.
- Verified locally: `bunx tsc --noEmit`; `bun run lint`; `tests/integration/jobs/data-governance-retention.integration.test.ts` (4 pass); `bun run test:components` (545 pass); `bun run build`; `bun run verify:security`; `bun run verify:compat`.
- Not verified locally: real Cloudflare Worker deploy/trigger after schedule change; this is post-deploy verification after shipping.

### Verification run (2026-12-21 Phase 4 governance)

- Implemented: admin deletion fulfilment queue + transaction purge/anonymisation; tombstone relearning block; `AI_PROCESSING_INTERNAL` chat/admin-memory gate; `MODEL_TRAINING` dataset gate; admin memory/consent/access-audit search, pagination and server CSV; cost metrics; module L2/L3 docs.
- Verified locally: `bunx tsc --noEmit`; `bun run lint` (0 errors); `bun run test:components` (545 pass); `tests/phase0/foundation.test.ts` (24 pass); `tests/flows/admin/governance.flow.test.ts` (11 pass); `tests/flows/account/ai-input-boundaries.flow.test.ts` (6 pass); `tests/flows/admin/dataset-governance.flow.test.ts` (3 pass); `tests/flows/account/home-search-memory.flow.test.tsx` (6 pass); `tests/flows/agent/memory-isolation.flow.test.ts` (2 pass); `bun run build` (standalone build includes `/admin/data/deletion-requests` and admin data APIs).
### Verification run (2026-12-20 hardening pass)

- P0 fixes landed: active-status layouts/guards + session revocation on suspend/deletion; admin secret masking/write-only; map marker/popup escaping; AI approval secret encryption/masking; Stripe paid/amount/currency and iPay88 status-bound signature/requery verification; LPEPH public badge/contact/approval/reset/outage/FIRM gates; project/blog/news/AI-map public visibility.
- P1 fixes landed: contact-agent/report/enquiry routing, closed-listing actions, project filter and count, reduced-home query, map feed limits and stale-refresh fix, notification prefs, listing state transitions, availability settings and notice/day limits, account saved-areas page and export completeness, consent defaults/labels/toggles, notification draft reset, settings section saves and map selector, payment-order review/refund API+UI, backfill confirmation/chunking, usage aggregation, all-role admin users, model-blur save + audit, market-data invalidation, jobs reaper + recurring lock, runtime conservative cost fallback, TomTom key cache clear, docs sync.
- Verified locally (2026-12-20): `bunx tsc --noEmit`, `bun run lint`, `bun run test:components` (520 pass), `bun run test:integration` (all pass), `bun run test:flow` (all pass), production build (see release log).
- Still open from the full-system audit (P2/follow-up): price-alert evaluation job, model catalogue driving runtime kill-switch, some admin governance UX polish (logs paging/export UI, approval pagination UI, moderation counters), listing-expiry sweep, and remaining docs/TODO polish.

### Verification run (2026-12-16)

- `bun run test:components`: 507 pass, 12 skip, 0 fail.
- `tests/phase0/foundation.test.ts`: 22 pass.
- `tests/flows/account/home-search-memory.flow.test.tsx`: 6 pass.
- `tests/flows/admin/model-dashboard.flow.test.ts`: 3 pass.
- `tests/flows/admin/ai-providers.flow.test.ts`: 10 pass (2026-12-16 AI provider upgrade).
- `tests/integration/ai/custom-provider-runtime.integration.test.ts`: 5 pass (2026-12-16 AI provider upgrade).
- `tests/phase0/ai-provider-upgrade.test.ts`: 12 pass (2026-12-16 AI provider upgrade, including custom-provider credit row).
- `tests/flows/admin/dataset-governance.flow.test.ts`: 3 pass.
- `tests/flows/agent/memory-isolation.flow.test.ts`: 2 pass.
- `tests/flows/admin/governance.flow.test.ts`: 7 pass.
- `tests/flows/account/platform-features.flow.test.tsx`: 11 pass (with 60s timeout).
- `tests/integration/storage/r2-archive.integration.test.ts`: 3 pass; `r2-archive-retention.integration.test.ts`: 5 pass (previous run); `r2-media.integration.test.ts`: 2 pass (recorded).
- `tests/integration/jobs/job-registry.integration.test.ts`: 2 pass, 2 skipped (local `CRON_SECRET` empty).

## Environment key wiring map

| Phase / area | Keys | Current wiring status | Tracker task |
|---|---|---|---|
| Phase 0.5 — AI Gateway | `CLOUDFLARE_AI_GATEWAY_BASE_URL` | Read by the Cloudflare gateway adapter (`src/lib/ai/gateway/cloudflare.ts`); production runtime uses the active gateway and fails closed when unconfigured. | R1 |
| Phase 0.5 — AI Gateway | `CLOUDFLARE_AI_GATEWAY_TOKEN` | Wired in Cloudflare gateway adapter headers; adapters receive merged headers only. | R1 |
| Phase 0.5 — Cloudflare discovery | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Wired in Cloudflare model discovery; Worker CI deploy uses the same secrets. | R1, R2, R6 |
| Phase 0.5 — Gateway config | `CLOUDFLARE_GATEWAY_ID` | Declared but unused; base URL carries gateway id. Kept as deprecated/non-canonical. | R1, R12 |
| Phase 0.5 — Model dashboard | `DEFAULT_FAST_MODEL`, `DEFAULT_STRONG_MODEL` | Inactive env keys; model defaults live in `AiModelCatalogue` fast/strong controls. | R2, R12 |
| Phase 0.5 — Provider keys | `PROVIDER_KEY_ENCRYPTION_SECRET` | Used by encrypted chat archives and `AiProviderCredential`; legacy `aiProviderConfig`/`AiCustomProvider` columns remain during compatibility window. | R2, R7, R12 |
| Phase 0.5 — Gateway selection | `AI_GATEWAY_ID` | Selects gateway adapter from registry; default `cloudflare`; unknown ids fail closed. | R1, R12 |
| Phase 1–3 — Map config | `MAP_PROVIDER_API_KEY`, `NEXT_PUBLIC_MAP_PROVIDER` | Env keys not read; code uses admin settings `mapProviderApiKey` and `mapProvider`. | R12 |
| Phase 4 — Security controls | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Inactive; no Turnstile verification in app. | R4, R12 |
| Phase 5 — Jobs | `CRON_SECRET` | Route auth wired; job registry live; Worker deployed with secret and schedule; Vercel Production rollout verification pending. | R5, R6 |
| Phase 7 — R2 archive | `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT` | Used by shared R2 storage boundary for encrypted archive and media. | R7, R7b |
| Phase 7 — R2 archive | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Used by shared R2 storage boundary for encrypted archive and media. | R7, R7b, R12 |

---

## R1 — Verify active AI Gateway as sole production runtime

Status: partial (production fail-closed defect fixed 2026-12-16; gateway adapter separation done 2026-12-16; Phase 5 egress/auth/native-direct policy done 2026-12-24; production-path verification remains)
Verification: `aiRuntimeMode()` returns `gateway` in production, `withGatewayRoute()` resolves routes through the active adapter (`AI_GATEWAY_ID`, default `cloudflare`; unknown ids fail closed), and dev-direct is limited to non-production. `runAiCompletion()` re-evaluates readiness through `runtimeReady()`, so a model override cannot bypass an unconfigured active gateway. `src/lib/ai/egress.ts` records gateway/direct/native-direct decisions and `src/lib/ai/error-taxonomy.ts` classifies failures. Local evidence 2026-12-24: `ai-egress-security` 8 pass, custom provider runtime 9 pass, model catalog 8 pass, admin flows 14 pass, and live local `testAiConnection("custom_minimax")` HTTP 200 `MiniMax-M2.5` `OK` through the gateway.
Priority: high  
Reference: old plan Phase 0.5, §5.6

### Remaining

- prove every production completion path uses the active gateway (default Cloudflare AI Gateway) for assistants, copilots and custom providers;
- verify server-side provider keys never reach browser bundles;
- run production-mode end-to-end AI call check with gateway config and logs;
- post-deploy: run the real admin connection test and one completion, correlate the `AiUsageLog` egress/upstream metadata with Cloudflare Gateway logs;
- post-deploy compatibility cleanup: remove `AiCustomProvider.gatewayProviderPath` (contract migration) and the `secret-box.ts` legacy plaintext passthrough after the one-release compatibility window;
- verify the live native `cloudflare-workers-ai` protocol path after deploy when enabled.

### Acceptance

- production request with missing active Gateway config fails closed;
- all assistant and copilot completion calls use the active gateway;
- no direct provider completion call in production logs;
- tests cover the production/dev split and adapter combinations.

---

## R2 — Complete model dashboard controls

Status: mostly complete (catalog runtime wiring done 2026-12-24; model dashboard token usage and next-reply runtime test added 2026-12-25; staging/copy migration rehearsal and post-deploy live verification remain)
Completed: 2026-12-16 (custom-provider CRUD/UI/discovery/encrypted credentials/runtime wiring); 2026-12-24 (canonical catalog runtime controls, gateway routes, egress/diagnostics); 2026-12-25 (model dashboard token usage + next-reply catalog test)
Verification: 2026-12-25 — `bunx tsc --noEmit`, `bun run lint`, `bun run build`; `tests/phase0/ai-provider-upgrade.test.ts` + parity + egress-security 23 pass; local DB run: `tests/flows/admin/model-dashboard.flow.test.ts` 5 pass, `tests/integration/ai/model-catalog.integration.test.ts` 9 pass (including the catalog next-reply proof); prior 2026-12-24 run — `tests/flows/admin/ai-providers.flow.test.ts` 10 pass, `tests/integration/ai/custom-provider-runtime.integration.test.ts` 9 pass; migration preflight/verify reports 0 issues; isolated-schema rehearsal passes.
Priority: high  
Reference: old plan §5.6.2, `/admin/ai/models`, `/admin/ai/providers`

### Remaining

- run the staging/copy migration rehearsal with a real pre-upgrade snapshot and post-deploy live gateway/usage verification before removing the temporary upgrade tracker (the model dashboard token usage and next-reply catalog test are now implemented).

### Acceptance

- admin changes model assignment;
- next AI reply uses the new model;
- no code edit or redeploy required;
- secrets masked.

---

## R3 — Admin cost page

Status: done (2026-12-21)
Completed: 2026-12-14; cost metrics closed 2026-12-21
Verification: `tests/flows/admin/governance.flow.test.ts` passed 11/11 on 2026-12-21, including a real `AiUsageLog` row with cost and `meta.cachedTokens` proving messages, cached-token aggregation, USD/MYR estimate, model/provider split and daily/monthly trends. Production build passed.
Priority: high  
Reference: old plan §7.8

### Remaining

- none for R3; cached tokens aggregate from `AiUsageLog.meta.cachedTokens` rather than a schema column.

### Acceptance

- admin sees real cost data from `AiUsageLog`;
- no secret provider data exposed;
- no fabricated metrics.

---

## R4 — Admin access audit page

Status: done (2026-12-21)
Completed: 2026-12-14; filters/export coverage closed 2026-12-21
Verification: `tests/flows/admin/governance.flow.test.ts` passed 11/11 on 2026-12-21 for date/scope filters, server-side CSV, empty range and secret redaction; `tests/phase0/foundation.test.ts` passed 24/24 including absent/failing optional tables returning generic warnings without raw error details. Every admin memory detail read writes an `admin_access` audit row. Production build passed.
Priority: high  
Reference: old plan §7.6

### Remaining

- none for R4.

### Acceptance

- every admin memory detail read has an audit row;
- page shows actor, target, reason, timestamp;
- export does not expose secrets.

---

## R5 — Job registry and job handlers

Status: done  
Completed: 2026-12-14; verified 2026-12-16; `DATA_GOVERNANCE_RETENTION` added 2026-12-21
Verification: `tests/integration/jobs/job-registry.integration.test.ts` passed 2/2 locally on 2026-12-16 for anonymous/wrong-bearer rejection; 2 authenticated tests skipped because local `CRON_SECRET` is empty. `tests/integration/jobs/data-governance-retention.integration.test.ts` passed 4/4 on 2026-12-21 against real Neon rows, settings cutoffs, recurring enqueue and approved handler. Registry contains owner-approved `CHAT_ARCHIVE_RETENTION` and `DATA_GOVERNANCE_RETENTION`, atomic claim guard, retry/dead-letter handling and recurring enqueue.
Priority: high  
Reference: `docs/CRON-JOB-DECISIONS.md`, old plan §10.6

### Remaining

- run authenticated tick cases locally/CI once `CRON_SECRET` is present;
- keep adding only owner-approved handlers.

### Rules

- no cron job without owner approval;
- no direct handler call from Cloudflare;
- no duplicate scheduler;
- `CRON_SECRET` only server-side.

### Acceptance

- one cron caller can trigger many handlers;
- duplicate tick does not duplicate work;
- failures update `AiJobLedger`;
- no public caller can trigger jobs.

---

## R6 — Cloudflare Cron schedule

Status: partial (Worker deployed, schedule active, secret set, CI deploy added; production env rollout and monitoring pending)  
Completed: 2026-12-16  
Verification: Worker `propertyzentra-cron-tick` deployed with schedule `0 19 * * *` (03:00 Malaysia); Worker secret `CRON_SECRET` listed; same secret added to Vercel Production; `.github/workflows/deploy-cron-worker.yml` added for Worker deploys. End-to-end scheduled call still requires the next Vercel Production deployment to pick up `CRON_SECRET`.  
Priority: medium  
Reference: `docs/CRON-JOB-DECISIONS.md`

### Completed

- Cloudflare Worker/Cron caller source and deployment;
- schedules `0 19 * * *` (03:00 Malaysia) for approved `CHAT_ARCHIVE_RETENTION` and `30 19 * * *` (03:30 Malaysia) for approved `DATA_GOVERNANCE_RETENTION`;
- Worker secret `CRON_SECRET` and Vercel Production env;
- automatic Worker deploy workflow on `main` changes under `workers/cron-tick/**`.

### Remaining

- redeploy the Cloudflare Worker after shipping so the new `30 19 * * *` schedule is active;
- verify production tick auth succeeds after next production rollout;
- add alerting/monitoring beyond Worker console errors.

### Acceptance

- schedule calls `/api/jobs/tick`;
- auth succeeds with Bearer secret;
- unauthorized calls return 401;
- job runs are visible in logs/ledger.

---

## R7 — R2 archive and restore

Status: partial (encrypted archive/restore/retention tests pass; retention policy and config gaps found on 2026-12-16)  
Completed: 2026-12-15; upgraded 2026-12-16  
Verification: `tests/integration/storage/r2-archive.integration.test.ts` passed 3/3 on 2026-12-16 with real encrypted R2 upload, re-archive checksum update, verified restore and cleanup. `tests/flows/admin/governance.flow.test.ts` passed 7/7 on 2026-12-16 including admin archive list/restore API and audit logging. `tests/integration/storage/r2-archive-retention.integration.test.ts` passed 5/5 on 2026-12-16 covering approved archive-before-delete retention, role mapping, idempotency, failure preservation and recurring enqueue.  
Priority: high  
Reference: old plan §3.3, §10.6, `src/lib/automation/cloud-retention.ts`, `src/lib/storage/r2.ts`

### Completed

- shared Cloudflare R2 storage boundary (`src/lib/storage/r2.ts`);
- real R2 upload with encryption before upload;
- object key and checksum/byte metadata stored in `ChatArchive`; re-archive updates checksum and byte length;
- admin-only archive list and checksum-verified restore at `/admin/data/archive` and `/api/admin/data/archive`, with audit logging;
- restore flow verifies checksum before returning content;
- approved `CHAT_ARCHIVE_RETENTION` cron handler archives/verifies before deleting source rows, retries safely and keeps source on failure.

### Remaining

- decide MEMBER-chat cloud archive policy: old plan §3.3 says member chats local 90-day delete only, while current approved cron archives MEMBER/INVESTOR chats to R2; document/legal confirmation needed;
- use agency/tenant identity rather than user id in archive keys/metadata where required;
- move 90-day cutoff and archive retention controls to `Setting`; add gzip/configurable tenant key if required;
- add authorized agent/investor restore/search path and archive expiry/account-deletion cleanup;
- add integration test script entries for retention and media tests.

### Acceptance

- investor/agent archive can be uploaded;
- archive can be restored;
- failed upload never marks source safe for deletion;
- keys and credentials stay server-side.

---

## R7b — R2 media uploads

Status: done (minor hardening gaps recorded)  
Completed: 2026-12-16  
Verification: `tests/integration/storage/r2-media.integration.test.ts` passed 2/2 on 2026-12-16 using real R2 upload, listing, public `/api/media` delivery, and safe file-name rejection.  
Residual hardening: add media delete/orphan cleanup API; enforce separate Preview bucket/prefix in code (currently documentation-only); media test is included in `test:integration`.
Priority: high

- Runtime media uploads (admin hero, agent listing photos, AI `media_upload`) store under R2 prefix `media/` and return `/api/media/<fileName>` URLs with immutable caching.
- `public/uploads` remains static seed assets only; `media_list` reads R2 objects.
- Production Vercel env has R2_*; Preview must use a separate bucket/prefix before enabling uploads there.

---

## R8 — Agent and agency memory

Status: done locally (2026-12-25)  
Verification: local migrations `20261225000000_agency_memory_membership` and `20261225000010_agency_memory_scope_id_backfill` applied; `bunx tsc --noEmit` pass; `bun run lint` pass; `bun run build` pass; `tests/flows/agent/memory-isolation.flow.test.ts` 4 pass (permission denial, audited proposal/confirm, same-agency sharing, free-text mismatch denial, member+agent non-merge); `tests/flows/account/memory-ui.flow.test.tsx` 4 pass (proposal UI, audit rows, badges); `tests/flows/admin/memory-sharing-rules.flow.test.tsx` 3 pass (admin API/UI toggles, grant, assign, audit); `tests/integration/ai/memory-retrieval.integration.test.ts` 6 pass; account memory flows `home-search-memory` 6 pass, `memory-consolidation` 2 pass, `memory-sources` 2 pass; remaining memory integrations `memory-lifecycle` 4, `memory-consolidation` 9, `memory-evals` 2 pass; `tests/flows/agent/license-verification.flow.test.ts` 6 pass; `tests/phase0/foundation.test.ts` 24 pass. Production migration/deploy verification is post-deploy and not run locally.  
Priority: medium-high  
Reference: old plan Phase 5

### Implemented

- `Agency`, `AgencyMembership` and `AgencyMemoryAudit` schema with legacy agency/membership backfill and old agency scope-id remapping; `User.agency` is display-only.
- `src/features/memory/permissions.ts` + `agency.ts` resolve agency scope only from membership plus admin-enabled agency sharing; free-text agency matching removed.
- Explicit `canShareMemory` permission; agency writes require permission, always enter as proposals, and audit propose/confirm/edit/undo/delete.
- Shared account/agent memory UI with `Propose`, `Confirm & share`, read-only states, agent-memory badge and agency-shared indicators; `/agent/memory` page and navigation link.
- Admin sharing-rules API and UI for agency sharing switch, per-agent permission, approved-agent assignment and audit reasons.
- Isolation tests prove cross-agency denial, permission/audit enforcement, and member+agent non-merge.

### Acceptance

- two agents from different agencies cannot read each other's memory;
- agency memory requires explicit permission and audit;
- member and agent memory never merge.

---

## R9 — Dataset snapshots and evaluation governance

Status: partial (basic flow passes; audit/governance gaps found on 2026-12-16)  
Completed: 2026-12-15; verified 2026-12-16  
Verification: `tests/flows/admin/dataset-governance.flow.test.ts` passed 3/3 on 2026-12-16. Covers admin-only access, draft export refusal, approval, aggregate export, cohort filter and exported/approved metadata. Audit gaps: no audit trail for create/approve/export/delete; export omits basis/approver/expiry and recomputes live data; `sourceCriteria`/`filePath` unused; same admin can create and approve; expiry optional with no default 30-day or cleanup job; test does not assert a cohort below 20 was suppressed; `AnalyticsFact` and anonymization service are not implemented.
Priority: medium  
Reference: old plan Phase 6, §8.3

### Remaining

- add audit trail and exported metadata (basis, approver, expiry);
- enforce owner approval separation and default expiry/cleanup;
- store snapshot export payload or apply `sourceCriteria`;
- implement `AnalyticsFact` aggregation/daily batch and anonymization service;
- add test proving a below-20 cohort is actually suppressed.

### Acceptance

- no person-level rows in analytics dashboard;
- export requires owner approval;
- dataset has basis, expiry, and audit trail.

---

## R10 — Legal final check

Status: partial  
Priority: medium-high  
Reference: old plan §9, `docs/legal/`

### Remaining

- company lawyer final check for EN/BM privacy policy;
- final check for member terms;
- final check for agent terms;
- final check for AI consent text;
- confirm retention periods and reconcile with code (7-day analytics copy cleanup missing; 90-day R2 archive of MEMBER chats undocumented; multi-year investor/agent hold and tenant key policy; consent history/expiry);
- confirm cross-border AI wording and `MODEL_TRAINING` scope (plan v1 says evaluation only, no training);
- publish legal pages in app and replace raw consent keys in UI with approved wording;
- remove draft footers after lawyer confirmation.

### Acceptance

- legal drafts marked final only after lawyer confirmation;
- all product flows match final legal text.

---

## R11 — Old plan dependency review

Status: todo  
Priority: low  
Reference: old plan file

### Remaining

- keep old plan as reference only;
- when a remaining task is completed, mark it here;
- do not update the old plan;
- if old plan conflicts with code, this tracker wins;
- if design detail is missing, read old plan section and copy needed detail here.

---

## R12 — Environment key wiring and canonical source

Status: done (docs corrected 2026-12-16; custom-provider encryption wired 2026-12-16)  
Completed: 2026-12-15; verified 2026-12-16  
Verification: `.env.example` and `DEPLOYMENT.md` mark canonical sources. `PROVIDER_KEY_ENCRYPTION_SECRET` is wired into encrypted chat archives and AI provider credentials (`aiProviderConfig` and `AiCustomProvider` via `src/lib/ai/providers/secret-box.ts`); `AI_GATEWAY_ID` selects the gateway adapter (default `cloudflare`); `R2_*` are used by the archive/media storage boundary; `MAP_PROVIDER_API_KEY` is a server fallback; Cloudflare Gateway discovery keys are wired; Turnstile and default-model env keys are inactive because DB/settings are canonical. Deployment state of Vercel/Cloudflare env cannot be verified from repo.  

### Related phases

- Phase 0.5 — Cloudflare AI Gateway and model dashboard
- Phase 4 — security controls
- Phase 5 — cron/job secrets
- Phase 7 — R2 archive and restore

### Remaining

- decide canonical source for each configured key: Vercel env, admin settings, or Cloudflare secret;
- remove duplicate declarations from `.env.example`, Vercel, or docs when a key is not read;
- wire required env keys into actual runtime code, or delete the keys;
- decide if `CLOUDFLARE_GATEWAY_ID` is redundant when `CLOUDFLARE_AI_GATEWAY_BASE_URL` includes gateway id;
- decide if `DEFAULT_FAST_MODEL` / `DEFAULT_STRONG_MODEL` are env-driven or DB-setting-driven;
- align map config: env keys vs admin settings `mapProvider` and `mapProviderApiKey`;
- wire Turnstile keys into real verification or remove keys and docs;
- confirm all active server secrets exist in Vercel with correct environment scope;
- confirm no secret reaches browser bundles or public env;
- document final key list in `DEPLOYMENT.md`.

### Acceptance

- every configured secret is either used by code or intentionally removed;
- no duplicate canonical source for one value;
- no secret in client bundle;
- no placeholder key left in Vercel that implies a feature is active;
- `DEPLOYMENT.md` matches actual runtime usage.

---

## R13 — Vercel Fluid usage and scheduler boundary

Status: paused by owner on 2026-12-25 — stay on Vercel Hobby Container, keep `SCHEDULER_TICK_ENABLED=false`; boundary code is ready for Pro or self-hosted later
Completed: 2026-12-23 (local verification); ported to main-based branch 2026-12-25; workflow timing/locking hardened 2026-12-25
Verification: `tests/phase0/scheduler-contract.test.ts` (6 pass); `tests/phase0/chat-background-work.test.ts` (3 pass); `bunx tsc --noEmit` pass; lint pass; standalone build pass on 2026-12-25. Scheduler gate prevents Vercel, local dev and test instances from starting the in-process timer; `/api/jobs/tick?run=scheduler` runs one stateless tick and keeps workflows alive with `after()`; engine recovery uses each workflow's `timeoutMinutes` plus a 5-minute grace window and a DB active-run check; workflow start takes a per-workflow advisory lock; cron-started workflows have a 240-second runtime cap under the route's 300-second limit; Cloudflare Worker minute trigger is gated by `SCHEDULER_TICK_ENABLED=false`. Root-cause evidence: 1,488 burst scheduler instances Dec 15–22 ≈ 248 GB-hrs at 2 GB × 5 min, matching 275.7 GB-hrs reported.
Priority: high
Reference: `docs/CRON-JOB-DECISIONS.md`, `docs/VERCEL-STORAGE.md`

### Completed

- stopped in-process scheduler on every Vercel Container instance and local dev;
- moved the tick to the protected Cloudflare Cron route `POST /api/jobs/tick?run=scheduler`;
- made tick stateless (UTC heartbeat and hourly prune windows), added cross-instance workflow RUNNING check, stale-run age threshold and DB cancellation check;
- added per-workflow timeout deadlines, timeout+grace stale recovery, a per-workflow advisory lock around start, 240-second cron workflow budget and `workflow-policy.ts` contract tests;
- added Worker `* * * * *` trigger gated by `SCHEDULER_TICK_ENABLED=false` to avoid an always-warm 2 GB Hobby Container (1,440 GB-hrs/month).

### Owner decision

- Stay on Vercel Hobby and pause the minute automation scheduler on 2026-12-25. Scheduled workflows, scheduled blog publishing, new-match notifications and appointment lifecycle ticks do not run on Vercel until the hosting path changes. Daily retention jobs still run through the Worker's daily triggers.

### Remaining

- revisit hosting path when ready: Vercel Pro (set `SCHEDULER_TICK_ENABLED=true` and deploy the Worker) or move off Container Runtime (self-hosted in-process timer works without Worker);
- reduce cold-start request fan-out source (Better Auth dashboard bursts, browser prefetch/parallel requests or bot traffic) before enabling high-frequency traffic on Hobby;
- verify production tick and scheduler route with authenticated cron call after activation.

### Acceptance

- Vercel instances do not start timers or duplicate scheduler queries;
- one authenticated cron tick runs due workflows, publishing, notifications, appointment lifecycle and recovery;
- Worker minute trigger remains disabled on Hobby so provisioned memory does not exceed the allowance.

---

## R14 — Chat post-response AI work

Status: done locally on 2026-12-25
Verification: `tests/phase0/chat-background-work.test.ts` (3 pass); `tests/phase0/scheduler-contract.test.ts` (6 pass); `bunx tsc --noEmit` pass; lint pass. Runtime provider/DB call counts were not measured in production.
Reference: `src/features/memory/extraction-gate.ts`, `src/features/chat-summary/cadence.ts`, `docs/AI-MEMORY-UPGRADE.md`

### Completed

- automatic memory extraction skips provider calls for greetings and transient questions; explicit remember stays deterministic; implicit durable cues still extract; manual consolidation can force provider extraction;
- incomplete (failed/partial/stopped) replies are skipped by memory consolidation;
- automatic summary refresh runs only after 10 new eligible messages since the saved summary boundary, reducing provider compaction and summary writes;
- response path still schedules work with `after()`; consent, privacy and data-retention boundaries unchanged.

### Remaining

- measure real `AiUsageLog` and DB write deltas after deployment before claiming the full Vercel usage effect.

---

## Update rule

After any implementation related to this plan:

1. Update this file in the same commit.
2. Change status from `not done` or `partial` to `done`.
3. Add completion date and commit hash.
4. Do not create another tracker.
5. Do not delete the old plan.
6. If a new remaining task appears, add it here with a new `R#`.

## Source of truth

- Current execution status: this file.
- Design details: old plan file.
- Cron decisions: `docs/CRON-JOB-DECISIONS.md`.
- Runtime structure: `ARCHITECTURE.md`.
- Deployment and secrets: `DEPLOYMENT.md`.
- AI behavior: `.claude/CLAUDE.md`.
