# Remaining Tasks Tracker

Status: active tracker
Last checked against code: 2026-12-28
Project: PropertyZentra

## How to read this file

This is the only active task tracker. The old plan is kept for design reference only:

```text
C:\Users\malco\.claude\plans\create-a-comprehensive-implementation-re-streamed-lighthouse.md
```

Status meanings:

- **Done locally** — code and local checks exist. This does not prove the production deployment.
- **Partial** — some code exists, but verified work or release checks remain.
- **Paused** — waiting for an owner decision.
- **Open** — work still to do.

Update rule:

1. Update this file in the same change.
2. Change status from partial or open to done when the work is actually complete.
3. Add the completion date and commit hash.
4. Keep the old plan unchanged.
5. Add a new `R#` only for a new remaining task.

## Status at a glance

### Done locally

| Task | What exists in the code | Local proof | Still pending |
|---|---|---|---|
| **Pipeline validation and status upgrade** | Central validation/status system in `src/lib/core/validation.ts` and `src/lib/core/pipeline-status.ts`; shared AI readiness gate; chat quota after validation; tool arg boundary; workflow/copilot/scheduler/job/upload/payment/background gates; central route error mapping; `/admin/ai` whole-project status, nav badge, incident banner, workflow/settings inline gates and `/api/health` dependency checks. | Full local suites passed 2026-12-26: components 586/586, integration all files, full flows all files, typecheck, lint, standalone build, security, compat, env; new `ai-readiness-gate` flow and validation contracts; commit `71cf0a9`. | Production deploy and Worker redeploy (scheduler switch header). |
| **Phase 0 — Contracts, consent, schema** | `prisma/schema.prisma` has `AiMemory`, `AiMemoryRevision`, `AiMemoryEvent`, `AiDataConsent`, `AiChatSummary`, KB tables and agency tables. `src/features/consent/constants.ts` defines 8 consent types with optional uses off by default. `src/features/memory/permissions.ts` owns deny-by-default scope checks. | `tests/phase0/foundation.test.ts` and `tests/phase0/analytics-contract.test.ts` pass 33/33; commit `4688c22`; tracker update `9c7dd19`. | Production deployment only. |
| **Phase 1 — Member home-search memory** | Memory lifecycle, draft-only extraction, consolidation, revisions, retrieval, Sources feedback, header memory badge, suggestion notice with Undo, context Memory/Summary tabs, inline edit/forget and chat forget. | Local flows `memory-ui` 6/6, `home-search-memory` 6/6, `memory-consolidation` 2/2, `memory-sources` 2/2, `ai-input-boundaries` 8/8, `memory-isolation` 4/4; commits `7513405`, `8c8b480`. | Production deployment only. |
| **Phase 2 — Knowledge base and citations** | Postgres search in `src/features/knowledge-base/db-search.ts` filters by role before ranking. Admin workflow in `admin-workflow.ts` and `/api/admin/data/knowledge/route.ts` owns import, edit, publish, archive, stale/overdue review, rollback and search test. Context tab is `context-knowledge-tab.tsx`. | Local flows `knowledge-base` 2/2, `chat-context-tabs` 1/1; integration `knowledge-search` 1/1; commit `161e9fd`. | Production deployment only. |
| **Phase 3 — Chat summaries and context controls** | `src/lib/ai/chat-context.ts` defines `ChatContextMeta` and token split. `chat-turn.ts` stores `contextMeta`/`knowledge`. `chat-history.ts` starts replay at USER boundaries and keeps the latest tool/approval exchange. Admin summary inspect is in `src/features/chat-summary/admin.ts` and `/api/admin/data/summaries/route.ts`. | Local flows `chat-summaries` 2/2, `chat-context-tabs` 1/1; unit and prompt-boundary tests pass; commit `161e9fd`. | Production deployment only. |
| **Phase 4 — Full admin data governance** | Deletion fulfilment queue, tombstone relearning block, consent gates, admin search/pagination/CSV export, cost metrics, and daily `DATA_GOVERNANCE_RETENTION` in `src/features/data-retention/retention.ts`. | Local flow `governance` 11/11 and retention integration 4/4 recorded 2026-12-21; production build passed. | Worker daily schedule verification after deploy. |
| **Phase 5 / R8 — Agent and agency memory** | `Agency`, `AgencyMembership` and `AgencyMemoryAudit` models; membership-only agency resolver in `src/features/memory/agency.ts`; shared agent/member UI and admin sharing-rules UI/API. | Local migrations applied; agent/memory flows and integration tests recorded 2026-12-25; local typecheck, lint and build passed. | Production migration/deploy verification. |
| **R3 — Admin cost page** | `/admin/data/cost` and analytics APIs show real `AiUsageLog` cost, cached tokens, RM estimate, model/provider split and trends. | `tests/flows/admin/governance.flow.test.ts` 11/11 recorded 2026-12-21. | None. |
| **R4 — Admin access audit page** | `/admin/data/access-audit` filters and exports audit rows safely; admin memory detail writes an audit row. | `governance.flow.test.ts` 11/11; foundation tests cover absent optional tables and secret redaction. | None. |
| **R5 — Job registry and handlers** | `src/features/jobs/registry.ts` has `CHAT_ARCHIVE_RETENTION` and `DATA_GOVERNANCE_RETENTION`; claim guard, retry/dead-letter, recurring enqueue and scheduler switch gate exist. `/api/jobs/tick` requires Bearer auth and records job/scheduler status. | `job-registry.integration.test.ts` 6/6 recorded 2026-12-26 (including scheduler-OFF skip, daily tick header isolation + status assertions); `data-governance-retention.integration.test.ts` 4/4. | Daily Worker trigger verification after deployment; authenticated default tick passed on Fly 2026-12-26. |
| **R12 — Environment key wiring** | `.env.example` and `DEPLOYMENT.md` define canonical sources. `AI_GATEWAY_ID`, `PROVIDER_KEY_ENCRYPTION_SECRET`, `R2_*` and Cloudflare keys are wired. `CLOUDFLARE_GATEWAY_ID` is deprecated; default-model env keys are inactive; map admin settings are canonical; Turnstile keys are intentionally reserved and inactive. | Code/doc check recorded 2026-12-26; local `verify:security` and `verify:compat` recorded 2026-12-21. | Owner must confirm Fly/Cloudflare scopes and no secret in browser bundles in production. |
| **R14 — Chat post-response AI work** | `src/features/memory/extraction-gate.ts` skips provider work for greetings/transient turns. `src/features/chat-summary/cadence.ts` refreshes only after 10 eligible messages. Failed/partial/stopped replies are skipped. | `tests/phase0/chat-background-work.test.ts` 3/3 and scheduler contract 6/6 recorded 2026-12-25. | Measure production `AiUsageLog` and DB write deltas. |

