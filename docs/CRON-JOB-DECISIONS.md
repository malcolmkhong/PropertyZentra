# Cron Job Decision System

This file is the dynamic cron decision rule for PropertyZentra.

Do not treat this file as a fixed list of cron jobs. Do not assume a feature needs cron because a similar product uses cron. Decide from the actual feature requirement each time.

## Owner decision

The owner approved this rule:

- The AI evaluates every new feature or capability.
- The AI decides whether scheduled execution is necessary.
- The AI presents the recommendation to the owner.
- The AI does not implement cron before owner approval.
- After approval, the AI implements the accepted recommendation.

## When to evaluate

Run this decision process when any of these changes:

- a new feature is added;
- an existing feature gains background work;
- a service starts writing “due”, “pending”, “expired”, “scheduled”, or “retry” state;
- a feature needs cleanup, rollup, archive, reminder, expiry, or retry;
- an external system must be called without a user session;
- a new schedule or recurring operation is proposed.

## Decision test

For each feature, answer these questions in order:

1. Does the work need to happen when no user is present?
2. Is the work recurring or delayed?
3. Can the work be retried safely?
4. Does the work need a user session?
5. Can the work wait for the next user request?
6. Would doing it on request make a page or API slow?
7. Does the work touch PDPA data, money, quotas, archives, or deletion?
8. What happens if the job runs twice?
9. What happens if the job never runs?
10. Who owns the business rule?

## Decision result

Use one of these results:

| Result | Meaning | Action |
|---|---|---|
| `NO_CRON` | Work happens only from user action. | No cron. |
| `REQUEST_TIME` | Work is small and should happen in the request. | No cron. |
| `QUEUE_ONLY` | Work is delayed but another worker already owns it. | Use existing queue/worker. |
| `CRON_CANDIDATE` | Work needs unattended recurring execution. | Present proposal to owner. |
| `CRON_REQUIRED` | Work must run on schedule for correctness or compliance. | Present proposal to owner. Strongly recommend. |

## Recommendation format

Before implementation, present this exact block to the owner:

```markdown
## Cron Decision: <feature name>

Result: <NO_CRON | REQUEST_TIME | QUEUE_ONLY | CRON_CANDIDATE | CRON_REQUIRED>

Reason:
- <short reason>

What should run:
- <operation>

Why scheduling is needed:
- <reason>

Suggested schedule:
- frequency: <hourly | daily | weekly | custom>
- timezone: Asia/Kuala_Lumpur
- time: <time if daily or weekly>

Data and services touched:
- tables: <tables>
- services: <services>
- external systems: <Cloudflare R2 | email | none>

Impact:
- benefit: <benefit>
- risk: <risk>
- PDPA impact: <none | low | medium | high>

Safety:
- idempotency: <how duplicate runs stay safe>
- retry policy: <attempts and backoff>
- failure handling: <what happens on failure>
- rollback: <manual recovery>

Implementation plan:
- jobKey: <STABLE_UPPER_SNAKE_CASE>
- handler: <module path>
- ledger: AiJobLedger
- trigger: Cloudflare Cron -> POST /api/jobs/tick
- test: <real workflow test>

Approval required before implementation: yes
```

## After owner approval

Implement in this order:

1. Add or update the job definition in this file.
2. Add the handler under the owning feature module.
3. Register the handler in the job registry.
4. Add a real workflow test. Do not add a meaningless unit-only test.
5. Add or update the Cloudflare Cron schedule only when the handler is live.
6. Keep `CRON_SECRET` server-side only.
7. Update `ARCHITECTURE.md`, `.claude/CLAUDE.md`, and `DEPLOYMENT.md` if the runtime contract changes.
8. Run verification through the normal CI flow.

## Job definition record

Approved jobs use this record format:

```markdown
### <JOB_KEY>

Status: <planned | enabled | disabled | retired>

Feature:
- <feature name>

Owner:
- <module path>

Run:
- frequency:
- timezone: Asia/Kuala_Lumpur
- time:

Purpose:
- <what this job does>

Why cron:
- <why this cannot wait for a user request>

Payload:
- <payload shape>

Idempotency:
- <how duplicate execution is safe>

Retry:
- <attempts and delay>

Failure:
- <what happens after repeated failure>

Data:
- <tables and services>

External:
- <external services>

Privacy:
- <PDPA impact>

Approved by:
- owner

Approved on:
- YYYY-MM-DD
```

