# src/app/api/admin/data/
> L2 | Parent: `.claude/CLAUDE.md`

Admin-only data governance API surface under `requireAdminFresh()`. Routes never return provider secrets; exports return CSV with `Cache-Control: no-store` and record an admin AUDIT export row.

- `access-audit/route.ts`: merged MEMORY/KB/SYSTEM audit rows with actor/action/date/scope filters and server-side CSV; secret-like text is redacted.
- `analytics/route.ts`: owner analytics payload (calls, messages, tokens, cached tokens, USD/MYR cost, model/provider split, trends, accounts, memory, KB).
- `archive/route.ts`: admin list and checksum-verified restore of encrypted chat archives (owner id = agency id or user id).
- `consent/route.ts`: read-only paginated consent audit with search/type/status filters and CSV export.
- `datasets/route.ts`: dataset snapshots; export is MODEL_TRAINING-consent gated and suppresses cohorts below 20.
- `deletion-requests/route.ts`: PDPA deletion queue and reviewed fulfilment.
- `knowledge/route.ts`: knowledge-base admin list/detail, draft import/edit, seed draft import, search test, publish, archive, stale review and rollback with KbChange snapshots.
- `summaries/route.ts`: paginated chat-summary metadata list and reason/consent-gated detail inspection with `chat_summary_inspect` audit rows.
- `memory/route.ts`: memory governance list/search/pagination/CSV export, reason-gated detail (including masked immutable revision timeline), edit and forget.
- `memory/metrics/route.ts`: admin-only aggregate memory metrics for a day window (facts/stale, extraction/conflict, retrieval/token/feedback, shadow mode, stored eval pass rate); no fact values or writes.
- `memory/consolidate/route.ts`: reason-gated manual consolidation for one user-owned memory row; checks `AI_PROCESSING_INTERNAL` and `AI_MEMORY` consent, runs the same extraction/consolidation service, and audits `memory_consolidate` without returning raw values.
- `memory/sharing-rules/route.ts`: admin agency memory sharing rules; GET lists agencies, memberships and unassigned approved agents, PATCH toggles agency sharing, grants/revokes per-agent share permission or assigns membership, and audits `memory_sharing_rule_update` with an optional reason.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
