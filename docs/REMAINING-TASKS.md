# Remaining Tasks Tracker

Status: active tracker  
Last audited: 2026-12-16  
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
| Phase 0 — Contracts, consent, schema | done | Foundation contracts, consent and schema complete. |
| Phase 0.5 — Cloudflare AI Gateway and model dashboard | done | R1 and R2 done; R12 environment wiring done. |
| Phase 1 — Member home-search memory | mostly done | Core memory flow exists; no open tracker task for this phase. |
| Phase 2 — Knowledge base and citations | mostly done | Core KB and citation flow exists; no open tracker task for this phase. |
| Phase 3 — Chat summaries and context controls | mostly done | Core summaries and controls exist; no open tracker task for this phase. |
| Phase 4 — Full admin data governance | done | R3, R4, R9 and archive restore governance done; R12 done. |
| Phase 5 — Agent and agency memory | partial | R8 core scopes pass; UI badge/indicator pending. R6 cron deployed; production rollout and monitoring pending. |
| Phase 6 — Owner intelligence and evaluation | partial | R9 dataset governance done; remaining evaluation work not tracked as complete. |
| Phase 7 — R2 archive and restore workstream | done | R7 and R7b done: encrypted archive, restore, retention job and R2 media. Legal retention wording remains under R10. |

## Priority order

1. Verify production cron tick after next production rollout; add alerting (R6).
2. Finish agent/agency memory UI indicator and final checks (R8).
3. Complete legal and policy final checks; confirm retention periods (R10).
4. Keep the old plan as reference only (R11).

## Environment key wiring map

