# src/app/api/account/memory/consolidate/
> L2 | Parent: ../CLAUDE.md

Manual `Consolidate now` endpoint. `route.ts` requires an active session and `AI_MEMORY` consent, selects the supplied owned chat session or the latest owned chat session, resolves its scope server-side through `resolveChatMemoryScope()`, and returns the `processLatestChatSessionMemory()` result with `forceProvider` so an explicit manual request can extract even when the automatic local gate would skip the turn. It creates only drafts and is idempotent per source message.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
