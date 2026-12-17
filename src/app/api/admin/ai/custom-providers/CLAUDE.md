# src/app/api/admin/ai/custom-providers/
> L2 | Parent: ../CLAUDE.md

Custom provider admin API. Both files require an admin session and delegate all validation, encryption and provider-config writes to `src/lib/services/custom-providers.ts`.

- `route.ts`: `GET` list, `POST` create; returns sanitized provider views only.
- `[id]/route.ts`: `GET` one, `PATCH` update (including key removal), `DELETE` remove provider and its config entry.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
