# src/app/api/account/memory/session/
> L2 | Parent: ../CLAUDE.md

Session-scoped memory boundary for the chat context panel. `GET ?sessionId=` requires an owned ChatSession and active `AI_MEMORY` consent, resolves the chat's server-side read scopes, returns active, non-expired facts with `canWrite` permission flags plus `forgetChatCount` for the write scope; returned facts include values only for scopes the caller already may access. `DELETE` tombstones every non-deleted fact whose `sourceChatId` matches the owned session inside its write scope, remains available after consent withdrawal and never accepts a client-supplied scope. Ownership is always verified server-side.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
