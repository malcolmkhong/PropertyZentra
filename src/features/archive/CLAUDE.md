# src/features/archive/

> L2 | Parent: `.claude/CLAUDE.md`

- `service.ts` — encrypted Cloudflare R2 archive storage for investor/agent chats. Writes the encrypted object, stores checksum/key metadata in `ChatArchive`, and restores only after checksum verification.
- `index.ts` — single public entry point.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