## Runtime rule

Cloudflare Cron does not call feature handlers directly.

```text
Cloudflare Cron
  -> POST /api/jobs/tick (or ?run=scheduler for the automation tick)
  -> Authorization: Bearer CRON_SECRET
  -> claim due AiJobLedger rows
  -> job registry selects handler
  -> handler runs
  -> ledger status updates
```

Adding a new scheduled job must not require rewriting the cron trigger.

## Hard rules

- No cron without owner approval.
- No cron for user-triggered work.
- No cron where request-time work is enough.
- No duplicate scheduler systems.
- No secret in code.
- No secret in GitHub.
- No secret in logs.
- No job that is unsafe to run twice.
- No job that silently deletes data.
- No job that bypasses PDPA consent or retention rules.

## Current status

Approved cron jobs are listed below.

### CHAT_ARCHIVE_RETENTION

Status: enabled

Feature:
- Configurable chat retention: cloud archive for INVESTOR/AGENT chat sessions and local deletion for MEMBER chat sessions (default 90 days, Setting `retentionChatHistoryDays`), plus cloud archive expiry cleanup (default 90 days, Setting `retentionChatArchiveDays`)

Owner:
- `src/features/archive/`

Run:
- frequency: daily
- timezone: Asia/Kuala_Lumpur
- time: 03:00

Purpose:
- Find INVESTOR/AGENT/MEMBER chat sessions older than the configured retention period.
- Archive each INVESTOR/AGENT session encrypted to R2 per role and owner id (agency id for agency AGENT chats, otherwise user id) and checksum-verify the `ChatArchive` row.
- Delete old MEMBER chat sessions locally without uploading them to R2.
- Delete source messages, summary and session only after the archive verifies for archived roles.
- Expire old ACTIVE archives: delete the R2 object first, then mark `ChatArchive.status = "EXPIRED"`; remove at most one bounded batch per run and keep the row ACTIVE if storage deletion fails.

Why cron:
- Retention must run without a user session and after the inactive retention period.

Payload:
- Optional `{ cutoffDays?: number, archiveExpiryDays?: number, batchSize?: number }`; when omitted, `cutoffDays` comes from Setting `retentionChatHistoryDays` (default 90), `archiveExpiryDays` comes from `retentionChatArchiveDays` (default 90), and `batchSize` defaults to 50 for session retention and archive expiry.

Idempotency:
- One `AiJobLedger` row per `CHAT_ARCHIVE_RETENTION:<Malaysia date>` scope.
- Re-running archives the same session key idempotently and deletes only source rows still present.
- A session whose archive fails remains in the source tables and is retried.
- Re-running expiry skips non-ACTIVE rows and deletes R2 objects idempotently; a row stays ACTIVE until its storage object is deleted.

Retry:
- `runDueJobs` retries failed handlers up to 3 attempts with 60s × attempt delay capped at 15 minutes.

Failure:
- After 3 attempts the ledger row becomes `DEAD_LETTER`; source rows remain and the failure logs `SystemLog` `archive-retention` `archive_failed` (or `member_retention_failed` for MEMBER local deletion, or `archive_expiry_failed` for archive expiry).

Data:
- `ChatSession`, `ChatMessage`, `ChatBlock`, `AiChatSummary`, `ChatArchive`, `AiJobLedger`, `SystemLog`.

External:
- Cloudflare R2.

Privacy:
- medium — encrypted PDPA chat archive; source deletion begins only after checksum verification.

Approved by:
- owner

Approved on:
- 2026-12-16

### DATA_GOVERNANCE_RETENTION

Status: enabled

Feature:
- Daily bounded cleanup of old AI governance data using settings-driven retention cutoffs

Owner:
- `src/features/data-retention/`

Run:
- frequency: daily
- timezone: Asia/Kuala_Lumpur
- time: 03:30

Purpose:
- Before deleting, flip active `AiMemory` rows whose `expiresAt` has passed to `expired` in bounded batches.
- Delete `AiMemory` rows with status `deleted` whose `deletedAt` (or legacy `updatedAt` when `deletedAt` is null) is older than `retentionMemoryDeletedDays` (default 90 days).
- Delete `AiMemory` rows with status `expired` whose expiry is older than `retentionMemoryExpiredDays` (default 30 days).
- Delete audit rows (`AiMemoryEvent`, `AiMemoryRevision`, `KbChange`, AUDIT `SystemLog`) older than `retentionAuditDays` (default 365 days).
- Delete `AiUsageLog` rows older than `retentionUsageDays` (default 365 days).
- Delete `WITHDRAWN`/`EXPIRED` `AiDataConsent` rows older than `retentionConsentDays` (default 365 days).
- Live active memory and active consent rows are never deleted.

