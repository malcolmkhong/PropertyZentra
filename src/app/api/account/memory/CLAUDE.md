# src/app/api/account/memory/
> L2 | Parent: src/app/api/account/CLAUDE.md

Member memory API. `route.ts` lists all non-deleted facts across server-derived scopes and creates explicit facts or drafts. `[id]/route.ts` edits, confirms, undoes, and tombstones one fact; ownership is resolved by searching only scopes the session user may access. No route accepts a client-supplied owner, scope id, or access level.
