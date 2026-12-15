# src/app/api/media/

> L2 | Parent: ../../../../.claude/CLAUDE.md

- `[fileName]/route.ts`: public `GET /api/media/[fileName]` for media stored in Cloudflare R2 under `media/`; validates WebP file names, returns immutable cache headers, and maps missing objects to 404 and unconfigured storage to 503. Admin hero upload, agent listing photo upload, and AI `media_upload` return these URLs.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
