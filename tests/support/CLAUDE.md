# tests/support/

> L2 | Parent: ../CLAUDE.md

Local test harness. It owns the real server lifecycle and real session helpers.

- `app-server.ts`: allocates one port, starts one Next dev server, logs startup output, and kills the process tree on exit.
- `app-client.ts`: signs in through real Better Auth and routes rendered-component fetches to the local app origin.
- `run-local-flows.ts`: starts the server once, then runs each listed test file in a separate Bun process.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
