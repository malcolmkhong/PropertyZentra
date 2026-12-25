# src/app/api/ai/chat/sessions/[id]/knowledge/
> L2 | Parent: ../../../../CLAUDE.md

Read-only knowledge context endpoint for the chat dock context panel. `GET /api/ai/chat/sessions/[id]/knowledge` requires an active user and an owned ChatSession, resolves the assistant actor role on the server, returns approved unexpired documents visible to that role (`available`, `documents`) and the latest assistant reply's stored `meta.knowledge` citation metadata (`lastReply`). Never returns chunk text, mutates state or accepts a client-selected scope.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