Why cron:
- Retention cleanup must run without a signed-in user and should not run inside member or admin request paths.

Payload:
- Optional `{ batchSize?: number, maxBatches?: number }`; defaults 250 rows per batch and 20 batches per category per run.

Idempotency:
- One `AiJobLedger` row per `DATA_GOVERNANCE_RETENTION:<Malaysia date>` scope, with `runAfter` at 03:30 Malaysia.
- Each category selects explicit status + age predicates and deletes only bounded ID batches; reruns match fewer rows and never delete active rows.
- If a batch cap is reached, remaining rows wait for the next scheduled run and the outcome notes `remaining`.

Retry:
- `runDueJobs` retries failed handlers up to 3 attempts with 60s × attempt delay capped at 15 minutes.

Failure:
- After 3 attempts the ledger row becomes `DEAD_LETTER`; no further deletion happens until the next scheduled day. Successful or remaining batches write a `SystemLog` row with `source = data-retention`, `action = pruned`.

Data:
- `AiMemory`, `AiMemoryRevision`, `AiMemoryEvent`, `KbChange`, `SystemLog`, `AiUsageLog`, `AiDataConsent`, `Setting`, `AiJobLedger`.

External:
- none.

Privacy:
- medium — irreversible deletion of old personal/audit rows; cutoffs are settings-driven and every deletion batch is audited.

Approved by:
- owner

Approved on:
- 2026-12-21

### AUTOMATION_SCHEDULER_TICK

Status: active on Vercel Pro Container from 2026-12-27 (Cloudflare Worker every-minute trigger `SCHEDULER_TICK_ENABLED=true`; Vercel Container runs no in-process timer)

Feature:
- Minute automation tick called from the Cloudflare Worker; Vercel Container instances never start in-process timers

Owner:
- `src/lib/automation/`

Run:
- frequency: every minute
- timezone: UTC
- time: `* * * * *`

Purpose:
- Run due SCHEDULE workflows.
- Publish blog posts whose scheduled time has passed.
- Drain new-match notifications, run appointment lifecycle expiry/reminders/no-shows, recover stale workflow runs after each workflow's timeout plus a 5-minute grace window, write a heartbeat every 15 minutes and prune map caches hourly at minute 13 UTC.

Why cron:
- The tick must run once across all instances without a user session. Per-instance timers multiply with Vercel Container cold-start fan-out. The Cloudflare Worker every-minute trigger keeps one Vercel Pro Container instance warm; this is active on Pro with usage monitoring.

Payload:
- Query `?run=scheduler`; no body.

Idempotency:
- Workflow claim advances `nextRunAt` before start; active run check reads the DB `RUNNING` row and a per-workflow Postgres advisory lock serializes start; blog, new-match and appointment updates claim atomically; heartbeat and prune use time-window guards. Workflow execution has a total deadline and the cron route caps it at 240 seconds under the 300-second function limit.

Retry:
- Per-stage failures log `SystemLog` `scheduler` `run`; the next every-minute tick retries. Daily jobs keep `runDueJobs` retry/dead-letter policy.

Failure:
- Stages fail independently and return error text in the scheduler summary; workflow failures stay visible in `WorkflowRun` and `SystemLog`.

Data:
- `Workflow`, `WorkflowRun`, `BlogPost`, `Setting`, `Appointment`, `SystemLog`, map cache tables.

External:
- none.

Privacy:
- low — notifications and audit rows use existing service and consent boundaries.

Activation:
- Owner activated Vercel Pro on 2026-12-27 and restored production to Vercel Container Runtime. The Worker every-minute trigger is ON (`SCHEDULER_TICK_ENABLED=true`) with `JOB_TICK_URL=https://propertyzentra.vercel.app/api/jobs/tick`. Scheduled workflows, scheduled blog publishing, new-match notifications and appointment lifecycle ticks run through the protected route. Self-hosted production keeps the in-process timer and must keep the Worker minute switch false.

Approved by:
- owner

Approved on:
- 2026-12-23

No other cron jobs are approved.
