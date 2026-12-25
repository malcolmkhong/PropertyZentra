# AI chat dock — UI wiring and the thinking process

The floating AI assistant (`src/components/chat/`) is built on the prompt-kit kit in
`src/components/ui/` (vendor code: used as designed, not edited). One dock serves the three
assistants (Console / Agent / PropertyZentra — see `docs/AI-ASSISTANTS.md`). This page records which
files do what, which kit pieces the dock uses and why the others are not used, and how a reply's
progress reaches the screen.

## Files

| File | Responsibility |
|---|---|
| `ai-dock-loader.tsx` | Root-layout mount: picks the page's assistant (`assistantForPath`), renders the small launcher, and dynamically imports `ai-dock.tsx` only on first open or `?aiChat=<sessionId>`; keeps chat chunks out of public initial JS. See `docs/PERFORMANCE.md`. |
| `ai-dock.tsx` | Loaded by `ai-dock-loader.tsx`: loads the assistant's capabilities (none = hidden: guest, not eligible, assistant off) and mounts a fresh `assistant-dock` per assistant + user with `hideLauncher` when the loader owns the launcher. |
| `assistant-dock.tsx` | One assistant's window: floating, draggable, resizable on desktop; a 92 dvh bottom sheet (vaul) below 640 px. The launcher button sits above fixed bottom bars (`--dock-bottom-offset`, below); hidden when `hideLauncher` is set. Owns the header memory-badge click (opens History → Context → Memory), the controlled context tab state, the latest reply context metadata for the Usage tab, the memory suggestion Undo callback and capability refresh after memory changes. |
| `dock-header.tsx`, `dock-menu.tsx`, `dock-popover.tsx` | Header: name + model selector, memory status badge (`Memory on · N` / `Memory off`, server-derived consent + active count, click opens History → Context → Memory), context meter, New chat, History, More (language, help, clear this assistant's history), Close. Header panels are a Popover on desktop and a nested Drawer on a phone. |
| `model-picker.tsx` | Auto (when > 1 model) + the allowed models with label, price per 1K tokens and ≈ per question; for a user who pays nothing here (exempt role, credits off) only ≈ tokens per question and "Free for you". |
| `usage-meter.tsx`, `chat-usage.ts` | Context meter: chat credits (paying users) or tokens (free use — admins and agents), details popover with "Free today: X of N messages left" for members with a daily free allowance, 402 balance warning with Top up. |
| `message-usage.tsx` | Per-reply usage line ("Auto → MiniMax-M2 · 3K · 4 sen", "… · free" for a daily free message) with an in/out tokens tooltip, stored context token split (history, memory, knowledge, tools, cached) and retrieval failure notes; it wraps instead of being cut off. |
| `history-panel.tsx` | This assistant's past chats (title, relative time, credits) and the controlled `ContextPanel` entry at the top. |
| `chat-scroll.tsx` | Conversation body: greeting and starters, messages, live reply ("Thinking…" / running steps, live block skeletons), "still working" after a reload; quiet lines for card results, run results whose progress card is in the chat, and the local memory suggestion notice with Review memory and Undo (dismisses pending session drafts); a context chip on messages sent by a block's prompt action. |
| `assistant-message.tsx` | One stored reply: steps → confirmation cards → "Stopped" label (`meta.stopped`) → answer text (newest one revealed progressively) → GenUI blocks (anchored `[[b1]]` blocks inside the text, the rest after it; old replies through the legacy adapter) → links → knowledge-unavailable badge when `meta.knowledge.unavailable` → memory chip (when `meta.memory.used` has entries), copy (without anchors), 👍 / 👎 (saved), usage line with `meta.contextMeta`. Link chips show the page name (`linkLabel`, else `pageLabelFor` from `src/lib/ai/page-links.ts`), never a raw path. |
| `memory-chip.tsx` | Memory transparency chip: role/source labels (`Memory used`, `Private memory`, `Agency shared`, `Private + agency`, `Admin memory`), champagne-gold text shimmer on appearance and popover open, owned `/api/account/memory` fact resolution at open, removed-fact row, layer/source badges and Review memory link. Chat metadata carries ids/layer/source only. |
| `memory-notice.ts` | Local-only helper: adds/updates/removes the quiet `memory_suggestion` SYSTEM notice (`{count} memory suggestions ready — Review memory · Undo`) for one session and carries `memorySessionId`; never stored. |
| `context-panel.tsx` | Context panel under the dock header with Memory, Knowledge, Usage and Summary tabs: Summary shows the rolling digest, context you gave, "Included as context in new replies" note and Manage memory link to `/account/home-search`; other tabs delegate to their tab bodies. |
| `context-memory-tab.tsx` | Memory tab of the context panel: loads `GET /api/account/memory/session?sessionId=` for active facts visible to the open assistant, shows value, key, scope, source, confidence, use count and last used time, inline edits (`PATCH /api/account/memory/[id]`) and single-fact Forget (`DELETE /api/account/memory/[id]`), plus `Forget what you told me in this chat` (`DELETE /api/account/memory/session?sessionId=`) when the session has facts. |
| `context-knowledge-tab.tsx` | Knowledge tab: loads `GET /api/ai/chat/sessions/[id]/knowledge`, shows the last answer's citations (title, version, date, scope, link), approved documents visible to the assistant role and the non-blocking "Knowledge temporarily unavailable" state; never chunk text. |
| `context-usage-tab.tsx` | Usage tab: renders the stored `meta.contextMeta` token split (system prompt, history & summary, memory, knowledge, tools, cached, provider prompt tokens) and retrieval failure flags (memory, knowledge, summary), plus whether the rolling summary was used. |
| `chat-blocks.ts` | The dock's block map (by id, highest `rev` wins; fed by the stream, the stored reply, `blocksSince` reads and block actions), anchors (`replyParts`, `withoutAnchors`), `runBlockOf`. Blocks themselves: `src/components/genui/` — `docs/AI-GENUI.md`. |
| `markdown-tables.ts` | Enum codes the model copied into a markdown table show their labels (`enumCodeLabel`, `src/lib/core/format.ts`). |
| `ai-process.tsx`, `use-revealed-text.ts` | "Thought process" panel: one step per tool call (status icon, title, the AI's reason, details) + "Wrote the answer" when the provider returned reasoning; "Prepared a change for your review" for a card. In a live reply the reasoning streams in, revealed like typing (below). |
| `action-card/` | Confirmation cards: `index.tsx` (group "N changes to review · Submit all"; each card has `data-approval-id` so a block's "Show card" can scroll to it), `action-status.tsx` (body + buttons per state), `action-changes.tsx` (field · before → after, enum codes as labels), `action-types.ts` (state → view, badge = `AI_ACTION_STATUS_BADGE`), `use-action-status.ts` (live status polling). |
| `result-text.tsx` | A card's result text (`readableResult`) with same-site paths as buttons: `/api/…` → "Download CSV" (download link), a page → "Open: <page>". Used in the card's Done / failed text and the quiet result line — links only when the result post has no block of its own (e.g. `file-download`). |
| `scroll-hint.tsx` | Wide reply / data tables scroll sideways inside the bubble; the side with more content is shaded so the table does not look cut off. |
| `dock-composer.tsx` | Message box: attach a small text file (counted with the message toward 8,000 chars), length counter > 6,000 chars, Send / Stop (the second click of a double-click on Send never presses Stop). |
| `use-dock-turn.ts`, `send-chat-turn.ts` | Sending a message: `POST /api/ai/chat` with `Accept: application/x-ndjson`, live steps and cards; attachments travel as the structured `attachments: [{ name, text }]` field (never concatenated into the prompt text) and the server validates/screens them; one request per Send even on a fast double-click (synchronous guard). Stop aborts the stream (the server stops before its next AI call or step) and also calls `POST /api/ai/chat/stop {sessionId}`; the dock shows "Stopping…" and then the stored "Stopped" reply from the session read. After a reply, polls memory activity at 1.6 s / 3.8 s / 7 s for drafts from `after()` consolidation and adds the quiet memory suggestion notice. |
| `use-chat-session.ts` | Open session of this assistant, loading, New chat, usage totals, card statuses, watching for results that arrive later (while a block is loading / running: `?blocksSince` every 4 s for 5 min, then 10 s / 60 s); restores the quiet memory suggestion notice from activity on full session load. |
| `assistant-api.ts` | Typed client: capabilities (including `memory: {enabled, activeCount}`), sessions, card actions, reply feedback and memory activity (`GET/DELETE /api/account/memory/activity`). |
| `dock-context.ts`, `dock-styles.ts`, `dock-format.ts` | Shared dock state, class names, relative time / clock formats (credits / tokens / USD formatters are in `src/lib/core/format.ts`). |
| `use-dock-geometry.ts`, `dock-store.ts`, `chat-types.ts` | Desktop drag / resize (kept on screen); persisted open state / language / geometry, and `openChat(sessionId)` — opens the dock on a chat without a page load (Approval Center "Open chat"; a page loaded with `?aiChat=<sessionId>` does the same and tidies the URL); resize handles sit outside the clipped window so the whole rounded corner resizes; saved geometry is the preference while viewport clamping stays local, and resizing from a north/west edge keeps the opposite edge fixed; shapes of the API (assistant contract types come from `src/lib/ai/assistants/types.ts`). |

**Fixed bottom bars:** a page component with a fixed bottom bar registers it with
`useDockBottomOffset()` (`src/hooks/use-dock-bottom-offset.ts`): while mounted, the bar's live
height is written to `--dock-bottom-offset` on `<html>` and the launcher moves up by that much
(used by the properties compare bar and the banking compare panel).

## API used by the dock

- `GET /api/ai/chat/capabilities?assistant=` — assistant block (`key, name, greeting, starters,
  models[] {ref, label, note?, tier, priceSenPer1k, estimateSen, estimateTokens}, selectedModel, enabled`), enabled
  tools, credits, this assistant's sessions (with `creditsSen`).
- `POST /api/ai/chat` — body `{ assistant ("admin" | "agent" | "member"), path?, sessionId?, message,
  language?, model? ("provider:model" | "auto"), context? ({blockId, action, payload?} — a block's
  prompt action; 400 / 403 / 404 `INVALID_CONTEXT`) }`. Without `assistant` the server uses `path`,
  else the account's home assistant. Early refusals (plain JSON): 400 (message, `ASSISTANT_UNKNOWN`,
  `MODEL_NOT_ALLOWED`), 402 `INSUFFICIENT_CREDITS` (+ `balanceSen`, `priceSenPer1k`), 403
  `ASSISTANT_NOT_ALLOWED` / `ASSISTANT_OFF`, 404 session of another user or assistant, 503 no model.
- Reply body (and the stream's `message` event): `{ sessionId, message {id, role, content, meta,
  createdAt}, usage (ChatUsage, `free` for a daily free message), session (chat totals), credits {enabled, exempt, charged,
  balanceAfter, chargedSen, free, dailyFreeMessages, freeMessagesLeft}, model {requested, used, auto, tier, reasons, fallback?}, actions[], blocks[] }`
  (`blocks` = the reply's GenUI blocks; `message.meta.ui = {v: 1, blocks: [ids]}` when it has any).
- `GET/DELETE /api/ai/chat/sessions?assistant=`; `GET/DELETE /api/ai/chat/sessions/[id]?assistant=`
  (messages, `usage` totals, `actions` = current card states, `blocks` + `blocksAt`;
  `?blocksSince=<iso>` = only blocks changed since); block actions `GET /api/ai/chat/blocks/[id]`,
  `POST /api/ai/chat/blocks/[id]/events` (`docs/AI-GENUI.md`); `PUT /api/ai/chat/messages/[id]/feedback`
  `{ value: "up" | "down" | null }` (saved in `meta.feedback`); card actions `GET/POST
  /api/ai/chat/actions[/id]` (`docs/AI-ASSISTANTS.md`); `POST /api/ai/chat/stop {sessionId}` →
  `{ stopping }` (Stop); `GET /api/account/memory/activity?sessionId=<owned id>` →
  `{ drafts: [{id, key}], count }` for pending drafts from that session's write scope only; returns
  empty when `AI_MEMORY` consent is withdrawn and never returns fact values.

## How a reply is shown while it is being worked on

1. The model answers each step with a tool call `{"thought": "…", "tool": "…", "args": {…},
   "view"?: {…}}` (`thought` = one sentence in the reply language; optional, the old
   `{"tool","args"}` form still parses — `src/lib/ai/chat-protocol.ts`), a batch of up to 3 reads
   `{"thought", "calls": [{"tool","args","view"?}, …]}` run in parallel, or the final text
   (`src/lib/ai/chat-engine.ts`). `view` picks the GenUI component (`docs/AI-GENUI.md`).
2. Provider reasoning is captured by the wire adapters (`src/lib/ai/adapters/`):
   `reasoning_content` / `reasoning` (OpenAI-compatible), `<think>…</think>` blocks (removed from
   the answer text) and Anthropic `thinking` blocks. The engine keeps up to 1,500 characters per
   step, masks known secrets, and never sends reasoning back into the model's history.
   **Live reasoning:** when the turn has a live view (`onProgress`), the engine passes
   `onReasoningDelta` to `runAiCompletion`; the OpenAI-compatible adapter then requests the reply
   with `stream: true, stream_options: {include_usage: true}` (`adapters/openai-stream.ts`: SSE
   parser for `reasoning_content` / `reasoning` deltas and `<think>` text split across chunks) and
   builds the same result as before (answer without think blocks, reasoning, usage — estimated when
   no usage chunk arrives). A provider that rejects streaming (HTTP 400 naming `stream`) gets the
   normal call; one that ignores it and answers JSON is read as usual. Anthropic is not streamed
   (its reasoning arrives with the finished step). Retries, Stop (aborts the reading too), the usage
   ledger, the guards and charging are unchanged; calls without a live view (plain JSON route,
   copilots) are not streamed.
3. With `Accept: application/x-ndjson`, `POST /api/ai/chat` streams one JSON object per line:
   `started {sessionId, assistant, model}` → `thinking` → `reasoning_delta {step, text}` … →
   `step_started {step}` → `block_start {block}` (skeleton) → `step_finished {step}` → `block_end
   {block}` / `block_patch {id, rev, set}` → `action_proposed {action}` (a confirmation card, shown at
   once) → … → `message {…}` or `error {status, error, code?, detail? (admins)}`. A parallel batch
   sends all its `step_started` first, then the `step_finished` per call in call order (block event
   rules: `docs/AI-GENUI.md`).
   `reasoning_delta.step` is the 0-based index of the step being decided (= steps finished so far:
   the next tool step, or the answer); `text` is the next piece of reasoning — leading blank space
   dropped, known secrets masked (a trailing run of key-like characters is held back until complete),
   at most 1,500 characters per step as stored (`src/lib/ai/chat-live-reasoning.ts`). Each AI call
   starts with `thinking`: a retry or re-prompt of the same step starts its reasoning afresh. Without
   that header the route answers with one JSON body. Progress events carry secret-masked records;
   the final message reveals a new secret once.
4. The dock shows the steps as they happen in an open "Thought process" panel with the kit's
   `ThinkingBar` (shimmering "Thinking…" or "Search listings…"), live cards and block skeletons
   that fill in as each step finishes, then the stored reply. Open parallel steps all show as
   working (`openSteps`; each `step_finished` closes the oldest open one).
   Reasoning that is streaming in appears in an open "Thinking…" step, which turns into the tool step
   in place (`step_started`); a step stays open while decided / running with reasoning to show and
   closes when it finishes (the user's own toggle wins). The text is revealed like typing
   (`use-revealed-text.ts` over the kit's `useTextStream`: one character per 20 ms tick, more while a
   burst waits, so it never trails by more than ~0.5 s), its box scrolled to the newest line. Stored
   replies (and replies loaded from history) show their reasoning at once.
5. Stored per reply (`ChatMessage.meta`): `tools[]` with `thought`, `reasoning`, `summary`, input
   (secrets masked), output, table, link, status flags and `action` (card proposal); `reasoning`
   for the final answer; `usage` (model, tokens, credits, price, cost, `auto` reasons); `memory`
   (`{ used: [{id, layer: "core" | "relevant", source: "private" | "agency" | "admin"}], totalTokens?,
   summaryUsed? }`; ids/layer/source only, never fact values); `language`;
   `engineChecks` (honesty / dangling-ending guards that fired, `ui_fallback`, `ui_merge`); `ui`
   (`{v: 1, blocks: [ids]}`, the reply's `ChatBlock` rows); `partial` (answer from finished
   steps after a failure); `failed` (a stored friendly failure reply); `feedback`; result messages
   of a card decision carry `actionResult {approvalId, state}` and render as one quiet line (plus
   their `meta.ui` block — the carried-out result, e.g. a `file-download` chip, or a run's progress
   card); a run's result post carries `blockRef` /
   `blockId` and renders as "Result is in the progress card above" when that card is in the chat.
   A user message sent by a block's prompt action carries `context {blockId, alias, component,
   action, note}`.
6. If the connection drops or the page is reloaded mid-answer, the server stops the turn (as for
   Stop) and stores the reply with the steps done so far; the dock finds the session's last message
   is the user's (under 5 minutes old), shows "Still working on your last message…" ("Stopping…"
   after Stop) and checks every 4 s until the reply is there.

## Kit components

| Component | Used in | Status | Notes |
|---|---|---|---|
| chat-container | chat-scroll | used, correct | `ChatContainerRoot/Content/ScrollAnchor` (use-stick-to-bottom). Vendor file has 2 known TS errors (`resize`/`initial` props untyped). |
| message | chat-scroll, assistant-message | used, correct | `Message`, `MessageAvatar`, `MessageContent markdown`, `MessageActions/MessageAction` (copy, 👍 / 👎 with tooltips). |
| markdown | via `MessageContent markdown` | used, correct | Block-memoised, so the progressively revealed newest reply re-renders only the last block. |
| code-block | via markdown | used, correct | Fenced code in replies. |
| prompt-input | dock-composer | used, correct | Enter sends, Shift+Enter new line; Send is a real `Button` (Stop while sending). |
| prompt-suggestion | chat-scroll, genui `follow-ups` | used, correct | Starter questions per assistant; suggested follow-up chips. |
| reasoning | ai-process | used, correct | Root of the collapsible "Thought process" panel; `isStreaming` opens it during a live reply and closes it after. Its `prose` classes have no effect (no typography plugin). While reasoning streams in, `ReasoningContent` gets `transition-none` so its height follows the text at once (the eased max-height cut off the line being typed). |
| chain-of-thought | ai-process | used, correct | `ChainOfThought > ChainOfThoughtStep > Trigger + Content > Item` — gives the step line and "last step" logic. |
| steps | — | not used | ChainOfThought already provides the step layout (nesting Steps inside it broke toggling and width). |
| tool | ai-process (admins) | used, correct | "Technical details (raw, unmodified)" inside each step, header shows the tool's real name. Members and agents see the readable details only. |
| thinking-bar | chat-scroll | used, correct | Live label: "Thinking…" or the running step's title; "Still working…" after a reload. |
| text-shimmer | via thinking-bar | used | The `@keyframes shimmer` the kit expects is in `globals.css`. `src/components/prompt-kit/text-shimmer.tsx` is the re-export the vendor thinking-bar imports. |
| response-stream | assistant-message, use-revealed-text (`useTextStream`) | used | The newest reply is revealed with the kit's `useTextStream` hook and rendered through `MessageContent markdown` at every step; the live reasoning feeds the same hook an async iterable paced from a growing buffer (a string input would restart the reveal on every change). The `ResponseStream` component itself is not used (plain text only). Vendor file has 1 known TS error. |
| loader | ai-process, action-card | used, correct | `CircularLoader` for a running step and an applying card. |
| scroll-button | chat-scroll | used, correct | Jump to the latest message; the list keeps bottom padding so the button never covers the link chips. |
| system-message | assistant-dock, chat-scroll, assistant-message | used, correct | Errors, low credits, the "awaiting approval" notice of pre-assistant (legacy) approval steps. |
| feedback-bar | — | not used | Replaced by saved 👍 / 👎 `MessageAction` buttons. |
| file-upload | dock-composer | used, correct | Attach a small text file as context (sent as a structured attachment field and fenced as untrusted data). |
| jsx-preview | — | not used (being removed) | Its only user (the old featured listing card) became the `listing-cards` block; old replies keep the same look through a plain `div.jsx-parser` box. |
| command, popover, drawer, dropdown-menu, alert-dialog, dialog, tooltip, badge, separator | header, model picker, meter, usage line, menu, cards | used | Standard shadcn pieces; Popover ↔ nested Drawer by screen size (`dock-popover.tsx`). |
| source | — | not used | Meant for external web citations. Tool results link to the platform's own pages, shown as "Open: …" chips. |
| image | — | not used | Renders generated images from base64 / bytes. Tool photos are ordinary listing URLs, shown with `<img>`. |
| scroll-area | — | not used | The conversation scrolls through chat-container; the history panel is a plain overflow list. |

## Decisions

- **Permission ids** (A1, I1, …) are shown to admins only, next to the step title, with the hint
  "Permission rule — see Settings → AI permissions". Agents and members do not see them.
- **Changes are confirmation cards**, placed in the reply after the steps: review (Cancel / Confirm
  or Submit for approval), awaiting (Withdraw), needs your OK (admins: Deny with note / Approve;
  sensitive actions ask once more), done, denied, couldn't apply, cancelled / expired. The card shows
  the stored approval status: polled every 10 s for 5 minutes, then every 60 s while the dock is open,
  and on window focus. The "Awaiting approval" notice remains only for pre-assistant records.
- **New chat** stays empty; the latest conversation is reopened only the first time the dock opens.
- **Feedback** 👍 / 👎 is saved per reply (press again to clear; reverted with a toast on failure).
- **Card texts are for people**: result lines, failure reasons and the Approval Center summary go
  through `readableResultText` (`src/lib/core/format.ts`) — no record ids or slugs, field names as words,
  enum codes as labels — so rows stored before the server wrote labels read the same. A card decision
  sends one request per click (synchronous per-card guard); the owner's own confirmation reads
  "Confirmed by you", an admin's decision "Approved by …".
- **Touch targets**: header buttons, the usage chip, the model selector, reply actions and card buttons are 44 px on
  a phone.
- **Layout guards**: desktop dock opens at 520×720 px, resizes within 360×460 minimum and 760×860 maximum
  (always clamped to the viewport); mobile opens as a 92dvh bottom sheet. The thought-process grid places
  its body in the flexible second column; the
  history/context panel scrolls inside a capped region so the composer stays visible; Expand
  controls reserve top-right space in block headers; the model list and GenUI tables scroll inside
  bounded frames; PropertyCard badge and action rows never overlap. `tests/e2e/dock-ui.spec.ts`
  protects these contracts in Chromium.
