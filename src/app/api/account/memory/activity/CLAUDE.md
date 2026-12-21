# src/app/api/account/memory/activity/
> L2 | Parent: ../CLAUDE.md

Read-only memory activity endpoint for the chat dock. `GET ?sessionId=` requires an active session, verifies the ChatSession belongs to the caller, returns `{ drafts: [], count: 0 }` when `AI_MEMORY` consent is withdrawn or the assistant has no chat memory scope, and otherwise returns pending `draft` row ids and keys created by that session's server-derived write scope (never fact values, never another scope or session).

[PROTOCOL]: Update this header on change, then check CLAUDE.md
