# src/features/archive/

> L2 | Parent: `.claude/CLAUDE.md`

- `service.ts` — encrypted Cloudflare R2 archive storage for investor/agent chats. Writes the encrypted object through `src/lib/storage/r2.ts`, stores checksum/byte metadata in `ChatArchive` with re-archive updates, and restores only after checksum verification.
- `index.ts` — single public entry point.
- Admin archive governance lives at `/admin/data/archive` and `/api/admin/data/archive`; restore writes an audit log entry.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
