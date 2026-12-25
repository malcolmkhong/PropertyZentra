# src/app/api/admin/data/knowledge/
> L2 | Parent: ../CLAUDE.md

Admin knowledge-base API under `requireAdminFresh()`. `GET` lists paginated/filtered documents or returns one document detail with active chunks and snapshot versions. `POST` imports drafts, edits documents (creating a new draft version when editing an approved document), runs role-filtered search tests, or imports built-in seed drafts. `PATCH` publishes, archives, marks stale, rolls back to an audited version snapshot or marks overdue approved documents stale. All writes go through `src/features/knowledge-base/admin-workflow.ts` and record `KbChange` snapshots; no route accepts a client-selected data override.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
