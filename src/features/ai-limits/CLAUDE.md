# src/features/ai-limits/
> L2 | Parent: src/features/CLAUDE.md

DB-backed AI usage quotas. `index.ts` owns the whole boundary: Malaysia-day key calculation, tier policy resolution from `Setting` rows, atomic turn reservation (`AiQuotaUsage` + `AiQuotaReservation`), and completion/release accounting. Chat calls `reserveTurn` before any provider request and `completeTurnReservation` or `releaseTurnReservation` after the turn; early refusals after reservation release the reservation and restore the reserved message count. Limits fail closed: a missing table blocks the turn instead of allowing unmetered AI usage. Policy values live in `AI_LIMIT_SETTINGS` so the admin can change caps without a code change.
