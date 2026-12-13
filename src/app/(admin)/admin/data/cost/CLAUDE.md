# admin/data/cost/

> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the cost view and page metadata.
- `_components/cost-dashboard.tsx`: client island. Reads `GET /api/admin/data/analytics?range=...` and renders provider-priced cost, token totals, unpriced calls and recent usage rows. No chart and no client-side secret access.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