### Partial or waiting on release

| Task | Done | Still open |
|---|---|---|
| **Phase 0.5 / R1 / R2 — AI gateway and model dashboard** | Gateway adapter separation, fail-closed readiness, gateway routing, encrypted custom-provider credentials, catalog runtime controls, and model dashboard token usage are in code. The dashboard now reads `/api/admin/ai/usage` in `model-catalogue-manager.tsx`. | R1 production gateway proof and post-deploy compatibility cleanup; R2 staging/copy migration rehearsal and post-deploy live gateway/usage check. |
| **R6 — Cloudflare cron schedule** | `workers/cron-tick` has daily schedules `0 19 * * *` and `30 19 * * *`, plus an active every-minute scheduler trigger (`SCHEDULER_TICK_ENABLED=true`). Worker deploy workflow and `/api/jobs/tick` auth exist. `JOB_TICK_URL` points to the Vercel production host. | Worker config restored for Vercel Pro; verify the redeployed Worker minute tick and daily schedules plus alerting/monitoring. |
| **R7 — R2 archive and restore** | Encrypted R2 archive upload/checksum-verified restore, admin archive page/API, retention job and owner archive API exist. MEMBER chats stay in the account and are deleted locally after `retentionChatHistoryDays` (default 90, admin Setting); INVESTOR/AGENT chats archive under agency id (agency AGENT) or user id; old ACTIVE archives expire after `retentionChatArchiveDays` (default 90, admin Setting) by R2 delete then status `EXPIRED`; owner restore/search is `/api/account/chat-archives`. | Compression choice, title-based search/restore UI, production deploy. |
| **R7b — R2 media** | Uploads go to R2 under `media/`; `/api/media/[fileName]` serves WebP with immutable caching; validation and listing exist. `deleteMediaObject()` exists in `src/lib/media/media.ts`. | No delete API or orphan-cleanup job; Preview needs a separate bucket/prefix in code before uploads are enabled there. |
| **Phase 6 / R9 — Dataset snapshots and owner evaluation** | Basic dataset flow passes: draft, approve, aggregate export, `MODEL_TRAINING` consent gate, below-20 cohort filtering in the API, and `AiDatasetSnapshot` model. | No audit trail or exported basis/approver/expiry metadata; same admin can create and approve; expiry optional with no cleanup; `sourceCriteria`/`filePath` unused; `AnalyticsFact` has no reader/writer; owner analytics live-queries without cohort suppression; no anonymization service or 7-day analytics-copy cleanup; no test proving below-20 suppression. |
| **R10 — Legal final check** | Consent wording exists in code; privacy policy and consent wording were updated for consent-gated PostHog and Vercel Speed Insights wording on 2026-12-28. | Lawyer review for all legal drafts, retention-period reconciliation, cross-border/`MODEL_TRAINING` wording, publishing legal pages, removing draft footers. |

### Production hosting

