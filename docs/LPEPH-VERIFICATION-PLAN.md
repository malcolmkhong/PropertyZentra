# LPEPH License Verification Plan

Status: implemented core (2026-12-18)  
Date: 2026-12-18  
Scope: Agent, Member, and Firm registration verification through LPEPH BIS

## Current state

- Implemented: `User` migration, `src/lib/services/license-verification.ts` + `license-verification-backfill.ts`, `POST /api/agent/license-verification`, `POST /api/admin/agents/[id]/verify-license`, `POST /api/admin/agents/backfill-license-verification` with Agents-screen backfill button, shared `LpephVerificationCard`, application/profile/admin/public UI, `requireVerifiedAgent()` gates, AI/API agent gates, public-directory filtering, and flow tests.
- Backfill infers the criteria from the saved license when category is missing, tries other criteria only when the record is not found, and records rejected/error results for retry or exception handling.
- Verified evidence: BIS public search returns Inertia `data-page` JSON for `firm`, `member`, and `negotiator`; member results use nested arrays.
- Negotiator records include `profilePictureRenPath`; checked image URL returns `200 image/jpeg`. Missing/broken image does not fail verification; photo is copied to R2 only on verified match.
- Tests use `tests/support/lpeph-bis-fixture.ts` through optional `LPEPH_BIS_BASE_URL`; the live proof script was removed under the Test Lifecycle Principle.
- Remaining follow-up: admin dispute override, scheduled annual recheck (requires owner cron approval), live production smoke, and legal/terms sign-off.

## Goal

Build one automatic verification flow.

- No AI agent.
- No new database table.
- No queue.
- No Cloudflare Worker for the first version.
- No new package.

Flow:

```text
User chooses one criteria and enters registration number
        ↓
Query LPEPH BIS
        ↓
Find exact record
        ↓
Check active status
        ↓
Fetch profile from BIS
        ↓
Fetch profile image (Negotiator)
        ↓
Show fetched profile
        ↓
Save VERIFIED + profile snapshot
```

## 1. User flow

Agent opens **Verify with LPEPH** and sees:

```text
Choose one:
( ) Firm
( ) Member
( ) Negotiator

Registration number: [__________]

[ Verify with LPEPH ]
```

No extra form is required.

- No name input upfront.
- No firm input upfront.
- No IC, phone, email, or address collected.
- No photo uploaded by user; Negotiator photo is fetched from BIS.
- The selected criteria and one registration number are enough.

## 2. Criteria and fetched profile

| Criteria | BIS category | Profile data saved |
|---|---|---|
| **Firm** | `firm` | Firm name, firm registration number, firm type/status |
| **Member** | `member` | Legal name, member registration number, firm, status |
| **Negotiator** | `negotiator` | Legal name, REN number, firm, firm registration number, active status/year, profile image |

After a successful check, show the fetched profile card to the user.

### Profile image

- Negotiator result includes `profilePictureRenPath`.
- Show image in fetched profile card.
- On confirm, download once to R2; save resulting URL in `licenseVerifiedPhotoUrl`.
- Existing avatar takes priority; LPEPH photo is used when the agent has no avatar.
- Missing/broken image does not fail verification; fallback to existing avatar or initials.
- Member/Firm search payload has no image field; use existing avatar or initials.
- Do not hotlink BIS image in public UI.

Also store:

- checked date
- expiry year/date
- verification status
- failure reason if failed
- source URL and audit entry

Do **not** store BIS mobile number, email, address, or IC. Only the Negotiator profile image is stored, after copying to R2.

## 3. Data model

Add fields on `User` only:

- `licenseVerificationStatus`: `UNVERIFIED | PENDING | VERIFIED | REJECTED | ERROR`
- `licenseVerificationCategory`: `FIRM | MEMBER | NEGOTIATOR`
- `licenseVerifiedAt`
- `licenseVerificationExpiresAt`
- `licenseVerifiedName`
- `licenseVerifiedFirm`
- `licenseVerifiedFirmNo`
- `licenseVerifiedPhotoUrl`
- `licenseVerificationReason`

Reuse existing fields:

- `license` — submitted registration number
- `agency` — firm name, auto-filled from BIS after success
- `agentStatus` — application approval stays separate
- `SystemLog` — audit trail

No verification history table.

