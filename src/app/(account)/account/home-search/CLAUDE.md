# account/home-search/
> L2 | Parent: src/app/(account)/account/CLAUDE.md

Member-facing memory screen. `page.tsx` guards the session and renders one client island. `_components/home-search-memory-form.tsx` loads `/api/account/memory`, saves home-search preferences to `AiMemory`, and exposes confirm, discard, undo, renew, and delete actions. No localStorage fallback remains.