| Task | Status | What is left |
|---|---|---|
| **R13 — Vercel usage and production hosting** | Switched back on 2026-12-27: Vercel Pro active; Vercel release workflow restored; Cloudflare Worker points to Vercel with the minute scheduler tick enabled; Fly config remains manual fallback. Production verification pending. | Complete the Vercel production release, verify `/api/health`, scheduler tick, Google login and upload, then measure Fluid CPU and function usage on the Vercel Pro dashboard. |

### Reference rule, not a code task

- **R11 — Old plan dependency review:** keep the old plan as reference only. Do not edit it. If it conflicts with code, this tracker wins.

---

## What to do next

1. **After the current release is live:** run R1 and R2 production checks, verify the deployed Worker daily triggers and tick auth for R6, and measure R14 production usage/write counts.
2. **Code work that can start now:** implement R7 and R9 using the recorded D1–D4 decisions; close R7b media cleanup/Preview separation; remove R1 compatibility fields after the one-release window.
3. **Still open decisions:** D5 legal and D7 Turnstile are deferred final tasks; plus owner actions for post-release checks and the R2 migration snapshot. D6 is decided: production runs on Vercel Pro Container Runtime (`https://propertyzentra.vercel.app`); Fly config remains manual fallback.

---

## Owner decisions needed

These items need an owner choice before code can be finished or released. Each item lists the question, real options and the recommended default.

### D1 — Member and investor chat archive policy (R7) — decided 2026-12-26

**Decision:**

- MEMBER chats stay in the user's account with clear retention and deletion controls. Do not rely only on local browser storage.
- INVESTOR and AGENT chats are archived in cloud storage.
- Do not permanently delete existing chats before confirming that the archive process works.

**Implementation (2026-12-28):** MEMBER is excluded from the R2 archive mapping and old MEMBER chats are deleted locally after `retentionChatHistoryDays` (default 90); INVESTOR/AGENT chats archive and verify before source deletion; existing account export, clear-history and reviewed deletion controls cover MEMBER chats. See R7.

### D2 — Archive ownership and retention (R7) — decided 2026-12-26

**Decision:**

- Agency chats belong to the relevant agency.
- Personal chats belong to the individual user.
- Use 90 days as the default retention period.
- Allow admins to change the retention period.
- Use one platform encryption key for now, with proper access controls.

**Implementation (2026-12-29):** archive owner is agency id for agency AGENT chats and user id otherwise; cutoffs moved to admin-editable Settings `retentionChatHistoryDays` (default 90) and `retentionChatArchiveDays` (default 90); old ACTIVE archives delete their R2 object first and then become `EXPIRED`, with storage failure keeping them ACTIVE for retry; one platform AES-256-GCM key with admin/owner access controls and audit. Still open: compression (currently none; encrypted JSON). See R7.

### D3 — Dataset approval and expiry (R9) — decided 2026-12-26

**Decision:**

- Require approval from a different admin before exporting datasets.
- Set 30 days as the default expiry.
- Save a fixed snapshot when the dataset is created.
- Do not allow later data changes to silently change an existing dataset.

**Implementation remaining:** enforce approval by a different admin account, require/default expiry to 30 days with cleanup, store the fixed snapshot at creation, and make export use that stored snapshot. Still open technical choice: whether owner analytics should use a daily `AnalyticsFact` aggregation job or keep live reads.

### D4 — Data retention and training (R9, R10) — decided 2026-12-26

**Decision:**

- Automatically delete normal AI diagnostic records after 7 days.
- Keep records related to errors, failures or unresolved issues for up to 30 days.
- Automatically delete issue records after 30 days.
- If an issue is resolved earlier, allow its records to be deleted earlier, unless they are needed for an active investigation.
- `MODEL_TRAINING` means evaluation and testing only.
- Do not use customer conversations to train AI models.
- Apply these retention rules to all relevant copies and storage locations.

**Implementation remaining:** add cleanup jobs for 7-day normal diagnostics and 30-day issue records, support early deletion of resolved issues while protecting active investigations, update `MODEL_TRAINING` enforcement/wording to evaluation-only, and align external copy retention with the same rules. Still open legal confirmation: analytics/replay retention period and how long withdrawn/expired consent rows are kept.

### D5 — Legal approval and publication (R10) — deferred to final task

**Decision (2026-12-26):** legal review and publication is the final task after all code tasks are done.

Remaining later:

- update the legal drafts after D1–D4 code changes so the wording matches the real retention rules;
- prepare a short lawyer package and get final review for EN/BM privacy policy, member terms, agent terms and AI consent text;
- publish the legal pages, replace raw consent keys with approved wording, and remove the draft footers.

### D6 — Hosting and scheduled automation (R13) — Vercel Pro production

