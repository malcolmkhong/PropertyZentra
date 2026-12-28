# account/chat-archives/

> L2 | Parent: ../../../../../.claude/CLAUDE.md

- `route.ts`: authenticated account archive boundary. `GET` lists active archives owned by the caller's user id or agency membership (`role`, bounded `q` session-id search); `POST` restores one archive only inside that same owner scope and writes a `chat_archive_restore` audit row. Owner ids are resolved from the session and database, never from request input.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
