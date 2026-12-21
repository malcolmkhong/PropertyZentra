# admin/data/cost/

> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the cost view and page metadata.
- `_components/cost-dashboard.tsx`: client island. Reads `GET /api/admin/data/analytics?range=...` and renders calls, assistant messages, provider-priced USD cost, RM estimate, tokens, cached tokens, unpriced calls, provider/model breakdowns, daily/monthly trends and recent usage rows. No chart and no client-side secret access.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
