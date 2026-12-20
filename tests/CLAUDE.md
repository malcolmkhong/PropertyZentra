# tests/

> L2 | Parent: ../.claude/CLAUDE.md

Local verification and browser layout checks only. No production secrets or silent skips.

- `flows/`: user-flow verification through the real local app, auth, routes, services and database. Rendered UI interactions are required where a UI entry point exists; API-entry route calls cover API-only flows. Run with `bun run test:flow`.
- `e2e/`: Playwright browser checks against a real local Next server, real Better Auth session and seeded database fixtures. Covers visual layout, overlay overlap, scrolling, resize geometry and viewport containment. Run with `bun run test:e2e`.
- `integration/`: critical non-UI paths against real services, database and storage; external boundaries may be mocked only when documented, and that evidence is partial. Run with `bun run test:integration`.
- `support/`: shared runner, one real local server, real auth/session helpers and deterministic fixtures. Test files never start their own server and never depend on a fixed or externally started port.
- `setup/`: DOM environment setup for component tests.
- `calendar/`, `genui/`, `map/`, `phase0/`, `refactor/`: retained component, contract and map-domain tests. Keep only tests protecting user-visible behavior, critical safety, or high-risk logic that cannot reasonably be covered in flows. Run with `bun run test:components`.

Rules:
- Required suites fail loudly when prerequisites are missing; never use skip mechanisms to hide missing prerequisites or count skipped tests as passing evidence.
- Tests create unique data and clean up rows/objects they create.
- Temporary tests are removed after the task; obsolete tests are deleted instead of accumulated.
- Layers, risk depth, commands and reporting rules live in `TESTING.md`.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
