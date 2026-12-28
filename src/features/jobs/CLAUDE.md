# src/features/jobs/

> L2 | Parent: `.claude/CLAUDE.md`

- `types.ts` — React-free job record, handler, result and runner result contracts.
- `registry.ts` — `JOB_HANDLERS`, the frozen approved-handler map. Registers `CHAT_ARCHIVE_RETENTION` (including optional `archiveExpiryDays`) and `DATA_GOVERNANCE_RETENTION`; add jobs only after owner approval in `docs/CRON-JOB-DECISIONS.md`.
- `recurring.ts` — approved daily recurring job definitions; creates one idempotent `AiJobLedger` row per job and Malaysia date, with 03:30 Malaysia `runAfter` for `DATA_GOVERNANCE_RETENTION`.
- `runner.ts` — claims due `AiJobLedger` rows with a status guard, executes registered handlers, records success, retry or dead-letter state, and never runs unapproved job keys.
- `index.ts` — single public entry point.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
