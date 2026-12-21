# admin/data/deletion-requests/

> L2 | Parent: `.claude/CLAUDE.md`

- `page.tsx`: server page. Renders the deletion request queue and page metadata.
- `_components/deletion-requests-manager.tsx`: client island. Lists pending and fulfilled requests, requires a fulfilment reason, asks for a second-click confirmation, and posts fulfilment to the admin API.
- `src/app/api/admin/data/deletion-requests/route.ts`: admin-only API. `GET` lists requests from `SystemLog`; `POST` calls `fulfilAccountDeletion()` to purge member-owned data, anonymise shared records and delete the account last.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
