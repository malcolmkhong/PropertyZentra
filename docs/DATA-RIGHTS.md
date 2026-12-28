# Member Data Rights (PDPA)

Members can exercise two PDPA rights inside the account area: access to a copy of their personal data, and a request to delete it.

Scope of this document: member-facing data rights and the reviewed admin deletion fulfilment queue. The legal wording of the privacy notice lives elsewhere.

## Where the code lives

| Piece | Path | Role |
| --- | --- | --- |
| Service | `src/features/data-rights/index.ts` | Builds the export snapshot; records the deletion request. |
| Export API | `src/app/api/account/data-export/route.ts` | `GET` — JSON attachment of the member's own data. |
| Delete API | `src/app/api/account/delete/route.ts` | `POST` — request-only deletion workflow. |
| Screen | `src/app/(account)/account/data-rights/` | Export button and typed-confirmation deletion form. |
| Fulfilment service | `src/features/data-rights/fulfilment.ts` | Lists requests and runs the reviewed purge/anonymisation transaction. |
| Admin API | `src/app/api/admin/data/deletion-requests/route.ts` | Admin-only request queue and fulfilment endpoint. |
| Admin screen | `src/app/(admin)/admin/data/deletion-requests/` | Deletion queue with required reason and second-click confirmation. |

## Access control

Both endpoints call `requireActiveUser()` (`src/lib/auth/server/session.ts`), which reads the session, then re-reads the authoritative `User` row from the database. A missing session returns 401; a non-`ACTIVE` account returns 403.

No endpoint accepts a user id, an email, or an owner parameter from the client. The owner is always the session user. The service resolves the id from the session id and falls back to the session email, so a stale session id still resolves to the right row.

## Export

`GET /api/account/data-export` returns `application/json` with `Content-Disposition: attachment` and `Cache-Control: no-store`.

The payload carries `schemaVersion`, `generatedAt`, and these member-owned collections:

- `account` — id, name, email, phone, role, status, createdAt
- `savedProperties`, `savedSearches`, `savedAreas` — the member's own saves
- `alerts` — the member's price alerts
- `chats` and `messages` — the member's own chat sessions and their messages
- `chatSummaries` — the rolling digests of the member's own sessions
- `memoryFacts` — `AiMemory` rows in the member's own scopes
- `memoryRevisions` — `AiMemoryRevision` snapshots for those memory facts
- `consents` — `AiDataConsent` rows for the member

Excluded by construction: passwords, session tokens, `Account` provider tokens and refresh tokens, other users' rows of any kind, other members' chat `meta` traces (they carry tool and approval ids), and data held by external payment gateways.

The export is recorded as an AUDIT `SystemLog` entry (`account.data_exported`).

## Deletion request

`POST /api/account/delete` with body `{ "confirmation": "DELETE MY DATA" }`.

Behaviour:

1. The confirmation must match exactly; otherwise 400.
2. The account is set to `status = "SUSPENDED"`, so sign-in is blocked (`isSignInBlocked`) and every `requireActiveUser` guard returns 403.
3. The request is written to `SystemLog` at level AUDIT, action `account.deletion_requested`, with a request id, the owner id, and the pending status.
4. Every active admin gets a `Notification` of type SYSTEM with the request id, so the request appears in the admin inbox.
5. The admin inbox holds the request id; admins also see it in Admin → Deletion Requests.
6. The API returns 202 with `{ requestId, status: "PENDING_ADMIN_REVIEW", accountStatus: "SUSPENDED", requestedAt, note }`.

The member's `agentReviewNote` is left untouched: it carries admin feedback on agent applications, and overwriting it would destroy it.

### Why this is request-only

Production data is never hard-deleted from a self-service request. A live delete would remove chat history and memory rows that other records reference, would destroy the audit trail, and could destroy records a member is not entitled to erase. The request flow stops the account from being used and hands the purge to a reviewed admin/offline process.

Records belonging to other people are never touched. Agent leads, enquiries received from other members, and agent-side messages stay intact; where a member's own name, email, or phone appears in a shared thread, the final purge anonymises it rather than deleting the row.

### Admin fulfilment

Admins review the queue at `/admin/data/deletion-requests`. `POST /api/admin/data/deletion-requests` requires `requireAdminFresh()`, a pending `requestId` and a support reason of at least four characters. Admin accounts and self-deletion are refused.

`fulfilAccountDeletion()` runs one database transaction:

1. Purge member-owned rows: `SavedProperty`, `SavedArea`, `SavedSearch`, `PriceAlert`, `ChatSession` (cascades to `ChatMessage` and `ChatBlock`), `AiChatSummary`, `AiMemory` (cascades to `AiMemoryRevision`), `AiMemoryEvent`, `AiDataConsent`, `CreditTransaction`, `PaymentOrder`, `Notification`, `Appointment`, `AppointmentHold`, `ApiKey`, `ApiSubscription`, `Lead`, `AiQuotaUsage` and `AiQuotaReservation`.
2. Keep shared rows other people rely on: `Property`, `Inquiry` and `InquiryMessage` remain, and `Appointment` rows belonging to other requesters remain.
3. Anonymise shared records: replace the member's name, email and phone with `deleted-member`; unlink `Inquiry.userId`, `InquiryMessage.authorId`, `Appointment.agentId` and `Property.agentId`; replace agent-side shared labels with `deleted-agent`; clear property agent contact fields and appointment response fields. Chat-linked `Approval` rows are removed.
4. Preserve the cost ledger without identity: `AiUsageLog.userId` and `chatSessionId` are set to `null`.
5. Remove the auth rows (`Session`, `Account`, matching `Verification`), then delete the `User` row last.
6. Write an AUDIT `SystemLog` row `account.deletion_fulfilled` with the request id, admin id, reason and per-table counts.

Personal `ChatArchive` rows for the member (`tenantId = userId`) are deleted in the transaction; agency-owned archives (`tenantId = agencyId`) stay with the agency. Their R2 objects are deleted after commit; a storage failure is recorded as `account.deletion_archive_cleanup_failed` and reported in the fulfilment summary. Old ACTIVE archives in any scope also expire through `CHAT_ARCHIVE_RETENTION` after `retentionChatArchiveDays` (default 90): the R2 object deletes first, then the row becomes `EXPIRED`. Member requests and fulfilment audit rows stay in `SystemLog` as the legal audit trail.

## Member screen

`/account/data-rights` shows two cards:

- Download your data — triggers the export download in the browser.
- Request deletion of your data — requires typing `DELETE MY DATA` before the button enables.

The typed phrase is the member's own confirmation; the server checks it again, so the client check is only a guard against mis-clicks.

## Known gaps

- No email confirmation of the request. The member sees the request id on screen; there is no outbound mail, and the suspended account can no longer sign in to read a notification.
- The export is generated synchronously and held in memory. A member with a long chat history gets a large response in one request.
- The export does not cover data held outside the application database, such as payment gateway records kept by Stripe or iPay88. Those are handled through the gateway's own processes.
- Governance retention is enabled through `DATA_GOVERNANCE_RETENTION` (daily 03:30 Malaysia): old deleted/expired memory, aged memory revisions, audit, usage and withdrawn/expired consent rows are deleted in bounded batches using Settings → Data retention cutoffs. Live active memory and active consent rows are never deleted. Chat archive objects expire through `CHAT_ARCHIVE_RETENTION` using `retentionChatArchiveDays` (default 90); expired `ChatArchive` rows keep metadata only, with status `EXPIRED`.
