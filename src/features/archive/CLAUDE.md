# src/features/archive/

> L2 | Parent: `.claude/CLAUDE.md`

- `service.ts` — encrypted Cloudflare R2 archive storage for investor/agent chats. Writes the encrypted object through `src/lib/storage/r2.ts`, stores checksum/byte metadata in `ChatArchive` with re-archive updates, verifies archive envelope/checksum before restore, and restores only after checksum verification.
- `retention.ts` — approved `CHAT_ARCHIVE_RETENTION` handler. Finds member/agent sessions older than 90 days, archives and verifies each role archive, then deletes source summary/messages/session in one transaction; failures keep source rows and log an error.
- `index.ts` — single public entry point.
- Admin archive governance lives at `/admin/data/archive` and `/api/admin/data/archive`; restore writes an audit log entry.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
