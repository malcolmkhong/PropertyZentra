# src/lib/services/
> L2 | Parent: .claude/CLAUDE.md

Business rules shared by API routes, AI tools and the scheduler. Every write service validates through the central parsers/ServiceError in `src/lib/core/validation.ts`; routes map refusals only through `serviceErrorBody()`.

- `market-data.ts`: admin market-statistic and transaction write service; validates payloads, guards uniqueness, writes audit rows and invalidates public market/area/content caches.
- `service-utils.ts`: legacy migration boundary re-exporting central validation helpers plus `ServiceActor`/`actorMeta`.
- `workflows.ts`, `copilots.ts`, `sources.ts`, `settings.ts`, `listings.ts`, `projects.ts`, `areas.ts`, `content.ts`, `enquiries.ts`, `leads.ts`, `appointments.ts`, `alerts.ts`, `profile.ts`, `agents.ts`, `api-keys.ts`, `api-subscriptions.ts`, `backup.ts`, `demo-data.ts`: domain write/read services with exported status-flow maps and central `ServiceError` subclasses.
- `scheduler`-called services: `blog.ts` (scheduled publishing), `new-match-queue.ts`, `appointment-lifecycle.ts`, `search-matches.ts`.
- `view-counter.ts`: raw view-count updates; failures record `background:view_counter` status instead of disappearing.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
