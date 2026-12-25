# src/app/api/admin/data/summaries/
> L2 | Parent: ../CLAUDE.md

Admin chat-summary inspection API under `requireAdminFresh()`. `GET` lists paginated summary metadata (session title, assistant, boundaries, token estimate, status, created time) without summary text. `POST` reads one summary after a support reason and the session owner's active `AI_PROCESSING_INTERNAL` consent, then writes a `chat_summary_inspect` AUDIT row containing ids and reason only.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
