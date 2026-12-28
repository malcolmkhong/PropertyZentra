# admin/data/archive/

> L2 | Parent: ../../../../../.claude/CLAUDE.md

- `page.tsx`: server page for `/admin/data/archive`. Renders the archive client island and page metadata.
- `_components/archive-manager.tsx`: client island. Reads `GET /api/admin/data/archive`, lists encrypted R2 archive rows with their owner id and status (ACTIVE or EXPIRED), and posts `POST /api/admin/data/archive` to restore one archive after checksum verification; shows the restored envelope including owner type and refreshes the row. Expired rows keep metadata only and have Restore disabled.
- `src/app/api/admin/data/archive/route.ts`: admin-only API. `GET` lists up to 200 `ChatArchive` rows with owner id; `POST` restores one archive through `restoreChatArchive`, includes owner type in the audit meta, and writes an audit log entry.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
