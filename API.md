# API Reference

All endpoints live under `/api`. Conventions:

- List responses: `{ items, total, page, pageSize }`.
- Errors: JSON `{ error: string }` with status `400 | 401 | 403 | 404 | 409 | 429 | 500`.
- Auth via Better Auth session cookie. Guards in `src/lib/auth/server/session.ts`: `requireAdminFresh()` (ADMIN), `requireAgent()` (approved AGENT), `requireVerifiedAgent()` (approved AGENT + unexpired LPEPH verification), `requireActiveUser()` (active session).
- Inputs are validated and clamped (page >= 1, pageSize caps, enum whitelists).

## Public

| Endpoint | Methods | Notes |
| --- | --- | --- |
| `/api/properties` | GET | Filters: `q, area, state, type, listingType, minPrice, maxPrice, beds, baths, tenure, furnish, condition, minBuiltUp, maxBuiltUp, parking, featured, reduced, sort(newest|price_asc|price_desc|psf_asc|psf_desc|size_desc), slugs (≤3, for compare), page, pageSize (≤60)`. Returns area/project includes + computed `psf`. Default status ACTIVE; `slugs` fetches any status in URL order. |
| `/api/properties/[slug]` | GET | Full detail + area + project + agent (no password fields); increments `viewCount` fire-and-forget; 404 when missing. |
| `/api/market-data` | GET | `scope` (NATIONAL\|STATE\|AREA\|TYPE), `area` (required for AREA), `value`, `period_from`, `period_to` → items sorted by period. |
| `/api/blog` | GET | `category, q, page, pageSize` — PUBLISHED only. |
| `/api/news` | GET | `category, q, page, pageSize` — PUBLISHED only; category whitelist. |
| `/api/inquiries` | POST | `{type GENERAL|VIEWING|REPORT|AGENT_CONTACT, name, email, phone?, message, propertyId?}`. Validates lengths/email; verifies propertyId; duplicate email+message within 60s → 429. 201 `{id}`. |

## Auth & user features (session required)

| Endpoint | Methods | Notes |
| --- | --- | --- |
| `/api/auth/*` | GET/POST | Canonical Better Auth handler (`src/app/api/auth/[...all]/route.ts`). `/sign-up/email`, `/sign-in/email`, `/get-session`, `/ok`, Google callbacks and Dash endpoints live here. |
| `/api/auth/sign-up/email` | POST | Better Auth email sign-up: `{name, email, password(8-72), phone?, newsletter?}` → 200 with user and session cookie; duplicate email → 422. |
| `/api/account` | GET / PATCH | Profile + activity counts / whitelisted profile fields only. |
| `/api/saved-properties` | GET / POST / DELETE | POST `{propertyId}` (409 if saved); DELETE `?propertyId=`. |
| `/api/saved-areas` | GET / POST / DELETE | Same pattern, `?areaId=`. |
| `/api/saved-searches` | GET / POST / PATCH / DELETE | POST `{name, query(JSON), alertsEnabled}`; PATCH `{id, alertsEnabled?}` ownership-checked. |
| `/api/alerts` | GET / POST / PATCH / DELETE | POST requires exactly one target (`propertyId` or `propertySlug` or `areaId`) + `targetPrice>0` + `condition BELOW|ABOVE`; PATCH `{id, active?, targetPrice?}`. |
| `/api/account/data-export` | GET | PDPA access request. Own data only: profile, saves, alerts, chats/messages, memory facts, consents. JSON attachment, no-store. AUDIT-logged. |
| `/api/account/delete` | POST | PDPA deletion request, request-only. Requires `{confirmation: "DELETE MY DATA"}`; suspends the account, AUDIT-logs the request and notifies admins. 202; no hard delete. |
| `/api/agent/license-verification` | POST | Signed-in account sends `{category: "FIRM"|"MEMBER"|"NEGOTIATOR", registrationNumber}`; fetches LPEPH BIS profile, saves verification snapshot on `User`, returns `{result}` with status `VERIFIED|REJECTED|ERROR`. |
| `/api/agent/apply` | POST | Requires current unexpired LPEPH verification; sends `{phone, bio?}`; enters admin queue as `PENDING`. |
| `/api/agent/profile` | GET / PUT | Own business profile; license or agency changes reset LPEPH verification to `UNVERIFIED`. |
| `/api/admin/agents/[id]/verify-license` | POST | ADMIN; rechecks the agent's saved LPEPH category + registration number; returns `{ok, result}` and writes audit. |
| `/api/admin/agents/backfill-license-verification` | POST | ADMIN; auto-verifies approved agents still `UNVERIFIED` with saved license numbers; optional `{limit (1-100), userIds?}`; returns counts and per-agent results. |

