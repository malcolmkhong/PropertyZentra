# tests/integration/

> L2 | Parent: ../CLAUDE.md

Critical local integration tests that do not have a user-facing UI entry point.

- `jobs/`: cron boundary authentication and job-runner state transitions.
- `storage/`: encrypted R2 archive upload/checksum-verified restore, approved archive-before-delete retention, and R2 media upload/public delivery workflows.
- `deployment/`: production verification endpoint checks against the real local app and database.
- `ai/`: custom AI provider/gateway runtime execution with a mocked transport fetch.

Run with `bun run test:integration`. Storage tests require local R2 credentials and never run in GitHub CI.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
