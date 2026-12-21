# AI Dock Side Panel — Draft Plan

> **STATUS: DRAFT — NOT FINALIZED.** Do not implement until owner approves.
> Last updated: 2026-12-20

## Goal

Add a collapsible side panel to the AI assistant dock so chat navigation, context, and assistant settings live in one stable place instead of the header buttons and temporary history dropdown.

## Locked requirements

- Desktop: side panel opens **outward** as an attached sidecar; chat window keeps its width.
- Mobile: side panel opens **inward** as an overlay inside the 92dvh bottom sheet.
- Header removes **New chat**, **History**, **More**, and **model picker**.
- Header final: side-panel toggle, assistant name, usage meter, Close.
- Side panel contains: New chat, search, history list, Context & summary, footer gear icon.
- No duplicate close button inside panel when the header toggle remains visible.
- Model picker moves to composer beside Send/Enter later — **TBC, not part of this build**.
- Instructions remain admin-only shared assistant configuration; USER/AGENT do not edit instructions.
- Memory already exists; surface it from assistant settings rather than inventing a second memory system.

## Tentative layout

### Desktop

- Sidecar width: 240px; gap: 8px; height matches dock.
- Prefer left side; if no room, open right; if neither fits, fallback behavior TBD.
- No chat reflow; selecting a chat or New chat keeps panel open.
- Panel surface matches dock card: border, radius, shadow.

### Mobile

- Overlay inside sheet below header; width `min(320px, 86%)`; slides from left.
- Header stays visible so the same toggle closes panel.
- Scrim covers remaining chat area; tap scrim closes.
- Selecting a chat or New chat closes panel and reveals chat.

## Side panel contents

1. New chat primary button
2. Search input (client-side history filter — tentative)
3. History list grouped Today / Yesterday / Earlier; active chat highlighted
4. Collapsible Context & summary using existing `ContextPanel`
5. Empty state
6. Footer gear icon → Assistant settings

## Assistant settings (gear)

Role matrix:

| Setting | USER | AGENT | ADMIN |
|---|:---:|:---:|:---:|
| Language | yes | yes | yes |
| What this assistant can do — tool list | yes | yes | yes |
| Memory | own `MEMBER_HOME_SEARCH` | own `AGENT_WORK` + agency scope (UI TBD) | `ADMIN_PERSONAL` + `/admin/data/memory` governance |
| Clear this assistant's history | own history only | own history only | own history only |
| Configure assistant / instructions | no | no | yes → `/admin/assistants` (new tab) |

Existing assistant instruction design:

- Built-in persona per assistant: immutable.
- `profile.instructions`: admin house rules, max 4,000 chars, shared by all users of that assistant, editable only at `/admin/assistants`.
- No user/agent instruction override exists or is planned in this task.

Existing memory design:

- Core: `src/features/memory/`.
- Consent gate: `AI_MEMORY`.
- Explicit "remember that X" creates a draft; only confirmed active facts reach chat.
- 180-day TTL, 20-fact / 800-token read cap, audit events in `AiMemoryEvent`.
- Current UI `/account/home-search` manages `MEMBER_HOME_SEARCH` only; agent/admin memory surfaces need decision below.

## Open questions — resolve before finalizing

1. Side panel default on desktop: closed or open?
2. Desktop edge collision: move dock, flip outward to right, or fallback inward overlay?
3. Sidecar attachment: flush to dock edge or 8px gap?
4. Memory entry location: inside gear settings only, or also a direct side panel item?
5. AGENT memory UI: extend `/account/home-search`, add `/agent/memory`, or link differently?
6. ADMIN personal memory vs governance: one link, two links, or admin-only config only?
7. History search: client-side filter only or server search API?
8. Settings surface: Dialog on desktop and Drawer on mobile — confirm.
9. Clear history location: settings dialog only, or also history list footer?
10. Persistence: persist `sidePanelOpen` only on desktop; mobile resets closed — confirm.
11. Mobile overlay direction (left slide-in) and exact width cap — confirm.
12. Model picker composer placement — explicitly deferred; revisit separately.

## Implementation phases

### Phase 0 — Finalize spec

- Resolve open questions above.
- Mark this document `FINALIZED` or replace with approved revision.
- Confirm whether uncommitted dock-size update belongs in same release.

### Phase 1 — Dock shell and side panel layout

- Add `sidePanelOpen` state (likely in `dock-store.ts`, desktop-persisted).
- Replace header History/New chat/More actions with side-panel toggle; remove model picker from header.
- Build desktop outward sidecar and mobile inward overlay.
- Keep chat geometry unchanged when sidecar opens.
- Handle Escape, scrim click, focus restoration, and viewport collision.

### Phase 2 — Side panel content

- Move New chat into panel.
- Reuse `HistoryPanel` and `ContextPanel`; restructure history list for grouped sections and active highlight.
- Add client-side search filter.
- Apply desktop keep-open / mobile close-after-select behavior.
- Preserve existing empty, loading, and long-title truncation behavior.

### Phase 3 — Assistant settings and memory

- Refactor `dock-menu.tsx` into assistant settings surface triggered by panel gear.
- Move Language, What this assistant can do, Clear history with existing confirmation.
- Add role-gated Memory entry/link using existing memory routes/scopes.
- Add ADMIN-only `/admin/assistants` link in new tab.
- Remove header More menu.
- Do not add user/agent instruction editing.

### Phase 4 — Docs and verification

- Update `docs/AI-CHAT-UI.md`, relevant L2/L3 headers, and `docs/AI-ASSISTANTS.md` only if memory surfacing changes.
- Update `tests/e2e/dock-ui.spec.ts` for header controls, desktop outward behavior, mobile inward behavior, settings role visibility, and history interactions.
- Run targeted E2E plus typecheck/lint/build before release; follow risk-based testing in `TESTING.md`.

## Likely files

- `src/components/chat/dock-store.ts`
- `src/components/chat/assistant-dock.tsx`
- `src/components/chat/dock-header.tsx`
- `src/components/chat/history-panel.tsx`
- `src/components/chat/context-panel.tsx`
- `src/components/chat/dock-menu.tsx` (refactor to settings)
- new side-panel/settings component files under `src/components/chat/`
- `tests/e2e/dock-ui.spec.ts`
- `docs/AI-CHAT-UI.md`

## Out of scope / TBC

- Moving model picker into composer beside Send/Enter (TBC later).
- User/agent custom instructions.
- Pin, rename, or per-chat delete.
- Artifacts / GenUI side panel.
- Assistant switcher.
- New backend memory model; reuse existing `src/features/memory/`.

## Workspace note

Current working tree has uncommitted dock-size changes: desktop default 520×720, min 360×460, max 760×860, mobile 92dvh, plus E2E/doc references.