## 4. Verification module

New file:

`src/lib/services/license-verification.ts`

Responsibilities:

1. Normalize the registration number for the selected criteria.
2. Build the LPEPH BIS search URL.
3. Fetch the BIS search page.
4. Parse the embedded `data-page` JSON.
5. Match the exact registration number.
6. Map BIS status to active/not active.
7. Extract the minimal profile.
8. Save `User` fields and audit log.
9. Return a clear result.

Normalization examples:

- REN number with or without `REN` prefix -> negotiator lookup
- `PEA4357` → member lookup
- `E (3) 1414` → firm lookup
- If a compact format returns zero results, retry one alternate format.

No AI. No browser automation. No queue. No new package.

## 5. Decision rules

Automatic decisions:

- Exact registration number + active → **VERIFIED**
- Clear inactive / wrong record → **REJECTED** with reason
- Portal down / timeout / parse failure / unclear result → **ERROR**, no unlock
- Retry later on user action, admin recheck, or next profile save

Race guard: re-read `User` before saving. If the number or category changed while checking, discard the old result.

Safety: compare the fetched legal name with the account name where possible. A mismatch shows “LPEPH name differs — update profile name or recheck.” Do not silently verify wrong ownership.

## 6. Access gate

Use one shared server helper, not UI-only:

```text
role = AGENT
agentStatus = APPROVED
licenseVerificationStatus = VERIFIED
not expired
```

Blocked while pending, rejected, error, or expired:

- publish listings
- receive leads/enquiries
- appear in public agent directory
- use agent AI tools

Agent can still log in, edit profile, and retry verification.

## 7. UI changes

Agent side:

- Choose one criteria: Firm / Member / Negotiator
- One registration number field
- Verify button
- Loading state
- Fetched profile card with Negotiator photo
- Clear failure reason and retry button

Admin side:

- Verification status and fetched profile
- Checked date and expiry
- “Recheck” action
- Dispute override with reason and audit log

Public side:

- Badge only after verified
- Text: “Registration checked against LPEPH public register — checked <date>”
- Never say “approved by LPEPH”

## 8. Edge cases

- BIS format change → `ERROR`, no false verify.
- CloudWAF/timeout → retry, no unlock.
- Multiple matches → exact registration number only.
- Firm branch suffix must match exactly: `E (3) 1414` is not `E (3) 1414/1`.
- Member response is grouped as arrays → flatten before matching.
- Active year → store expiry; expired = blocked and recheck.
- Missing or broken profile image → verify without image, fallback avatar.
- No bulk scraping. One selected record per request.
- Legal/terms review before production use.

## 9. Testing plan

Use real flow tests with real DB and UI. Stub only the external BIS HTTP response.

Cover:

1. Firm criteria + valid number → profile fetched → verified.
2. Member criteria + valid number → profile fetched → verified.
3. Negotiator criteria + valid REN → profile fetched → verified.
4. Wrong criteria → rejected, no crash.
5. Unknown number → rejected.
6. Inactive number → rejected.
7. Portal error → `ERROR`, not verified.
8. Change number/category → old verification cleared.
9. Expired verification → gated action blocked.
10. Admin recheck → updates state.
11. Public directory shows only verified agents.
12. Missing Negotiator photo still verifies with fallback avatar; R2 copy path is implemented for live photos.

Then run typecheck and lint. Temporary live proof scripts are removed after the task; tests use stable captured fixtures.

## 10. Deployment order

1. Add the migration for `User` fields.
2. Deploy the verification module, user form, and fetched profile card. Keep the strict gate off.
3. Run one-time automatic backfill for existing approved agents.
4. Deploy the gate and public badge after backfill.
5. Update docs: `.claude/CLAUDE.md`, `ARCHITECTURE.md`, `API.md`, `SECURITY.md`, module `CLAUDE.md`, and file headers.
6. No new environment secret. No new Worker. No new cron. Add a scheduled renewal check later only after owner cron approval and `docs/CRON-JOB-DECISIONS.md`.

## Final shape

**User sees:** three criteria choices, one registration number field, verify button, and fetched profile.

**System does:** fetch BIS → validate → save profile → unlock allowed actions.

**Codebase change:** one service file, small edits to existing agent/profile/auth modules, `User` fields, UI, and tests.