| Phase / area | Keys | Current wiring status | Tracker task |
|---|---|---|---|
| Phase 0.5 — AI Gateway | `CLOUDFLARE_AI_GATEWAY_BASE_URL` | Wired in gateway builder; production runtime uses Gateway and fails closed when missing. | R1 |
| Phase 0.5 — AI Gateway | `CLOUDFLARE_AI_GATEWAY_TOKEN` | Wired in OpenAI/Anthropic gateway headers. | R1 |
| Phase 0.5 — Cloudflare discovery | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | Wired in Cloudflare model discovery; Worker CI deploy uses the same secrets. | R1, R2, R6 |
| Phase 0.5 — Gateway config | `CLOUDFLARE_GATEWAY_ID` | Declared but unused; base URL carries gateway id. Kept as deprecated/non-canonical. | R1, R12 |
| Phase 0.5 — Model dashboard | `DEFAULT_FAST_MODEL`, `DEFAULT_STRONG_MODEL` | Inactive env keys; model defaults are DB settings. | R2, R12 |
| Phase 0.5 — Provider keys | `PROVIDER_KEY_ENCRYPTION_SECRET` | Used by encrypted chat archive service; custom provider encryption still not implemented. | R2, R7, R12 |
| Phase 1–3 — Map config | `MAP_PROVIDER_API_KEY`, `NEXT_PUBLIC_MAP_PROVIDER` | Env keys not read; code uses admin settings `mapProviderApiKey` and `mapProvider`. | R12 |
| Phase 4 — Security controls | `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Inactive; no Turnstile verification in app. | R4, R12 |
| Phase 5 — Jobs | `CRON_SECRET` | Route auth wired; job registry live; Worker deployed with secret and schedule; Vercel Production rollout verification pending. | R5, R6 |
| Phase 7 — R2 archive | `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT` | Used by shared R2 storage boundary for encrypted archive and media. | R7, R7b |
| Phase 7 — R2 archive | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Used by shared R2 storage boundary for encrypted archive and media. | R7, R7b, R12 |

---

## R1 — Verify Cloudflare AI Gateway as sole production runtime

Status: done  
Verification: code audit on 2026-12-15 confirms production `aiRuntimeMode()` always returns `gateway`; `runAiCompletion()` applies `withGatewayBaseUrl()` in gateway mode; missing Gateway config fails through `describeAiSetupProblem()`; chat and automations both call `runAiCompletion()`.  
Priority: high  
Reference: old plan Phase 0.5, §5.6

### Remaining

- prove every production completion path uses Cloudflare AI Gateway;
- confirm no direct provider call is possible in production;
- confirm `AI_RUNTIME_MODE=dev-direct` cannot activate in production;
- add runtime guard/log for missing Gateway config;
- verify custom provider calls route through Gateway;
- verify server-side provider keys never reach browser bundles.

### Acceptance

- production request with missing Gateway config fails closed;
- all assistant and copilot AI calls show Gateway usage;
- no direct MiniMax provider call in production logs;
- tests cover the production/dev split.

---

## R2 — Complete model dashboard controls

Status: done  
Verification: `tests/flows/admin/model-dashboard.flow.test.ts` passed 3/3 on 2026-12-15. Live sync and pricing metadata are present; remaining optional tag/timestamp refinements are non-blocking.  
Priority: high  
Reference: old plan §5.6.2, `/admin/ai/models`

### Remaining

- verify live model sync from Cloudflare Workers AI;
- verify custom provider sync from MiniMax;
- verify pricing/source tags;
- verify fast/strong/role model assignment updates runtime immediately; DONE: `tests/flows/admin/model-dashboard.flow.test.ts` passed 3/3 on 2026-12-14. Admin can save enabled, roles, fast and strong flags; only one fast default remains active.
- verify killswitch toggles; DONE through enabled flag in the same workflow test.
- verify last-verified timestamps;
- add real workflow test for changing a model without code change. DONE: same workflow test covers admin PATCH and GET through real server/DB.

### Acceptance

- admin changes model assignment;
- next AI reply uses the new model;
- no code edit or redeploy required;
- secrets masked.

---

## R3 — Admin cost page

Status: done  
Completed: 2026-12-14  
Verification: `tests/flows/admin/governance.flow.test.ts` covers admin/anonymous/member access and the cost payload used by the page.  
Priority: high  
Reference: old plan §7.8

### Remaining

- add `/admin/data/cost`;
- show messages, tokens, cached tokens, RM estimate;
- show provider/model breakdown;
- show daily/monthly trend;
- use existing analytics service for aggregation;
- add nav entry and guard.

### Acceptance

- admin sees real cost data from `AiUsageLog`;
- no secret provider data exposed;
- no fabricated metrics.

---

## R4 — Admin access audit page

Status: done  
Completed: 2026-12-14  
Verification: `tests/flows/admin/governance.flow.test.ts` covers admin/anonymous/member access, merged audit sources and a real `AiMemoryEvent` row.  
Priority: high  
Reference: old plan §7.6

### Remaining

- add `/admin/data/access-audit`;
- search by user, scope, action, date;
- show reason-based memory detail access;
- show KB/admin data access events;
- export audit rows;
- add admin guard.

### Acceptance

- every admin memory detail read has an audit row;
- page shows actor, target, reason, timestamp;
- export does not expose secrets.

---

## R5 — Job registry and job handlers

Status: done  
Completed: 2026-12-14  
Verification: `tests/integration/jobs/job-registry.integration.test.ts` covers anonymous auth rejection, wrong bearer rejection, unknown job dead-lettering and no duplicate execution.  
Priority: high  
Reference: `docs/CRON-JOB-DECISIONS.md`, old plan §10.6

### Remaining

- create job handler registry;
- register approved job handlers only;
- make `/api/jobs/tick` call registry after claiming due jobs;
- add completion, retry, failure, and dead-letter handling;
- add idempotency checks;
- add real workflow tests.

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
- schedule `0 19 * * *` (03:00 Malaysia) for approved `CHAT_ARCHIVE_RETENTION`;
- Worker secret `CRON_SECRET` and Vercel Production env;
- automatic Worker deploy workflow on `main` changes under `workers/cron-tick/**`.

### Remaining

- verify production tick auth succeeds after next production rollout;
- add alerting/monitoring beyond Worker console errors.

### Acceptance

- schedule calls `/api/jobs/tick`;
- auth succeeds with Bearer secret;
- unauthorized calls return 401;
- job runs are visible in logs/ledger.

---

## R7 — R2 archive and restore

Status: done  
Completed: 2026-12-15; upgraded 2026-12-16  
Verification: `tests/integration/storage/r2-archive.integration.test.ts` passed 3/3 on 2026-12-16 with real encrypted R2 upload, re-archive checksum update, verified restore and cleanup. `tests/flows/admin/governance.flow.test.ts` passed 6/6 including admin archive list/restore API and audit logging. `tests/integration/storage/r2-archive-retention.integration.test.ts` covers approved archive-before-delete retention, role mapping, idempotency, failure preservation and recurring enqueue.  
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

- None in R7; legal retention period confirmation stays in R10.

### Acceptance

- investor/agent archive can be uploaded;
- archive can be restored;
- failed upload never marks source safe for deletion;
- keys and credentials stay server-side.

---

## R7b — R2 media uploads

Status: done  
Completed: 2026-12-16  
Verification: `tests/integration/storage/r2-media.integration.test.ts` passed 2/2 on 2026-12-16 using real R2 upload, listing, public `/api/media` delivery, and safe file-name rejection.  
Priority: high

- Runtime media uploads (admin hero, agent listing photos, AI `media_upload`) store under R2 prefix `media/` and return `/api/media/<fileName>` URLs with immutable caching.
- `public/uploads` remains static seed assets only; `media_list` reads R2 objects.
- Production Vercel env has R2_*; Preview must use a separate bucket/prefix before enabling uploads there.

---

## R8 — Agent and agency memory

Status: partial  
Verification: `tests/flows/agent/memory-isolation.flow.test.ts` passed 2/2 on 2026-12-15. Same-agency agents share `AGENCY_WORK`, private `AGENT_WORK` stays private, other agencies are denied. Remaining: optional UI badge/indicator.  
Priority: medium-high  
Reference: old plan Phase 5

### Remaining

- add `AGENT_WORK` memory scope;
- add `AGENCY_WORK` memory scope;
- org scope resolver;
- cross-agent deny-by-default;
- agent memory proposal flow;
- admin sharing rules;
- agent UI badge and agency-shared indicator;
- tests for same human with member + agent roles.

### Acceptance

- two agents from different agencies cannot read each other's memory;
- agency memory requires explicit permission and audit;
- member and agent memory never merge.

---

## R9 — Dataset snapshots and evaluation governance

Status: done  
Completed: 2026-12-15  
Verification: `tests/flows/admin/dataset-governance.flow.test.ts` passed 3/3 on 2026-12-15. Covers admin-only access, draft export refusal, approval, aggregate export, cohort suppression and exported/approved metadata.  
Priority: medium  
Reference: old plan Phase 6, §8.3

### Remaining

- add admin dataset snapshot page;
- evaluation dataset creation workflow;
- legal basis and expiry fields visible;
- owner approval before export;
- cohort suppression under 20;
- anonymization checks;
- no training on user data in v1.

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
- confirm retention periods;
- confirm cross-border AI wording;
- publish final version and remove draft footer.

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

Status: done  
Completed: 2026-12-15  
Verification: `.env.example` and `DEPLOYMENT.md` now mark canonical sources. `PROVIDER_KEY_ENCRYPTION_SECRET` is wired into encrypted archive, `R2_*` are used by the archive service, `MAP_PROVIDER_API_KEY` is a server fallback, Cloudflare Gateway discovery keys are wired, Turnstile and default-model env keys are documented as inactive because DB/settings are canonical.  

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
- wire `PROVIDER_KEY_ENCRYPTION_SECRET` into custom-provider encryption or remove it;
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
