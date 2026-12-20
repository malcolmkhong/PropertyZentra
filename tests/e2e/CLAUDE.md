# tests/e2e/
> L2 | Parent: ../CLAUDE.md

Playwright browser checks for real-app visual and interaction contracts. Tests run against a real local Next dev server and the configured database.

- `dock-ui.spec.ts`: signs in as the demo USER account, seeds an isolated chat session with reasoning, data-table, listing-cards and area-compare blocks, then verifies thought-process layout, history/context overflow, Expand-button clearance, model-picker scrolling, PropertyCard badge clearance, resize anchoring, viewport-shrink geometry restoration, sticky table headers and mobile drawer containment.
- `load-env.ts`: loads `.env.local` and `.env` into absent environment keys for Playwright config and workers without printing values.

Prerequisites: configured `DATABASE_URL`, demo accounts present (`bun run db:demo-accounts`), and Chromium installed (`bunx playwright install chromium`). Run with `bun run test:e2e`. The Playwright `webServer` starts and stops its own server on `E2E_PORT` (default 3187).

[PROTOCOL]: Update this header on change, then check CLAUDE.md
