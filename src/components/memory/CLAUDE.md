# src/components/memory/
> L2 | Parent: `.claude/CLAUDE.md`

Shared client memory UI for member and agent portals. `memory-scope.tsx` owns memory row/scope contracts, display-value parsing, role-scoped scope tabs and namespace labels. `home-search-memory-form.tsx` loads `/api/account/memory` and `/api/account/memory/sources`, shows only server-returned scopes, keeps home-search preference fields for `MEMBER_HOME_SEARCH`, adds generic key/value/category memory for other scopes, shows agent-memory and agency-shared badges, runs the agency proposal flow (`Propose` → pending → `Confirm & share`) with permission/read-only states, exposes confirm, discard, undo, renew and delete actions, offers `Consolidate now` via `/api/account/memory/consolidate`, and shows recent memory Sources with why-this-memory text, Relevant / Not relevant feedback, and inline correction. No localStorage fallback remains.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