**Decision (2026-12-27):** owner activated Vercel Pro and switched production back to Vercel Container Runtime (`https://propertyzentra.vercel.app`). The Vercel release workflow stages one Container image, runs the controlled migration, promotes the exact build and verifies production. Vercel Container instances never start the in-process timer; the Cloudflare Worker every-minute trigger is enabled (`SCHEDULER_TICK_ENABLED=true`) with `JOB_TICK_URL=https://propertyzentra.vercel.app/api/jobs/tick`, and the two daily triggers call the same protected route. Fly.io (`fly.toml`) remains a manual fallback only. Test Fluid CPU and usage on the Vercel Pro dashboard in production.

What the automation does: the every-minute scheduler is a cron trigger that checks for due AI automation workflows (for example a workflow scheduled for 12pm), scheduled blog publishing, new-match notifications, appointment reminders/expiry, stale workflow recovery, heartbeat, and hourly map-cache pruning. Two separate daily cron triggers run chat archive retention at 03:00 Malaysia time and data-governance retention at 03:30 Malaysia time.

Cloudflare free-plan check:

- Requests: every-minute trigger uses 1,440 runs/day; two daily triggers add 2. That is far below the 100,000 requests/day free limit.
- Cron trigger count: free plan allows 5 Cron Triggers per account. Current design uses 3 (`* * * * *`, `0 19 * * *`, `30 19 * * *`), leaving 2. Creating one trigger per user task will not scale; one shared tick is the right design.
- CPU limit: free Cron Triggers get 10 ms CPU per invocation. This is enough for a tiny fetch to Vercel (current clock design), but not safe for running the full scheduler/workflow engine, Prisma/database work, AI calls, crypto and batch cleanup directly in a free Worker. Waiting for network I/O does not count toward CPU time, but our scheduler's JavaScript, JSON, signing and workflow logic do.
- Subrequests: free plan allows 50 external subrequests per invocation; a tick that runs multiple workflows or notifications can hit that limit.

Conclusion: Cloudflare free is enough as the clock for all three triggers (1,442 calls/day to the Vercel route); Cloudflare free is not enough to host all automation work directly if every task is activated. Vercel Pro Container Runtime runs the app; the Vercel release workflow owns production deployments, and Fly remains a manual fallback.

### D7 — Turnstile keys and production environment confirmation (R12) — deferred to final task

**Decision (2026-12-26):** Turnstile setup and production-secret confirmation are deferred to the final task after all other tasks are done.

What is already true: `TURNSTILE_*` appears only in `.env.example` and `DEPLOYMENT.md`; no app code reads the keys yet. Putting them in `.env` is not enough.

When we reach the final task:

1. Choose the exact pages or actions to protect (for example registration, login, contact/enquiry, or visitor AI chat).
2. Add the Turnstile widget on the client with `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
3. Add server-side token verification with `TURNSTILE_SECRET_KEY` on those routes.
4. Add failure/expiry handling, privacy wording, and real flow tests.
5. Set proper Vercel scopes: public site key for browser; secret key server-only for Production, and confirm no secret reaches browser bundles.

### Owner actions that are not policy choices

- **R1/R2/R6/R14 post-release checks:** run the admin connection test, one real completion, Worker daily-tick check, and usage/write measurements after the release is live.
- **Vercel Pro test:** after the release, watch Vercel Fluid CPU and function usage, confirm `/api/health` returns `ok:true` with all dependencies `ok`, and confirm the Worker scheduler tick is fresh. Do not credit a Fly billing card unless Fly fallback is intentionally used.
- **R2 migration rehearsal:** provide a real pre-upgrade Neon snapshot/copy for a safe rehearsal.
- **R10:** engage the company lawyer for final confirmation.

Suggested answer format: `D1=A, D2=..., D3=..., D4=..., D6=A, D7=...` or answer each question in plain words. If you want the fastest path, use the recommended choice for each item.

---

## Open task details

### Phase 0.5 — AI Gateway and model dashboard (R1, R2)

**R1 — Verify active AI Gateway as sole production runtime**

Status: Partial (code done; production verification and cleanup remain)
Code verified: `aiRuntimeMode()` returns `gateway` in production; `withGatewayRoute()` resolves through the active adapter (`AI_GATEWAY_ID`, default `cloudflare`); unknown ids fail closed; `runAiCompletion()` uses `runtimeReady()` so a model override cannot bypass missing gateway config. `src/lib/ai/egress.ts` records decisions.

What still exists in code for compatibility:

- `src/lib/ai/providers/custom.ts` and `prisma/schema.prisma` still contain `gatewayProviderPath` (`prisma/schema.prisma:1302`).
- `src/lib/ai/providers/secret-box.ts` still passes legacy plaintext values through until the next save.

Remaining:

- prove every production completion path uses the active gateway for assistants, copilots and custom providers;
- verify server-side provider keys never reach browser bundles;
- run a production-mode end-to-end AI call and correlate `AiUsageLog` egress/upstream metadata with Cloudflare Gateway logs;
- post-deploy: run the real admin connection test and one completion;
- after the one-release compatibility window, remove `AiCustomProvider.gatewayProviderPath` and the legacy plaintext passthrough;
- verify the live native `cloudflare-workers-ai` path after deploy when enabled.

Acceptance:

- missing active Gateway config fails closed in production;
- all assistant and copilot completion calls use the active gateway;
- no direct provider completion call appears in production logs;
- tests cover production/dev split and adapter combinations.

**R2 — Complete model dashboard controls**

Status: Partial (code done; staging/copy rehearsal and post-deploy verification remain)
Code verified: custom providers, encrypted credentials, catalog runtime controls, gateway routes, diagnostics and model dashboard token usage exist. `model-catalogue-manager.tsx` now shows token usage from `/api/admin/ai/usage`.

Remaining:

- run the staging/copy migration rehearsal with a real pre-upgrade snapshot;
- run post-deploy live gateway and usage verification before removing the temporary upgrade tracker.

Acceptance:

- admin changes model assignment;
- the next AI reply uses the new model with no code edit or redeploy;
- secrets remain masked.

### R6 — Cloudflare Cron schedule

Status: Partial (code and schedules ready; production verification/monitoring pending)
Code verified: `workers/cron-tick/wrangler.toml` has `* * * * *` with `SCHEDULER_TICK_ENABLED=true`, `0 19 * * *` for approved `CHAT_ARCHIVE_RETENTION`, and `30 19 * * *` for approved `DATA_GOVERNANCE_RETENTION`; `JOB_TICK_URL` points to `https://propertyzentra.vercel.app/api/jobs/tick`. `workers/cron-tick/index.ts` requires Worker secret `CRON_SECRET`; `/api/jobs/tick` requires Bearer auth. `.github/workflows/deploy-cron-worker.yml` deploys the Worker on changes to the Worker folder.

