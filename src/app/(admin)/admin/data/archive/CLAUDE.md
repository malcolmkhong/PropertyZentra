# admin/data/archive/

> L2 | Parent: ../../../../../.claude/CLAUDE.md

- `page.tsx`: server page for `/admin/data/archive`. Renders the archive client island and page metadata.
- `_components/archive-manager.tsx`: client island. Reads `GET /api/admin/data/archive`, lists encrypted R2 archive rows, and posts `POST /api/admin/data/archive` to restore one archive after checksum verification; shows the restored envelope and refreshes the row.
- `src/app/api/admin/data/archive/route.ts`: admin-only API. `GET` lists up to 200 `ChatArchive` rows; `POST` restores one archive through `restoreChatArchive` and writes an audit log entry.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
