# src/app/(admin)/admin/ai/providers/
> L2 | Parent: ../CLAUDE.md

Dynamic custom AI provider management screen.

- `page.tsx`: page shell and metadata for `/admin/ai/providers`; renders custom-provider and gateway-route managers.
- `_components/custom-providers-manager.tsx`: client manager; talks only to `/api/admin/ai/custom-providers`, `/api/admin/ai/models` with `{ providerId }` and `/api/admin/ai/test` with `{ providerId }`.
- `_components/gateway-routes-manager.tsx`: client manager for `/api/admin/ai/gateway-routes`; maps gateway ids and provider ids to gateway-specific paths.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
