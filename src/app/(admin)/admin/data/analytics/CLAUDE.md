# admin/data/analytics/
> L2 | Parent: src/app/(admin)/admin/CLAUDE.md

Owner analytics screen. `page.tsx` renders one client island. `_components/owner-analytics-dashboard.tsx` loads `/api/admin/data/analytics`, lets the owner switch the reporting range, and renders four KPI cards, the AI usage tables (provider split, recent calls), the accounts and listings breakdowns, and the memory and knowledge base cards. Metrics the platform cannot answer arrive as `null` and render as "Unavailable" with the reason in the warnings panel; they never render as zero. No charting dependency is used.
[PROTOCOL]: Update this header on change, then check CLAUDE.md
