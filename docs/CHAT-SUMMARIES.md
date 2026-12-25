# Chat summaries and the context panel

## What this adds

- Server feature: `src/features/chat-summary/service.ts`. A deterministic rolling digest of the last 20 messages of one chat, plus the context the user spelled out ("remember that …", "my budget is …", "call me …"). No provider call and no new AI key: the digest is extracted from the messages already stored.
- Storage: the existing `AiChatSummary` Prisma model. One row per message boundary (`@@unique([chatSessionId, toMessageId])`). Repeated POSTs reuse that row; older rows are pruned to the newest five. No schema change.
- API: `GET /api/ai/chat/sessions/[id]/summary` reads the saved digest (never writes). `POST` to the same URL rebuilds it. Both require an active user and a session owned by that user (404 otherwise). A request that names an assistant (`?assistant=`) must also match the chat's assistant.
- UI: `src/components/chat/context-panel.tsx`, mounted at the top of the existing `HistoryPanel` dropdown of the assistant dock. "Context & summary" opens a compact two-tab panel: Summary shows the rolling digest and the key context the user gave, with Refresh rebuilding from recent messages; Memory shows active facts visible to the open assistant with edit/forget and a chat-level forget action (`context-memory-tab.tsx`). The dock header memory badge opens this panel on the Memory tab. With no open chat the panel shows an open-chat hint instead of fetching.

## Design boundaries

- Chat text is untrusted data. Each message is collapsed to one line and bounded before it enters a digest or a fact; a digest has a 900-character cap.
- The digest rolls: the previous digest is merged in, so the window never drops the gist of the earlier conversation. The lines read in conversation order, oldest first.
- Facts are only extracted from the user's own messages, and only from the messages the saved digest covers. The chat turn already proposes the same "remember that …" lines as draft memories; the summary panel shows them as context without activating them.
- A failed rebuild keeps the last readable digest. A failed initial read leaves the panel quiet.
- The panel carries its own three-language labels (`en` / `zh` / `ms`) so the shared chat strings file, which this feature may not change, stays untouched.

## GEB contracts

- `src/features/chat-summary/CLAUDE.md`: L2 map of the server feature.
- `src/app/api/ai/chat/sessions/[id]/summary/CLAUDE.md`: L2 map of the route.
- Every new source file and every changed file carries the L3 INPUT/OUTPUT/POS header.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
