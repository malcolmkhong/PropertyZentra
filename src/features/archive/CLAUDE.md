# src/features/archive/

> L2 | Parent: `.claude/CLAUDE.md`

- `service.ts` — encrypted Cloudflare R2 archive storage for INVESTOR and AGENT chats. Resolves owner identity (`AGENCY` id for AGENT chats with a membership, otherwise `USER` id), writes the encrypted object through `src/lib/storage/r2.ts`, stores checksum/byte metadata in `ChatArchive` with re-archive updates, verifies envelope/checksum before restore, restores only after verification, exposes owner-scoped list/restore for personal and agency archives, and expires archives by deleting the R2 object first then marking `ChatArchive.status = "EXPIRED"`; a storage failure keeps the row ACTIVE for retry.
- `retention.ts` — approved `CHAT_ARCHIVE_RETENTION` handler. Reads `retentionChatHistoryDays` (default 90) and `retentionChatArchiveDays` (default 90) from `Setting`; archives and verifies INVESTOR/AGENT sessions in R2 before deleting source rows, deletes old MEMBER sessions locally without cloud archive, then expires old ACTIVE archives in bounded batches and records per-run counts/failures; keeps source rows and archives on any failure.
- `index.ts` — single public entry point.
- Admin archive governance lives at `/admin/data/archive` and `/api/admin/data/archive`; owner-scoped restore/search lives at `/api/account/chat-archives`; restore writes an audit log entry.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
