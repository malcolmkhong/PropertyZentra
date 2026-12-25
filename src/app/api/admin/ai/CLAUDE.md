# src/app/api/admin/ai/
> L2 | Parent: ../../../../../.claude/CLAUDE.md

Admin-only AI configuration API surface. Every route calls `requireAdminFresh()` and never returns raw provider credentials.

- `custom-providers/route.ts`: list and create dynamic custom providers through `services/custom-providers.ts`.
- `custom-providers/[id]/route.ts`: read, update and delete one custom provider; key replacement/removal stays encrypted.
- `provider-config/route.ts`: per-provider config GET/PUT for static and custom providers; custom key/base URL/model writes go through the custom provider service.
- `provider-config/remove-key/route.ts`: removes a static or custom provider credential and resets connection state.
- `gateway-routes/route.ts`: GET/PUT/DELETE gateway-specific provider route mappings (`AiGatewayRoute`) through `services/ai-gateway-routes.ts`.
- `models/route.ts`: GET canonical catalog rows; PATCH controls runtime enablement/availability/defaults/roles; POST with `{ providerId }` refreshes that provider's models into the catalog, POST without body syncs Cloudflare catalogue rows.
- `test/route.ts`: runs `testAiConnection(providerId)` for the selected or supplied provider; returns `errorCategory` on failure.
- `diagnostics/route.ts`: GET the AI configuration diagnostic (gateway, provider, credential, URL, selected-model readiness) plus `system` (the whole-project status report from `src/lib/core/pipeline-status.ts`).
- `usage/route.ts`: AI usage ledger summary, per-provider and per-model token aggregation, and recent rows including egress route, upstream request id and redacted error category; consumed by Settings and the model dashboard.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
