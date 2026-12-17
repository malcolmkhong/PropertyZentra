# src/app/api/admin/ai/
> L2 | Parent: ../../../../../.claude/CLAUDE.md

Admin-only AI configuration API surface. Every route calls `requireAdminFresh()` and never returns raw provider credentials.

- `custom-providers/route.ts`: list and create dynamic custom providers through `services/custom-providers.ts`.
- `custom-providers/[id]/route.ts`: read, update and delete one custom provider; key replacement/removal stays encrypted.
- `provider-config/route.ts`: per-provider config GET/PUT for static and custom providers; custom key/base URL/model writes go through the custom provider service.
- `provider-config/remove-key/route.ts`: removes a static or custom provider credential and resets connection state.
- `models/route.ts`: GET/PATCH Cloudflare model catalogue; POST with `{ providerId }` refreshes that provider's models, POST without body syncs the Cloudflare catalogue.
- `test/route.ts`: runs `testAiConnection(providerId)` for the selected or supplied provider.
- `usage/route.ts`: AI usage ledger summary and recent rows.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
