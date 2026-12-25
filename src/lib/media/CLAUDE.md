# src/lib/media/

> L2 | Parent: ../../../.claude/CLAUDE.md

- `media-rules.ts`: client-safe upload limits and URL prefixes (`MEDIA_URL_PREFIX=/api/media/`, legacy `/uploads/`, static `/images/`) plus WebP conversion pipeline constants.
- `media.ts`: server-only media storage. Validates WebP bytes and file names, records `storage:r2` success/failure/disabled outcomes, stores uploads in Cloudflare R2 under `media/`, lists/deletes them, and returns `/api/media/<fileName>` URLs. `public/uploads` is reserved for static seed assets only.
- `webp-client.ts`: browser-side image conversion matching `media-rules.ts` pipeline.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
