# tests/support/

> L2 | Parent: ../CLAUDE.md

Local test harness. It owns the real server lifecycle, real session helpers and deterministic fixtures.

- `app-server.ts`: allocates one free port, starts one Next dev server, logs startup output, and kills the process tree on exit.
- `app-client.ts`: signs up and signs in through real Better Auth, reuses the runner's shared session cookie (`LOCAL_TEST_COOKIE`), gives each file a unique `LOCAL_TEST_CLIENT_IP`, and routes rendered-component fetches to the local app.
- `run-local-flows.ts`: starts one local LPEPH BIS fixture and the server once, signs in the shared test user once, injects runtime URLs and the shared session into each file's process, then runs each requested flow or integration test file in its own Bun process so Sentinel never sees repeated sign-ins from one client IP.
- `lpeph-bis-fixture.ts`: deterministic Firm/Member/Negotiator BIS search fixture and exported test records; rejects failing registrations with HTTP 503 and serves missing-image responses for photo fallback tests.

Test files never start their own server, never assume a fixed port or external workspace server,
and must fail loudly when the shared runner prerequisites are missing.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