## Admin (ADMIN role — every endpoint guarded + AUDIT-logged)

| Endpoint | Methods | Notes |
| --- | --- | --- |
| `/api/admin/dashboard` | GET | KPI aggregates, AI status, 12-month listing chart data. |
| `/api/admin/properties` + `/[id]` | GET/POST, PATCH/DELETE | Full CRUD; slug auto-generated; featured/verify toggles via PATCH; DELETE blocked (409) when users have saved it. |
| `/api/admin/projects` + `/[id]` | GET/POST, PATCH/DELETE | CRUD + verified toggle. |
| `/api/admin/areas` + `/[id]` | GET/POST, PATCH/DELETE | Amenity lists accepted as `Name \| km` lines → JSON. |
| `/api/admin/transactions` + `/[id]` | GET/POST, DELETE | psf computed server-side. |
| `/api/admin/market-data` + `/[id]` | GET/POST, PATCH/DELETE | POST supports `?upsert=1` on `(period,scope,scopeValue)`. |
| `/api/admin/blog` + `/[id]` | GET/POST, PATCH/DELETE | Auto-versioning: content/title change snapshots `ArticleVersion` before update; status transitions incl. scheduling. |
| `/api/admin/news` + `/[id]` | GET/POST, PATCH/DELETE | `sourceUrl` must be https; first publish sets `verifiedAt`. |
| `/api/admin/ai-agents` + `/[id]` | GET, PATCH | PATCH limited to `instructions, model, status, costLimitUsd`. |
| `/api/admin/ai-agents/[id]/run` | POST | **Real execution** via the automation engine; returns `{ok, items, logs}` or 400 `{error}`. |
| `/api/admin/ai/provider-config` | GET / PUT | Per-provider config for static and custom providers. GET returns masked `providers`, `customProviders` and global AI settings; PUT `{providerId, patch: {baseUrl?, apiKey?, selectedModel?}}` writes through `provider-config.ts` or the custom-provider service. |
| `/api/admin/ai/provider-config/remove-key` | POST | `{providerId}`; removes the encrypted credential and resets connection status. |
| `/api/admin/ai/custom-providers` + `/[id]` | GET/POST, GET/PATCH/DELETE | Dynamic `custom_<providerKey>` providers backed by `AiCustomProvider`. Keys are encrypted and never returned; PATCH supports `removeApiKey: true`. |
| `/api/admin/ai/models` | GET / POST / PUT / PATCH | GET catalogue rows; PATCH catalogue flags; POST `{providerId}` refreshes that provider's models through `services/ai-models.ts`; POST without body syncs Cloudflare `AiModelCatalogue`; PUT normalizes a raw Cloudflare preview. |
| `/api/admin/ai/test` | POST | `{providerId?}`; runs `testAiConnection()` (one tiny completion through the active runtime/gateway) and returns the probe result without key material. |
| `/api/admin/ai/usage` | GET | Recent `AiUsageLog` ledger: totals, per-provider rows and latest 12 entries. |
| `/api/admin/sources` + `/[id]` | GET/POST, PATCH/DELETE | Status toggles; PK is `name` (URL-encoded). |
| `/api/admin/sources/[id]/sync` | POST | Real HTTP reachability check (8s timeout) → updates lastChecked/lastSync/status + log. |
| `/api/admin/workflows` + `/[id]` | GET(incl. runs)/POST, PATCH/DELETE | PATCH keeps `nextRunAt` aligned with interval for SCHEDULE workflows. |
| `/api/admin/workflows/[id]/run` | POST | Executes the workflow now ( MANUAL trigger); dedupe-guarded; 300s budget. |
| `/api/admin/approvals` + `/[id]` | GET, PATCH | PATCH `{action APPROVE\|REJECT, notes?}` applies real side effects: PROPERTY→ACTIVE+VERIFIED, PROJECT→ACTIVE+verified, BLOG→PUBLISHED, NEWS→PUBLISHED+verifiedAt, REJECT→INACTIVE/ARCHIVED; missing refId still resolves with WARN. |
| `/api/admin/logs` | GET | `level, source, q, page` (pageSize cap 200). |
| `/api/admin/settings` | GET / PUT | GET grouped; PUT upserts validated keys + AUDIT. |

## Example

```bash
# list KLCC condos under RM1m, cheapest first
curl "http://localhost:3000/api/properties?area=klcc&type=CONDOMINIUM&maxPrice=1000000&sort=price_asc"

# run the news research workflow as admin (session cookie required)
curl -X POST "http://localhost:3000/api/admin/workflows/<id>/run" -H "Cookie: next-auth.session-token=..."
```
