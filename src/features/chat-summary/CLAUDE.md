# src/features/chat-summary/
> L2 | Parent: src/CLAUDE.md

Server-only rolling summaries of one chat session. `service.ts` reads the last 20 ChatMessage rows and extracts a deterministic digest (the newest message last) plus the context the user spelled out ("remember that …", "my budget is …", "call me …"). No provider call, no new key, no randomness. The previous digest is merged in, so the rolling window never drops the gist of the earlier conversation. `AiChatSummary` stores one row per message boundary (`@@unique([chatSessionId, toMessageId])`); repeated POSTs reuse that row and older rows are pruned to the newest five. `loadChatSummary()` only reads; `ensureChatSummary()` builds, upserts, and prunes. The API route under `src/app/api/ai/chat/sessions/[id]/summary/` owns ownership and assistant guarding. Chat text is untrusted data: it is collapsed to one line and bounded before storage.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
