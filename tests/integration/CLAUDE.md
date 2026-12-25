# tests/integration/

> L2 | Parent: ../CLAUDE.md

Critical local integration tests whose primary entry point is not a rendered UI. They run against
real services, database, and storage; an external boundary may be mocked only when documented,
and that evidence covers internal integration only.

- `jobs/`: cron boundary authentication, job-runner state transitions, scheduler-OFF skip/status recording and governance retention cleanup. `job-registry` requires `CRON_SECRET` and fails loudly when absent; `data-governance-retention` uses real Neon rows and the approved handler.
- `storage/`: encrypted R2 archive upload/checksum-verified restore, approved archive-before-delete retention, and R2 media upload/public delivery workflows. Requires R2 credentials and `PROVIDER_KEY_ENCRYPTION_SECRET`; fails loudly when absent.
- `deployment/`: production verification endpoint checks against the real local app and database.
- `ai/`: custom AI provider/gateway runtime execution with real DB and mocked external transport fetch, plus M1 memory lifecycle, M2 consolidation/revision contracts and M3 retrieval/feedback/summary/chat-eval contracts against real rows.
- `payments/`: concurrent credit updates, duplicate payment fulfilment and parallel chat charges against the real database.

Run all files with `bun run test:integration`. Never run storage/job integration tests in GitHub CI.
Required prerequisites fail loudly; no silent skip.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