Remaining:

- redeploy the Cloudflare Worker after shipping so the new `30 19 * * *` schedule is active;
- verify production tick auth succeeds after the next production rollout;
- add alerting/monitoring beyond Worker console errors.

Acceptance:

- schedule calls `/api/jobs/tick`;
- auth succeeds with Bearer secret and unauthorized calls return 401;
- job runs are visible in logs/ledger.

### R7 — R2 archive and restore

Status: Partial (core D1/D2 policy and archive expiry implemented locally; compression/UI follow-up)
Policy decided 2026-12-26: see D1 and D2 in **Owner decisions needed**.
Implemented 2026-12-28: MEMBER chats are excluded from R2 archive and deleted locally after `retentionChatHistoryDays` (Setting, default 90); INVESTOR/AGENT sessions archive and verify before deleting source rows. Archive owner is the agency id for AGENT chats with an agency membership and the user id otherwise; the envelope records owner type. `/api/account/chat-archives` lists and restores only archives in the caller's personal/agency scope, and admin restore/list stays at `/admin/data/archive` and `/api/admin/data/archive` with audit. Personal account-deletion archive cleanup remains in `fulfilment.ts`; agency-owned archives stay with the agency.
Implemented 2026-12-29: `CHAT_ARCHIVE_RETENTION` also expires old ACTIVE archives after `retentionChatArchiveDays` (Setting, default 90). Each bounded batch deletes the R2 object first, then marks the row `EXPIRED`; a storage failure keeps it ACTIVE for retry. Expired rows retain metadata only, cannot restore, and disappear from owner lists.
Code verified with real R2/Neon: `r2-archive` 4/4, `r2-archive-retention` 8/8, `governance` flow 11/11, phase0 100/100, `tsc --noEmit`, ESLint.

Remaining:

- compression is not used: objects stay AES-256-GCM encrypted JSON (revisit only if storage cost requires);
- title-based search and a rendered archive history UI are not built (owner API searches bounded session id and role; admin has the rendered restore screen);
- production deploy verification.

Acceptance:

- investor/agent archive can be uploaded and restored;
- failed upload never marks source safe for deletion;
- old ACTIVE archive expires only after its R2 object deletes, and fails closed on storage errors;
- policy matches the chosen retention rule.

### R7b — R2 media uploads

Status: Partial (upload works; cleanup gaps remain)
Code verified: `src/lib/media/media.ts` validates WebP, stores under R2 prefix `media/`, lists objects, returns `/api/media/<fileName>`, and has `deleteMediaObject()`; `src/app/api/media/[fileName]/route.ts` serves public WebP with immutable cache headers. `r2-media.integration.test.ts` passed 2/2 on 2026-12-16.

Remaining:

- add a media delete/admin cleanup API or orphan-cleanup job (`deleteMediaObject` has no production caller yet);
- enforce a separate Preview bucket/prefix in code before enabling uploads there; current separation is documentation-only.

### R9 / Phase 6 — Dataset snapshots and owner evaluation

