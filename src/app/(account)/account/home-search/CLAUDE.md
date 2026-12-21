# account/home-search/
> L2 | Parent: src/app/(account)/account/CLAUDE.md

Member-facing AI memory screen. `page.tsx` guards the session and renders one client island. `_components/memory-scope.tsx` owns memory row/scope contracts, display-value parsing and the role-scoped scope tabs. `_components/home-search-memory-form.tsx` loads `/api/account/memory` and `/api/account/memory/sources`, shows only server-returned scopes (Home search, Investor portfolio, Agent private, Agency shared, Admin personal), warns that Agency shared changes affect teammates, keeps the home-search preference fields for `MEMBER_HOME_SEARCH`, adds generic key/value/category memory for other scopes, labels namespaces with badges, exposes confirm, discard, undo, renew, and delete actions, offers `Consolidate now` via `/api/account/memory/consolidate`, and shows recent memory Sources with why-this-memory text, Relevant / Not relevant feedback, and inline correction via PATCH plus `/api/account/memory/feedback`. No localStorage fallback remains.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
