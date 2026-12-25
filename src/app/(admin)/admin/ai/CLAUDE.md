# src/app/(admin)/admin/ai/
> L2 | Parent: ../../../../../.claude/CLAUDE.md

Admin AI management pages. All pages render inside the admin shell with ADMIN role guard.

- `page.tsx`: AI & Automation overview page.
- `models/page.tsx`: canonical runtime model catalog dashboard page.
- `models/_components/model-catalogue-manager.tsx`: catalog sync, search, enable/availability, fast/strong defaults, role controls and per-model token/cost usage from `/api/admin/ai/usage`.
- `providers/page.tsx`: custom AI providers admin page.
- `providers/_components/custom-providers-manager.tsx`: list, create, edit, delete, key removal, model fetch and connection test for custom providers.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
