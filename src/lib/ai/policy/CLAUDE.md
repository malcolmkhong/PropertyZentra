# src/lib/ai/policy/
> L2 | Parent: ../../../../.claude/CLAUDE.md

Central authorization policy kernel for the three assistants. `index.ts` resolves a fresh server-side policy snapshot on every gate call and stored-action revalidation (account status, assistant access, actor role, profile, enabled tools, LPEPH state, permission matrix and quota tier), authorizes normal tool calls and re-authorizes stored `AI_ACTION` requests with canonical argument-hash verification. Chat gate, GenUI block events, action confirmation and admin approval execution call this module; executors never receive authority from the model or from a stored payload.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
