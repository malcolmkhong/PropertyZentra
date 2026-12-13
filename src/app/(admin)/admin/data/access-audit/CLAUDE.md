# admin/data/access-audit/

> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the audit view and page metadata.
- `_components/access-audit-dashboard.tsx`: client island. Filters actor id and action text, reads the audit API, and exports visible rows to CSV.
- `src/app/api/admin/data/access-audit/route.ts`: admin-only read endpoint. Combines `AiMemoryEvent`, `KbChange` and `AUDIT` `SystemLog` rows. Missing tables are reported as warnings, not fabricated events.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
