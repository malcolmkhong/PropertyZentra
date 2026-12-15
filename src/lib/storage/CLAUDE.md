# src/lib/storage/

> L2 | Parent: ../../../.claude/CLAUDE.md

- `r2.ts`: server-only Cloudflare R2 boundary. Reads `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`; exports `r2Config`, `r2Credentials`, `r2Configured`, `r2Client`, and object operations (`putR2Object`, `getR2Object`, `deleteR2Object`, `listR2Objects`). Archive and media modules share this client and credential check instead of constructing S3 clients separately.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
