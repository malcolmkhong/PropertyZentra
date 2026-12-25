# src/app/api/ai/chat/
> L2 | Parent: src/CLAUDE.md

Chat dock HTTP boundary for the three assistants. `route.ts` validates and streams turns through `prepareChatTurn()`/`completeChatTurn()`, records post-turn memory/summary outcomes under `background:*` status, and returns the shared stage error shape before provider/quota work; `capabilities/route.ts` bootstraps assistant, models, tools, credits, sessions and memory status; `sessions/` serves session history and `sessions/[id]/summary/` owns rolling summaries; `sessions/[id]/knowledge/` returns role-visible approved knowledge metadata and the latest reply's citations; `stop/`, `blocks/[id]/`, `actions/` and `actions/[id]/` handle turn control, GenUI block interactions and confirmation cards. Every route requires an active user, derives ownership/assistant/scopes on the server and never trusts a client-selected scope.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
