# src/features/knowledge-base/
> L2 | Parent: src/CLAUDE.md

Role-isolated knowledge-base services. `types.ts` defines scope/status/access/chunk/source contracts. `search.ts` keeps pure lexical role-filtered ranking for contract tests and offline fallbacks. `db-search.ts` is the runtime retrieval layer: parameterized Postgres full-text/ILIKE queries with permission filtering in SQL before ranking, approved/effective/unexpired/un-overdue checks, source date/scope, and fail-soft `{ results, unavailable }`; it also lists caller-visible approved documents for the context panel. `admin-workflow.ts` owns import, edit (new draft version for approved docs), publish, archive, stale, overdue marking, snapshot rollback and seed-draft import; every write records a full `KbChange` snapshot. `admin-read.ts` owns bounded admin list/detail and role-filtered search test. `seed-docs.ts` is the built-in draft manifest. The admin API/screen and chat context endpoint consume only these exports.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
