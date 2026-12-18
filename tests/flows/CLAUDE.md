# tests/flows/

> L2 | Parent: ../CLAUDE.md

Real local user-flow tests. Each test drives a rendered component or real route from a user action to the final visible result, database state, or error message.

- `account/`: member home-search memory, consent, data rights, account features, and Better Auth email sign-up/sign-in with Sentinel protection.
- `admin/`: admin dashboards and governance screens.
- `agent/`: agent memory isolation and LPEPH verification API/UI flows, including profile fetch, gate, reset, admin recheck, and directory visibility.

Run through `bun run test:flow`. The runner starts one real Next server and runs each file in its own process.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
