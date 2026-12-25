# Knowledge base and citations

Approved role-isolated guidance for the three assistants: import drafts, review, publish, archive, stale review and rollback. Code lives in `src/features/knowledge-base/`; admin API in `src/app/api/admin/data/knowledge/`; admin screen `/admin/data/knowledge`; chat context in `src/app/api/ai/chat/sessions/[id]/knowledge/` and `src/components/chat/context-knowledge-tab.tsx`.

## Storage and lifecycle

- `KbDocument` holds scope (`MEMBER | INVESTOR | AGENT | ADMIN | ORG`), title, source fields, status (`DRAFT | IN_REVIEW | APPROVED | ARCHIVED | STALE`), version, access level, effective/review/expiry dates.
- `KbChunk` holds versioned chunks (`documentVersion`) with `active | archived` status. Only active chunks matching the document's current version are searchable.
- `KbChange` stores full JSON snapshots (`beforeJson`/`afterJson`) for create, edit, publish, archive, stale and rollback actions.
- Import creates version 1 as `DRAFT`. Editing an approved document creates the next version as a new `DRAFT`, archives old active chunks and inserts new chunks. Publishing validates scope, active chunks and that review/expiry dates are not in the past. Archiving archives active chunks. Stale marks a document `STALE` and excludes it from retrieval; `Mark overdue stale` marks up to 100 approved documents whose review or expiry date passed. Rollback restores an audited snapshot as `APPROVED` and writes a rollback change row.
- `Import built-in drafts` imports the curated `seed-docs.ts` guidance as drafts only, skipping documents whose scope + source path already exist. The original planning documents `BUSINESS-PLAN.md` and `AI_AGENTS.md` are not present in this checkout, so the seed manifest uses current product behavior from repository docs instead.

## Search and citation boundary

- `db-search.ts` runs parameterized Postgres full-text/ILIKE search over `KbDocument`/`KbChunk`. Permission filtering (`public`, `role`, `admin`, `private`, scope/ORG) is in the SQL `WHERE` clause before ranking. Only `APPROVED`, currently effective, unexpired and un-overdue documents with active chunks match.
- `knowledge_search` calls `searchApprovedKnowledge()` and returns `{ results, unavailable }`. Each result includes `sourceNumber`, `title`, `version`, `scope`, `date`, `sourcePath`, `sourceUrl` and chunk preview text. No match returns an honest "no verified source" message; database/query failure returns the non-blocking unavailable state.
- `source-list` presents up to five citation chips with title, version and date. Reply meta stores `meta.knowledge = { sources, unavailable, queries }` without chunk text; `ContextKnowledgeTab` reads the latest reply citations and role-visible approved documents from the ownership-guarded session endpoint.

## Admin API

`/api/admin/data/knowledge` requires `requireAdminFresh()`:

- `GET` list/filter/paginate or `?id=` detail with active chunks and snapshot versions.
- `POST` `import` (default), `edit`, `import_seed`, or `search` for a role-filtered search test.
- `PATCH` `publish` (default), `archive`, `stale`, `rollback {documentId, version}`, or `mark_overdue`.

All writes are server-validated and audited through `KbChange`; no route accepts a client-selected owner or visibility override.

## Acceptance evidence

- Source title/version/date appears in citations and context knowledge tab.
- Role filtering occurs before ranking: member cannot see admin docs; admin cannot see member docs; both see ORG role docs.
- Stale, archived, expired and overdue documents are excluded.
- No match yields no citation and an honest reply; unavailable database yields the unavailable state.
- Temporary KB rows created by tests are removed by the flow/integration cleanup.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
