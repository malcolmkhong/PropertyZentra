# Owner Analytics

Platform-wide counters for the platform owner. One admin screen answers how many people, listings, AI calls, memory facts and knowledge documents the platform holds, and what it costs.

> L2 | Parent: src/CLAUDE.md
> [PROTOCOL]: Update this header on change, then check CLAUDE.md

## Why this exists

The owner needs one place to see platform scale and AI spend. The admin console already has a dashboard for listing queues, the usage ledger in Settings → AI provider (`AiUsageLog`), and separate governance screens for memory and the knowledge base. None of them answer the owner's question across those domains at once. This module owns the cross-domain read.

## Structure

| File | Role |
| --- | --- |
| `types.ts` | The payload contract: one section per domain, plus the range and comparison types. Pure data, no imports. |
| `aggregate.ts` | The read layer. Counts rows per domain and names the table behind every number. |
| `index.ts` | Public entry point for consumers. |

## Where the numbers come from

| Metric group | Source table | Notes |
| --- | --- | --- |
| Accounts | `User` | Totals, role split, status split, accounts created in the range. |
| Listings | `Property` | Totals, status split, listing-type split, listings created in the range. |
| AI calls and cost | `AiUsageLog` | Call count, status split, token sums, cost sum, provider split, twelve most recent calls. |
| Memory | `AiMemory`, `AiMemoryEvent` | Fact counts by status and namespace; event counts by action; writes are the events whose action mutates a fact. |
| Knowledge base | `KbDocument`, `KbChunk`, `KbChange` | Document counts by status and scope, chunk count, change count and change actions. |

## What is deliberately blank

Two metrics have no table behind them, so the API returns `null` for them and lists the reason in `warnings`. The dashboard renders them as "Unavailable" instead of showing a zero.

- **Memory reads.** The memory service writes an `AiMemoryEvent` row for every write and for admin access, but never for a chat-side read. `AiMemory.useCount` exists in the schema and no code increments it, so it cannot stand in for a read counter either. The write count and the admin-access count are real and are reported.
- **Knowledge retrievals.** `searchKnowledge()` ranks chunks in memory and writes no row. No retrieval log table exists in the schema, so retrieval counts cannot be derived.

Two more blanks follow from the data rather than from a missing table:

- **Cost totals are a lower bound.** `AiUsageLog.costUsd` is null whenever the provider price is unknown. The API reports the sum of priced rows and counts the unpriced calls separately, and the dashboard says so.
- **Token counts cover only the calls that recorded them.** Older ledger rows carry no token values. The API reports `rowsWithTokenData` next to the token sums.

## Availability rules

A metric is available when its table exists and the query succeeded. When a table is missing from the deployed database, the owning section reports `available: false` with a note, and its counters come back `null` rather than zero. This follows the pattern the memory and knowledge governance screens already use for un-migrated schema.

## Ranges

`GET /api/admin/data/analytics?range=7d|30d|90d|all` selects the window. `30d` is the default. An unknown value falls back to `30d`. For every range except `all`, the API also returns the previous window of the same length so the dashboard can show growth against the prior period.

## API

`GET /api/admin/data/analytics` — guarded by `requireAdminFresh()`, so it returns 401 for an absent session and 403 for a non-admin. It reads only, and returns no personal data: counts, sums and provider names.

```jsonc
{
  "generatedAt": "2026-12-13T08:00:00.000Z",
  "range": { "key": "30d", "days": 30, "from": "…", "to": "…" },
  "previous": { "requests": 120, "totalTokens": 48000, "costUsd": 1.2, "newUsers": 4, "newProperties": 9 },
  "accounts": {
    "available": true, "note": null,
    "users": 42, "usersByRole": [{ "key": "USER", "count": 30 }], "usersByStatus": [], "usersNewInRange": 4,
    "properties": 54, "propertiesByStatus": [], "propertiesByListingType": [], "propertiesNewInRange": 9
  },
  "usage": {
    "available": true, "note": null,
    "requests": 240, "successful": 238, "errors": 2, "cancelled": 0,
    "promptTokens": 12000, "completionTokens": 36000, "totalTokens": 48000, "rowsWithTokenData": 240,
    "costUsd": 2.4, "pricedRequests": 230, "unpricedRequests": 10, "averageDurationMs": 1450,
    "byProvider": [{ "providerId": "openrouter", "providerLabel": "OpenRouter", "requests": 240, "pricedRequests": 230, "totalTokens": 48000, "costUsd": 2.4 }],
    "recent": [{ "id": "…", "providerLabel": "OpenRouter", "model": "…", "operation": "…", "status": "SUCCESS", "totalTokens": 900, "costUsd": 0.02, "pricingKnown": true, "createdAt": "…" }]
  },
  "memory": {
    "available": true, "note": null,
    "facts": 18, "factsByStatus": [], "factsByNamespace": [],
    "events": 24, "writes": 20, "adminAccessEvents": 4, "eventsByAction": [], "reads": null
  },
  "knowledge": {
    "available": false, "note": "The knowledge base tables are not available in this database.",
    "documents": null, "documentsByStatus": [], "documentsByScope": [],
    "chunks": null, "changes": null, "changesByAction": [], "reads": null
  },
  "warnings": ["Memory reads are unavailable: …"]
}
```

Count fields (`usersByRole`, `eventsByAction`, `documentsByStatus`, …) are `{ key, count }` lists sorted by count, biggest first. `events`, `writes`, `adminAccessEvents` and `changes` count the range; `facts`, `documents` and `chunks` count the whole table.

## Screen

`src/app/(admin)/admin/data/analytics/` — a client island that reads the API above. It renders four KPI cards (AI calls, AI cost, accounts, listings), the AI usage tables (provider split and recent calls), the accounts and listings breakdowns, the memory card and tables, and the knowledge base card and tables. No charting dependency is used; the screen is cards and tables only.

## Nav link

The admin shell (`src/components/admin/admin-shell.tsx`) is not part of this change. Add the link by hand in the "AI & Automation" section:

```ts
{ label: "Owner Analytics", href: "/admin/data/analytics", icon: BarChart3 },
```

## Related

- `src/features/memory/CLAUDE.md` — the memory core that owns the facts and events counted here.
- `src/features/knowledge-base/` — the document, chunk and change tables counted here.
- `src/app/api/admin/ai/usage/route.ts` — recent `AiUsageLog` totals, per-provider rows and latest entries; this module aggregates the same ledger across providers and date ranges.
