# src/features/data-retention/
> L2 | Parent: .claude/CLAUDE.md

Owner-approved daily governance retention. `retention.ts` owns `DATA_GOVERNANCE_RETENTION`: it reads cutoff days from `Setting` keys `retentionMemoryDeletedDays`, `retentionMemoryExpiredDays`, `retentionAuditDays`, `retentionUsageDays` and `retentionConsentDays`, first flips active `AiMemory` rows with `expiresAt <= now` to `expired` in bounded batches, then deletes bounded batches of old deleted/expired `AiMemory`, audit rows (`AiMemoryEvent`, `KbChange`, AUDIT `SystemLog`), aged `AiMemoryRevision` snapshots, `AiUsageLog` and withdrawn/expired `AiDataConsent` rows. Deleted memory uses explicit `deletedAt` with `updatedAt` fallback for legacy rows; memory revisions also cascade when their owning `AiMemory` row is purged. Live active memory and active consents never match a deletion predicate. Each batch is capped and every run audits a `SystemLog` summary (`source = data-retention`) when rows are expired, deleted or remain, including `markedExpired`. `index.ts` is the single entry point.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
