# src/app/api/account/memory/
> L2 | Parent: src/app/api/account/CLAUDE.md

Member memory API. `route.ts` lists all non-deleted facts across server-derived scopes and creates explicit facts or drafts after checking `AI_MEMORY` consent and screening the value with `inspectUntrustedInput(..., { strict: true })`. `[id]/route.ts` edits, confirms, undoes, and tombstones one fact; edits, confirmations and stored-draft activation require consent and screened values, while undo and delete stay available after consent is withdrawn. Ownership is resolved by searching only scopes the session user may access. No route accepts a client-supplied owner, scope id, or access level.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
