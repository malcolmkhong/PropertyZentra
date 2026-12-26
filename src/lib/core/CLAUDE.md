# src/lib/core/
> L2 | Parent: .claude/CLAUDE.md

Cross-cutting server/client utilities for PropertyZentra.

- `api-client.ts`: typed `apiJson` fetch wrapper and `ApiError`/message helpers for client screens.
- `audit.ts`: `auditLog()` writes AUDIT `SystemLog` rows without breaking the triggering request.
- `csv.ts`: RFC 4180 CSV serializer with formula-injection neutralisation for admin exports.
- `db.ts`: Prisma client singleton.
- `format.ts`: Malaysian ringgit, date/time, token and count formatters.
- `pagination.ts`: shared `page`/`pageSize`/`skip` query parser.
- `pipeline-status.ts`: single status collector for the central validation system; builds the whole-project component report from stored stage outcomes, AI diagnostics/incident, workflows, jobs, storage, payments, scheduler and background rows. On self-hosted production the scheduler row follows the in-process heartbeat; the stored Worker switch applies elsewhere.
- `validation.ts`: one central validation contract and parser module; owns `ServiceError`, `ValidationResult`, `PipelineStage`, `StageStatus`, parsers, `validateToolArgs`, `runPipeline`, `serviceErrorBody` and the persisted `pipelineStatus` component store.
- `public-cache.ts`: public cache tags and invalidation helpers.
- `request-ip.ts`: shared client-IP reader for proxy deployments (Fly.io, Vercel); prefers `Fly-Client-IP` then `X-Forwarded-For` then `X-Real-IP` for auth, map rate limits and API audit.
- `status-badges.ts`: shared status badge mappings.
- `utils.ts`: class-name and small generic helpers.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
