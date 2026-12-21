# src/app/api/admin/data/analytics/
> L2 | Parent: src/app/api/admin/CLAUDE.md

Owner analytics API. `route.ts` serves `GET /api/admin/data/analytics?range=7d|30d|90d|all` and is guarded by `requireAdminFresh()`, so an absent session returns 401 and a non-admin returns 403. The route only reads: it delegates every count to `getOwnerAnalytics()` in `@/features/owner-analytics` and returns the payload unchanged. An unknown range falls back to `30d`. The response carries no personal data — counts, sums, provider/model names, cached-token aggregation from `AiUsageLog.meta`, USD/MYR cost estimates and daily/monthly trend buckets only.
[PROTOCOL]: Update this header on change, then check CLAUDE.md
