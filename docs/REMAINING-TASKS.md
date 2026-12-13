# Remaining Tasks Tracker

Status: active tracker  
Last audited: 2026-12-14  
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

| Phase | Status |
|---|---|
| Phase 0 — Contracts, consent, schema | done |
| Phase 0.5 — Cloudflare AI Gateway and model dashboard | partial |
| Phase 1 — Member home-search memory | mostly done |
| Phase 2 — Knowledge base and citations | mostly done |
| Phase 3 — Chat summaries and context controls | mostly done |
| Phase 4 — Full admin data governance | mostly done |
| Phase 5 — Agent and agency memory | not started |
| Phase 6 — Owner intelligence and evaluation | partial |

## Priority order

1. Finish Phase 0.5 gateway proof and dashboard controls.
2. Close admin governance gaps.
3. Build job registry and cron handlers.
4. Implement R2 archive and restore.
5. Build agent/agency memory.
6. Build evaluation/dataset governance.
7. Complete legal and policy checks.

---

## R1 — Verify Cloudflare AI Gateway as sole production runtime

Status: partial  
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

Status: partial  
Priority: high  
Reference: old plan §5.6.2, `/admin/ai/models`

### Remaining

- verify live model sync from Cloudflare Workers AI;
- verify custom provider sync from MiniMax;
- verify pricing/source tags;
- verify fast/strong/role model assignment updates runtime immediately;
- verify killswitch toggles;
- verify last-verified timestamps;
- add real workflow test for changing a model without code change.

### Acceptance

- admin changes model assignment;
- next AI reply uses the new model;
- no code edit or redeploy required;
- secrets masked.

---

## R3 — Admin cost page

Status: not done  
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

Status: not done  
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

Status: not done  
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

Status: not done  
Priority: medium  
Reference: `docs/CRON-JOB-DECISIONS.md`

Blocked by: R5 and owner approval per job.

### Remaining

- implement Cloudflare Worker/Cron caller;
- set schedule;
- store `CRON_SECRET` in Cloudflare and Vercel;
- add monitoring/logging;
- deploy only after at least one real handler exists.

### Acceptance

- schedule calls `/api/jobs/tick`;
- auth succeeds with Bearer secret;
- unauthorized calls return 401;
- job runs are visible in logs/ledger.

---

## R7 — R2 archive and restore

Status: not done  
Priority: high  
Reference: old plan §3.3, §10.6, `src/lib/automation/cloud-retention.ts`

### Remaining

- implement real R2 upload with existing config helper;
- encrypt archive before upload;
- store object key in database;
- add restore flow;
- verify checksum/integrity;
- add retry job;
- add legal retention mapping;
- add admin-only restore tool or page;
- never delete source rows before verified archive.

### Acceptance

- investor/agent archive can be uploaded;
- archive can be restored;
- failed upload never marks source safe for deletion;
- keys and credentials stay server-side.

---

## R8 — Agent and agency memory

Status: not started  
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

Status: partial  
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
