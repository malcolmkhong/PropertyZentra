# tests/

> L2 | Parent: ../.claude/CLAUDE.md

Local verification lives here. No browser, Playwright, screenshots, or production secrets.

- `flows/`: real user-flow tests. These start with rendered UI interactions and follow the complete local app, auth, API, service, and database path.
- `integration/`: critical non-UI flows such as authenticated jobs and encrypted storage. These use real services and are opt-in when credentials are required.
- `support/`: one-server local runner and real auth/fetch helpers. Test files never start their own server.
- `setup/`: DOM environment setup for client components.
- `calendar/`, `genui/`, `map/`, `phase0/`, `refactor/`: feature-focused component, protocol, cache, security, and foundation tests. Keep only tests that protect user-visible behavior or critical application safety.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
