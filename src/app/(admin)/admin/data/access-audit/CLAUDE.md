# admin/data/access-audit/

> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the audit view and page metadata.
- `_components/access-audit-dashboard.tsx`: client island. Filters actor id, action text, Malaysia date range and audit source; reads the audit API and downloads server-side CSV.
- `src/app/api/admin/data/access-audit/route.ts`: admin-only read endpoint. Combines `AiMemoryEvent`, `KbChange` and `AUDIT` `SystemLog` rows. Collection lives in `src/features/access-audit/index.ts`; missing tables are reported as generic warnings, not fabricated events; secret-like text is redacted before JSON/CSV output.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
