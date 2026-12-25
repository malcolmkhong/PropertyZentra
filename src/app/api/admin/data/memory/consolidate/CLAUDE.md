# src/app/api/admin/data/memory/consolidate/
> L2 | Parent: ../CLAUDE.md

Reason-gated admin manual consolidation endpoint. `route.ts` requires `requireAdminFresh()`, a support reason and a user-owned `AiMemory` id, verifies the owner's `AI_PROCESSING_INTERNAL` and `AI_MEMORY` consent, runs `processLatestChatSessionMemory()` with `forceProvider` for the matching assistant chat, and audits `memory_consolidate` with admin actor and scope. It returns outcomes only; raw values are not included in the audit metadata.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
