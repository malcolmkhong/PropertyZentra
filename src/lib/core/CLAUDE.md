# src/lib/core/
> L2 | Parent: .claude/CLAUDE.md

Cross-cutting server/client utilities for PropertyZentra.

- `api-client.ts`: typed `apiJson` fetch wrapper and `ApiError`/message helpers for client screens.
- `audit.ts`: `auditLog()` writes AUDIT `SystemLog` rows without breaking the triggering request.
- `csv.ts`: RFC 4180 CSV serializer with formula-injection neutralisation for admin exports.
- `db.ts`: Prisma client singleton.
- `format.ts`: Malaysian ringgit, date/time, token and count formatters.
- `pagination.ts`: shared `page`/`pageSize`/`skip` query parser.
- `public-cache.ts`: public cache tags and invalidation helpers.
- `status-badges.ts`: shared status badge mappings.
- `utils.ts`: class-name and small generic helpers.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
