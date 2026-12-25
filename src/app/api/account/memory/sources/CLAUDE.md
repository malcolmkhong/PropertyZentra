# src/app/api/account/memory/sources/
> L2 | Parent: ../CLAUDE.md

Member retrieval sources endpoint. `route.ts` requires an active session and returns `listMemorySources(caller)` resolved through membership-resolved server scopes, including facts from retrieval events the caller can access. No client-supplied scope id is accepted.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
