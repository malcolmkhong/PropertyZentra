# src/app/api/ai/chat/sessions/[id]/summary/
> L2 | Parent: src/app/api/ai/chat/CLAUDE.md

Summary of one chat session. `route.ts` serves GET (read the saved rolling digest) and POST (rebuild it from the recent messages). Ownership is resolved by the session's user id; when the request names an assistant, the chat must belong to that assistant too. The digest is extracted locally — this route never calls an AI provider and needs no key. The extraction rules live in src/features/chat-summary.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