Status: Partial
Policy decided 2026-12-26: see D3 and D4 in **Owner decisions needed**.
Code verified: `src/app/api/admin/data/datasets/route.ts` provides draft create, approve, aggregate export and `MODEL_TRAINING` consent gating; cohorts below 20 are marked suppressed and filtered from export; `AiDatasetSnapshot` and `AnalyticsFact` models exist in `prisma/schema.prisma`.

Verified gaps:

- no audit trail for dataset create/approve/export/delete;
- export payload has schema, dataset id, minimum cohort, consent gate and cohorts, but no basis, approver or expiry metadata;
- same admin can create and approve (`approvedBy` only checks an admin exists);
- expiry is optional and there is no default 30-day expiry or cleanup job;
- `sourceCriteria` and `filePath` are stored but not used to build/export the snapshot payload;
- `tests/flows/admin/dataset-governance.flow.test.ts` does not assert that a below-20 cohort is actually suppressed;
- `AnalyticsFact` has no reader/writer or aggregation job;
- `src/features/owner-analytics/aggregate.ts` live-queries tables without cohort suppression;
- no anonymization service or 7-day analytics-copy cleanup.

Remaining:

- add audit trail and exported metadata (basis, approver, expiry);
- enforce owner approval separation and default expiry/cleanup;
- store snapshot export payload or apply `sourceCriteria`;
- implement `AnalyticsFact` aggregation/daily batch and anonymization service;
- add a test proving a below-20 cohort is suppressed.

Acceptance:

- no person-level rows in the owner analytics dashboard;
- export requires owner approval;
- every dataset has basis, expiry and audit trail.

### R10 — Legal final check

Status: Partial (owner/lawyer work)
Policy decided 2026-12-26: D4 training scope and retention; D5 legal approval remains open.
Verified: all legal drafts still carry `Draft — final check by the company lawyer.`; no public legal page route exists under `src/app`; privacy policy was updated on 2026-12-25 for consent-gated PostHog wording.

Remaining:

- company lawyer final check for EN/BM privacy policy, member terms, agent terms and AI consent text;
- confirm retention periods and reconcile with code: 7-day analytics-copy cleanup missing; 90-day R2 archive of MEMBER chats undocumented; multi-year investor/agent hold and tenant-key policy; consent history/expiry;
- confirm cross-border AI wording and `MODEL_TRAINING` scope (plan v1 says evaluation only, no training);
- publish legal pages in the app and replace raw consent keys in UI with approved wording;
- remove draft footers after lawyer confirmation.

Acceptance:

- legal drafts marked final only after lawyer confirmation;
- all product flows match final legal text.

### R12 — Environment key wiring and canonical source

Status: Code/docs done locally; production scope check pending
Verified in code/docs: `.env.example` and `DEPLOYMENT.md` document canonical sources; `AI_GATEWAY_ID` selects the gateway adapter; `PROVIDER_KEY_ENCRYPTION_SECRET` protects provider credentials/archive; `R2_*` feeds archive/media storage; `MAP_PROVIDER_API_KEY` is a server fallback while admin settings are canonical; `CLOUDFLARE_GATEWAY_ID` is deprecated; `DEFAULT_FAST_MODEL`/`DEFAULT_STRONG_MODEL` are inactive; Turnstile keys are inactive and reserved for future visitor verification.

Remaining (owner/deployment check):

- confirm all active server secrets exist in Fly with the correct environment scope;
- confirm no secret reaches browser bundles or public env;
- confirm Turnstile remains intentionally inactive (or remove the unused credentials later by owner decision);
- keep `DEPLOYMENT.md` aligned with the live environment.

Acceptance:

- every configured secret is either used or intentionally removed;
- one canonical source per value;
- no secret in client bundle;
- `DEPLOYMENT.md` matches runtime.

### R13 — Vercel usage and production hosting

Status: Switching back 2026-12-27 — Vercel Pro active; Vercel Container release path restored; Cloudflare Worker points to `https://propertyzentra.vercel.app/api/jobs/tick` with `SCHEDULER_TICK_ENABLED=true`; Fly config kept as manual fallback. Production verification pending.
Previous record (2026-12-26): Fly app `propertyzentra` ran from one 1 GB Machine in `sin`; `verify-production.ts` passed all checks; `/api/health` showed database, AI config, storage and scheduler `ok`; admin sign-in, AI chat and authenticated `/api/jobs/tick` passed; Fly trial stopped the Machine every 5 minutes without a card.
Completed for Vercel return: release-production.yml restored to Vercel staged Container build, controlled migration, no-rebuild promotion, post-promotion verification including runtime logs; verify-production defaults to Vercel and checks runtime error logs; deployment compatibility enforces Vercel main deployments stay disabled; Worker ready to run the minute scheduler on Vercel Pro; deployment docs, privacy processor wording and Fly fallback notes updated.

Remaining:

