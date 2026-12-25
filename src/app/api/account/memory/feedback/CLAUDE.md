# src/app/api/account/memory/feedback/
> L2 | Parent: ../CLAUDE.md

Member memory feedback endpoint. `route.ts` requires an active session, active `AI_MEMORY` consent, a valid verdict (`relevant`, `not_relevant`, `correction`) and a caller-owned fact resolved through membership-resolved server scopes. It writes an `AiMemoryEvent` feedback row with memory id and verdict only, never fact values.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
