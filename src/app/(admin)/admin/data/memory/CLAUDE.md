# admin/data/memory/
> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the memory governance screen and metadata.
- `_components/memory-manager.tsx`: client island. Renders `AgencySharingRules`, server-side search/scope/status filters, pagination, masked CSV export, reason-gated detail, edit/delete and `Consolidate now` actions; loads `/api/admin/data/memory/metrics?days=30` and renders aggregate metrics (facts/stale ratio, proposal acceptance, conflict rate, retrieval hit rate/tokens, shadow activation comparison, golden eval pass rate) without fact values; detail panel renders the masked revision timeline (`#revision · action`, status, time, actor and reason) from the detail API.
- `_components/agency-sharing-rules.tsx`: client panel for `/api/admin/data/memory/sharing-rules`. Lists agencies, toggles admin-enabled agency sharing, grants/revokes per-agent `canShareMemory`, assigns approved agents to an agency, and sends an audit reason; never reads memory fact values.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
