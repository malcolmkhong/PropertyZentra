# scripts/

> L2 | Parent: ../.claude/CLAUDE.md

Build and infrastructure entry points. These files run outside Next.js request handling.

- `build-with-migrations.ts`: applies Prisma migrations only on Vercel production build, then builds Next.js standalone output for the container image and self-hosted runtime.
- `neon-readiness.ts`: prints Neon connection readiness as JSON.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
