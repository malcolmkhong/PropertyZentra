# account/home-search/
> L2 | Parent: src/app/(account)/account/CLAUDE.md

Member-facing memory screen. `page.tsx` guards the session and renders one client island. `_components/home-search-memory-form.tsx` loads `/api/account/memory` and `/api/account/memory/sources`, saves home-search preferences to `AiMemory`, exposes confirm, discard, undo, renew, and delete actions, offers `Consolidate now` via `/api/account/memory/consolidate`, and shows recent memory Sources with why-this-memory text, Relevant / Not relevant feedback, and inline correction via PATCH plus `/api/account/memory/feedback`. No localStorage fallback remains.
