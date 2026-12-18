# tests/support/

> L2 | Parent: ../CLAUDE.md

Local test harness. It owns the real server lifecycle and real session helpers.

- `app-server.ts`: allocates one port, starts one Next dev server, logs startup output, and kills the process tree on exit.
- `app-client.ts`: signs up and signs in through real Better Auth and routes rendered-component fetches to the local app origin.
- `run-local-flows.ts`: starts one local LPEPH BIS fixture and the server once, exposes `LPEPH_BIS_BASE_URL` to the Next process, then runs each listed test file in a separate Bun process.
- `lpeph-bis-fixture.ts`: deterministic Firm/Member/Negotiator BIS search fixture and exported test records; rejects failing registrations with HTTP 503 and serves missing-image responses for photo fallback tests.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
