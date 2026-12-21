# src/features/memory/
> L2 | Parent: src/CLAUDE.md

Centralized memory core. `types.ts` defines scope, status, and service contracts. `permissions.ts` owns namespace constants, server-derived member scopes, and deny-by-default access checks. `read-memory.ts` owns all Prisma reads and writes: active facts use `activeWhere()` so drafts and expired rows never reach chat; member list includes drafts and stale rows for review. Chat-derived "remember that …" lines enter as `draft` via `proposeMemory()` and become active only through `updateMemory({ confirm: true })` from the account API. The account API write boundary enforces `AI_MEMORY` consent and screens values before saving; chat reads require active consent and deliver facts as fenced untrusted data, never as system instructions. Every write emits `AiMemoryEvent` rows; `undoMemory()` reads the last confirm event to restore the earlier status without guessing. `admin.ts` is the separate governance layer for staff access with reasons.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
