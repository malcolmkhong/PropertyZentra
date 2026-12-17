# src/app/(admin)/admin/ai/providers/
> L2 | Parent: ../CLAUDE.md

Dynamic custom AI provider management screen.

- `page.tsx`: page shell and metadata for `/admin/ai/providers`.
- `_components/custom-providers-manager.tsx`: client manager; talks only to `/api/admin/ai/custom-providers`, `/api/admin/ai/models` with `{ providerId }` and `/api/admin/ai/test` with `{ providerId }`.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