- complete the Vercel Pro production release and verify `/api/health`, auth, APIs, static assets and runtime logs;
- verify the Cloudflare Worker minute scheduler tick records fresh `scheduler:worker` status on Vercel and the two daily triggers still reach `/api/jobs/tick`;
- owner: confirm Vercel Production env `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL` use `https://propertyzentra.vercel.app` (or the verified custom domain) and Google OAuth includes that origin and `/api/auth/callback/google`; test Google login and one upload;
- measure Fluid CPU and function usage on the Vercel Pro dashboard with the minute scheduler active;
- optionally add a custom domain and update Vercel env, GitHub `PRODUCTION_URL`/`NEXT_PUBLIC_APP_URL`, Worker `JOB_TICK_URL` and Google OAuth.

Acceptance:

- production serves from the Vercel Pro Container Runtime with a healthy `/api/health` — release workflow restored; verification pending;
- one authenticated Worker tick runs due workflows, publishing, notifications, appointment lifecycle and recovery — Worker config updated; production observation pending;
- daily retention jobs reach the Vercel route — Worker config updated; daily trigger check pending;
- no production release depends on Fly — Vercel release workflow restored; Fly remains manual fallback only.

### R14 — Chat post-response AI work

Status: Done locally; production measurement pending
Completed: `extraction-gate.ts` skips provider calls for greetings/transient questions; explicit remember stays deterministic; implicit durable cues still extract; manual consolidation can force provider extraction; incomplete replies are skipped; summary refresh waits for 10 eligible messages; `after()` remains the scheduling path.

Remaining:

- measure real `AiUsageLog` and DB write deltas after deployment before claiming the full Vercel usage effect.

---

## Environment key wiring map

| Area | Keys | Current wiring status | Tracker task |
|---|---|---|---|
| Phase 0.5 — AI Gateway | `CLOUDFLARE_AI_GATEWAY_BASE_URL` | Read by `src/lib/ai/gateway/cloudflare.ts`; production uses active gateway and fails closed when unconfigured. | R1 |
| Phase 0.5 — AI Gateway | `CLOUDFLARE_AI_GATEWAY_TOKEN` | Wired in Cloudflare gateway adapter headers. | R1 |
| Phase 0.5 — Cloudflare discovery | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Wired in Cloudflare model discovery; Worker CI deploy uses the same secrets. | R1, R2, R6 |
| Phase 0.5 — Gateway config | `CLOUDFLARE_GATEWAY_ID` | Deprecated; not read; gateway id is part of the base URL. | R1, R12 |
| Phase 0.5 — Model dashboard | `DEFAULT_FAST_MODEL`, `DEFAULT_STRONG_MODEL` | Inactive env keys; model defaults live in `AiModelCatalogue`/assistant profiles. | R2, R12 |
| Phase 0.5 — Provider keys | `PROVIDER_KEY_ENCRYPTION_SECRET` | Used by encrypted chat archives and AI provider credentials; legacy compatibility columns remain during the migration window. | R1, R2, R7, R12 |
| Phase 0.5 — Gateway selection | `AI_GATEWAY_ID` | Selects gateway adapter from registry; default `cloudflare`; unknown ids fail closed. | R1, R12 |
| Phase 1–3 — Map config | `MAP_PROVIDER_API_KEY`, `NEXT_PUBLIC_MAP_PROVIDER` | `MAP_PROVIDER_API_KEY` is a server fallback; `NEXT_PUBLIC_MAP_PROVIDER` is inactive; admin settings are canonical. | R12 |
| Phase 4 — Security controls | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Inactive and reserved for future visitor verification; no verification code in app yet. | R4, R12 |
| Phase 5 — Jobs | `CRON_SECRET` | Route auth wired; job registry live; Worker deployed with secret and schedules; production rollout verification pending. | R5, R6 |
| Phase 7 — R2 archive/media | `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT` | Used by shared R2 storage boundary for encrypted archive and media. | R7, R7b |
| Phase 7 — R2 archive/media | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Used by shared R2 storage boundary for encrypted archive and media. | R7, R7b, R12 |

---

## Verification history

