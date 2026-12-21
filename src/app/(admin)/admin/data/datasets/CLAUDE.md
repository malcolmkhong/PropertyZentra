# admin/data/datasets/

> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the dataset governance screen and metadata.
- `_components/dataset-governance-dashboard.tsx`: client island. Creates drafts, approves snapshots, exports aggregate cohorts and marks snapshots deleted.
- `src/app/api/admin/data/datasets/route.ts`: admin-only API. Export requires `APPROVED` status, an approving admin, a valid expiry, active `MODEL_TRAINING` consent on member accounts, and cohort suppression below 20.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
