# src/app/api/account/delete/
> L2 | Parent: src/app/api/account/CLAUDE.md

Member deletion request API. `route.ts` requires an active session and the exact typed phrase `DELETE MY DATA`. It delegates to `requestAccountDeletion()`, which suspends the account and records an AUDIT SystemLog entry plus an admin notification; the route issues no database delete and returns HTTP 202 with the pending request.
