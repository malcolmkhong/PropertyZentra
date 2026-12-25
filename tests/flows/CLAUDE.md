# tests/flows/

> L2 | Parent: ../CLAUDE.md

Local user-flow verification. Each test drives the real application path from a user or API entry
point to the final visible result, response, database state, or error message.

- `account/`: member home-search memory, memory sources/feedback, memory UI transparency (role-scoped tabs, agency warning, reply chip owned-fact popover and gold shimmer, activity notice API + Undo, context-panel memory/knowledge/usage tabs, chat forget, capabilities memory status and dock header badge), consent, data rights, account features, AI quota reservation release, AI readiness preflight gate, and Better Auth email sign-up/sign-in with Sentinel protection.
- `admin/`: admin dashboards, provider/model controls, memory metrics, memory consolidation and masked revision timeline, knowledge-base workflow/citation tests, chat-summary audit tests, and governance flows.
- `agent/`: agent memory isolation and LPEPH verification API/UI flows.
- `public/`: public page-map entrypoints, map API validation, and public property visibility boundaries.

Flow tests use rendered UI interactions where a UI entry point exists. API-entry flows are valid
user-facing route verification, but they are not UI E2E coverage; UI behavior needs a rendered
flow. Component-only or pure logic checks belong in `tests/` feature folders, not here.

Run through `bun run test:flow`. The shared runner starts one real Next server and LPEPH fixture,
then runs each file in its own process. Tests never start their own server, never use an external
fixed port, create unique data, clean up, and do not skip required cases.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
