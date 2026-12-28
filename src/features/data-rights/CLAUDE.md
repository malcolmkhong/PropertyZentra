# src/features/data-rights/
> L2 | Parent: src/CLAUDE.md

Member PDPA self-service and reviewed admin fulfilment. `index.ts` owns the export snapshot builder and the request-only deletion flow: it suspends the account, writes the AUDIT request and leaves production data untouched. The export includes member memory facts with their immutable `AiMemoryRevision` snapshots. `fulfilment.ts` lists requests from `SystemLog` and runs the admin-approved fulfilment transaction: member-owned rows are purged (deleting `AiMemory` cascades to `AiMemoryRevision`), shared records are anonymised, usage rows are unlinked, auth rows and the `User` row are removed last, and personal `ChatArchive` R2 objects (`tenantId = userId`) are deleted after commit; agency-owned archives stay with the agency. Every member read is anchored to the resolved session-user id; exports never select auth secrets or provider tokens.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