| Date | Scope | Result |
|---|---|---|
| 2026-12-29 | R7 archive expiry cleanup | Added `retentionChatArchiveDays` (default 90, admin Setting) and expiry pass in `CHAT_ARCHIVE_RETENTION`: old ACTIVE archives delete their R2 object first, then change to `EXPIRED`; storage failure keeps ACTIVE for retry; expired rows cannot restore. Verified: phase0 100/100, `r2-archive` 4/4, `r2-archive-retention` 8/8 (real R2/Neon, including expiry failure retry and setting override), `governance` flow 11/11, `tsc --noEmit`, ESLint, standalone production build without database URLs. Not deployed; full integration/flow suites not run. |
| 2026-12-28 | R7 chat archive policy | MEMBER excluded from R2 and deleted locally after `retentionChatHistoryDays` (default 90); INVESTOR/AGENT archive under agency/user owner; `/api/account/chat-archives` owner list/restore; admin owner display and audit meta; docs updated. Verified: `r2-archive` 4/4, `r2-archive-retention` 6/6, `governance` flow 11/11, phase0 99/99, `tsc --noEmit`, ESLint, standalone production build without database URLs. Not deployed; full integration/flow suites not run. |
| 2026-12-28 | Speed Insights consent and privacy gaps | Moved Vercel Speed Insights into the root consent bridge, added a `WEB_ANALYTICS`-aware `beforeSend` gate (public paths only, strips query/hash, drops events after withdrawal), bumped `CONSENT_POLICY_VERSION` to 2026-12-28, and updated EN/BM privacy and consent wording plus L2/L3 docs. `tests/phase0` 99/99, legal checker PASS, `tsc --noEmit`, ESLint, standalone production build, `verify:compat` and `verify:security` passed. Temporary rendered consent-gate test passed and was removed. Not deployed; browser E2E not run. |
| 2026-12-27 | Vercel Pro production switch | Restored Vercel staged Container release workflow, Vercel post-promotion verification with runtime logs, Worker `JOB_TICK_URL=https://propertyzentra.vercel.app/api/jobs/tick` and `SCHEDULER_TICK_ENABLED=true`, Vercel env/Vercel module docs and privacy processor wording; GitHub `PRODUCTION_URL` and `NEXT_PUBLIC_APP_URL` variables set to Vercel origin; local `verify:compat`, `verify:env`, `tsc --noEmit`, ESLint and standalone production build passed; phase0 97/97 passed. Release pipeline integration tests require a local app server and were not rerun. Production release and Fluid CPU measurement pending. |
| 2026-12-26 | Fly.io production migration | `https://propertyzentra.fly.dev` live from one 1 GB always-on Machine in `sin`; `verify-production.ts` all checks pass; `/api/health` database/AI/storage/scheduler all `ok`; scheduler heartbeat + due Blog Research workflow run observed; real admin sign-in, capabilities and AI chat returned `OK` via `MiniMax-M2.5` (test consent/session cleaned up); Cloudflare Worker redeployed with Fly `JOB_TICK_URL`; authenticated `/api/jobs/tick` 200; Fly trial stops Machine every 5 minutes until owner adds a card; phase0 tests 97/97, scheduler-contract/validation 14/14, job-registry 6/6, `request-ip` 3/3; typecheck/lint/compat/env pass. |
| 2026-12-26 | Pipeline validation and status upgrade | Component/contract suite 586/586; full integration suite all files pass; full flow suite all files pass (including new `ai-readiness-gate`); `bunx tsc --noEmit`, `bun run lint`, standalone production build (no DB env), `verify:security`, `verify:compat` and `verify:env` pass. Browser E2E not run (owner verifies UI; browser automation prohibited); commit `71cf0a9`. |

| 2026-12-26 | Phase 0 completion | `foundation.test.ts` + `analytics-contract.test.ts` 33/33 pass; ESLint pass; commit `4688c22`. |
| 2026-12-26 | Phase 2 and Phase 3 | Local flows `knowledge-base` 2/2, `chat-summaries` 2/2, `chat-context-tabs` 1/1, `memory-ui` 6/6, `home-search-memory` 6/6, `ai-input-boundaries` 8/8; integrations `knowledge-search` 1/1, `memory-retrieval` 6/6; typecheck, lint, compat and security pass; commit `161e9fd`. Three pre-existing prompt-baseline component failures were observed and not caused by these changes. |
| 2026-12-25 | Phase 1 chat memory controls | Local flows `memory-ui` 6/6, `home-search-memory` 6/6, `memory-consolidation` 2/2, `memory-sources` 2/2, `ai-input-boundaries` 8/8, `memory-isolation` 4/4; commits `7513405`, `8c8b480`. |
| 2026-12-25 | R8 agency memory and R1/R2 checks | Agency isolation/sharing/admin flows passed; `memory-retrieval` 6/6; local typecheck, lint and build passed; R1/R2 local gateway and model-catalog checks passed. |
| 2026-12-24 | R1/R2 runtime and egress | `ai-egress-security` 8 pass, custom-provider runtime 9 pass, model-catalog 8 pass, admin flows 14 pass. |
| 2026-12-21 | Phase 4 governance, R3, R4, retention | `governance.flow.test.ts` 11/11; `data-governance-retention.integration.test.ts` 4/4; typecheck, lint, build, security and compat passed. |
| 2026-12-20 | Full-system hardening pass | P0/P1 fixes landed; typecheck, lint, component, integration and flow suites passed. |
| 2026-12-16 | Initial phase audit | Baseline flows and integration checks recorded; later audits rechecked the gaps above. |

## Source of truth

- Current execution status: this file.
- Design details: the old plan file listed above.
- Cron decisions: `docs/CRON-JOB-DECISIONS.md`.
- Runtime structure: `ARCHITECTURE.md`.
- Deployment and secrets: `DEPLOYMENT.md`.
- AI behavior: `.claude/CLAUDE.md`.
