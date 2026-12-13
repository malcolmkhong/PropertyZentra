# src/app/api/account/data-export/
> L2 | Parent: src/app/api/account/CLAUDE.md

Member data export API. `route.ts` requires an active session, calls `buildDataExport()` with the session user, and returns the snapshot as a JSON attachment with no-store caching. It accepts no owner parameter and records the export as an AUDIT SystemLog entry.
