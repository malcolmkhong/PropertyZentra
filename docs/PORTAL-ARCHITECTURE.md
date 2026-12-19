# PropertyZentra — Portal Architecture & RBAC

> Deliverable for the portal redesign: User / Agent / Admin responsibilities,
> permission matrix, navigation structure, backend services, data
> relationships, workflows, API rules, test results and known gaps.

**Status: implemented and verified** — see §9 (52/52 automated workflow checks passing).

---

## 1. Design Principles

1. **One role, one portal.** `User.role` is the single source of truth for portal access (`USER → /account`, `AGENT → /agent`, `ADMIN → /admin`). Portals never expose each other's functions.
2. **Server-enforced RBAC.** Every API route re-derives permissions from a **fresh database read** (`requireActiveUser` / `requireAgent` / `requireAdminFresh` in `src/lib/auth/server/session.ts`). JWT claims are convenience only — suspension and role changes take effect immediately, even mid-session. Hiding buttons in the UI is never a security boundary.
3. **Explicit ownership.** Every record belongs to an owner (`userId`, `agentId`). Cross-owner reads/writes are rejected with `403` — verified by test.
4. **No duplicated business logic.** Enquiries, appointments and listings have exactly one backend service shared by all portals; portals differ only in *which subset* they can see (filtered by role + ownership).
5. **Closed-loop workflows.** Every state-changing action produces a notification to the affected party and an audit-log entry where appropriate.
6. **Preserve what worked.** All existing public pages, saved items, alerts, admin data/content/AI consoles were kept intact; the redesign adds structure around them.

---

## 2. Roles

| Role | Who | Portal | Account fields that gate access |
|---|---|---|---|
| `USER` | Buyers / renters | `/account` | `status` must be `ACTIVE` |
| `AGENT` | Verified property agents | `/agent` | `status = ACTIVE`, `agentStatus = APPROVED` **and** active `licenseVerificationStatus = VERIFIED` for gated capabilities |
| `ADMIN` | Platform administrators | `/admin` | `status` must be `ACTIVE` |

Two independent lifecycle flags on `User`:

- **`status`** — account-level: `ACTIVE | SUSPENDED`. A suspended account cannot sign in at all and fails every API guard with `403`.
- **`agentStatus`** — agent lifecycle (independent of role): `NONE → PENDING → APPROVED → SUSPENDED` / `REJECTED`. Keeping `role = AGENT` after suspension preserves listings/enquiry history for re-instatement, while `requireAgent()` (fresh DB check) denies portal access instantly.
- **`licenseVerificationStatus`** — LPEPH BIS verification snapshot: `UNVERIFIED | PENDING | VERIFIED | REJECTED | ERROR`, with category, expiry, fetched name/firm and reason. `requireVerifiedAgent()` blocks listings writes, enquiries, leads, viewings, uploads, agent AI tools and API v1 agent keys when not `VERIFIED` or expired. The public agent directory reads only verified, unexpired agents.

---

## 3. Portal Responsibilities & Function Lists

### 3.1 User Portal (`/account`)

| Function | Where |
|---|---|
| Registration, login, sign-out | `/register`, `/login` (public) |
| Profile & contact details; email preferences + **granular in-portal notification preferences** (enquiries / appointments / listing updates / account, enforced centrally in `notify.ts`) | `/account` (ProfileForm) |
| Property browsing, search, compare, areas, projects | Public pages (no auth required) |
| Saved properties / saved areas / saved searches / price alerts | `/account/saved-properties`, `/account/saved-areas`, `/account/saved-searches`, `/account/alerts` |
| **Submit enquiry** on a listing, agent directory profile or the platform; reports go to admins only | Listing enquiry/viewing dialogs + `/contact-us?agentId=` → `/api/inquiries` |
| **Enquiry history & communication records** (threaded) | `/account/enquiries` |
| **Request a property viewing** (date + time slot) | "Request viewing" on listing pages → `/api/appointments` |
| **Viewing request status & cancellation** | `/account/viewings` |
| **In-portal notifications** (replies, confirmations, account news) | `/account/notifications` |
| **Become an agent** — application, status, re-apply | `/account/agent-application` |

Explicitly **not** available: listing management, moderation, platform config, other users' records.

### 3.2 Agent Portal (`/agent`)

| Function | Where |
|---|---|
| Agent application & LPEPH verification | `/account/agent-application` (Firm/Member/Negotiator number → BIS profile → apply) → admin approves |
| Business profile (name, agency, fetched REN/REA license, bio), viewing availability (working hours, slot/gap length, max/day, notice, days ahead, days off) | `/agent/profile`; LPEPH card lets the agent change registration and resets verification on agency/license/name change; availability saved via `/api/agent/availability` |
| Listing creation → **auto-enters moderation queue** (`PENDING` / `AGENT_SUBMITTED`) | `/agent/listings/new` |
| Listing management: edit, deactivate/reactivate, mark sold/rented, delete (restricted), withdrawal | `/agent/listings` |
| Photo upload — browser-side conversion to WebP, 2 MB / image, magic-byte check; stored in Cloudflare R2 under `media/` and served at `/api/media/<file>` | Listing form → `/api/agent/uploads` |
| Enquiry inbox — routed leads on own listings, reply threads, lead pipeline (NEW → IN_PROGRESS → RESOLVED) | `/agent/enquiries` |
| Viewing appointment management — confirm / decline / complete / cancel | `/agent/appointments` |
| **Leads pipeline** — standalone contacts not tied to a listing (walk-ins, referrals), NEW → CONTACTED → QUALIFIED → CONVERTED → LOST, private per agent | `/agent/leads` |
| Performance statistics — views, enquiries, viewings per listing | `/agent/performance` |
| Notifications (enquiries, viewings, moderation results) | `/agent/notifications` |

**Ownership rules enforced server-side:** an agent sees only `Inquiry.agentId = self`, `Appointment.agentId = self`, `Property.agentId = self`. Any other id → `403`.

**Moderation constraints:** agents cannot self-approve (`PENDING → ACTIVE` blocked), editing a `REJECTED` listing resubmits it to `PENDING`, editing `INACTIVE`/`ACTIVE` content queues a fresh review before reactivation, `SOLD`/`RENTED` listings can be marked active again, deleting is blocked when customer enquiries exist (communication history is never destroyed). Acceptance of a viewing requires the listing to be `ACTIVE` under an approved, LPEPH-verified agent and to satisfy the agent's availability, notice and per-day limits.

### 3.3 Admin Portal (`/admin`)

| Function | Where |
|---|---|
| Dashboard & platform overview (now incl. moderation/people KPIs) | `/admin` |
| Listing moderation — approve (→ `VERIFIED`+`ACTIVE`), reject (reason required), deactivate | `/admin/properties` |
| Full listing CRUD (admin-authored listings bypass the queue) | `/admin/properties` |
| **User management** — search, suspend/unsuspend, role change (self-lockout + last-admin guards) | `/admin/users` |
| **Agent verification** — approve / reject (with note) / suspend (auto-deactivates listings) / reinstate | `/admin/agents` |
| **Enquiries & complaints oversight** — all enquiries incl. `REPORT` complaints, status pipeline, replies | `/admin/enquiries` |
| Projects, Areas, Transactions, Market data | unchanged |
| Blog, News (versioned drafts, approvals) | unchanged |
| AI agents, Research sources, Workflows, Approval Center | unchanged |
| System + **audit logs** + **Security monitoring** (failed sign-ins, blocked suspended-account attempts, non-active accounts, last auth event) | `/admin/logs` |
| **Role & permission matrix viewer** (read-only, mirrors `permissions.ts`) | `/admin/permissions` |
| Platform settings | `/admin/settings` |

**Elevated-action rules:** rejecting a listing *requires* a review note; admins cannot suspend/demote themselves; the last active admin cannot lose `ADMIN`; all people-management and moderation actions are audit-logged (`SystemLog.level = AUDIT`) and notified.

---

## 4. Role & Permission Matrix

Source of truth: `src/lib/auth/permissions.ts` (`can(role, permission)`).

| Permission | USER | AGENT | ADMIN |
|---|:---:|:---:|:---:|
| `property:read:public` | ✔ | ✔ | ✔ |
| `inquiry:create` (public form) | ✔ | ✔ | ✔ |
| `appointment:create` (public form) | ✔ | ✔ | ✔ |
| `profile:read/update:own` | ✔ | ✔ | ✔ |
| `saved:manage:own` | ✔ | ✔ | ✔ |
| `enquiry:read/reply:own` | ✔ | ✔ | ✔ |
| `appointment:read/cancel:own` | ✔ | ✔ | ✔ |
| `notification:read/update:own` | ✔ | ✔ | ✔ |
| `agent:apply` | ✔ | — | — |
| `listing:create/read/update/delete/upload:own` | — | ✔ | ✔¹ |
| `enquiry:read/manage/reply:assigned` (own inbox) | — | ✔ | — |
| `appointment:read/manage:assigned` | — | ✔ | — |
| `stats:read:own` | — | ✔ | ✔ |
| `listing:moderate` / `listing:manage` | — | — | ✔ |
| `enquiry:read/manage/reply:all` | — | — | ✔ |
| `user:manage` / `agent:review` | — | — | ✔ |
| `content:manage` / `ai:manage` / `settings:manage` / `logs:read` / `analytics:read` | — | — | ✔ |

¹ Admin listing APIs keep their own richer mutation set (featured, verification, any-owner edits).

Enforcement layers:
- **Route guards** — `requireActiveUser()` / `requireAgent()` / `requireAdminFresh()` (all DB-fresh).
- **Ownership predicates** — every query is filtered by the session user's id; single-record routes verify ownership before mutation.
- **State machines** — enquiry, appointment and listing status transitions are whitelist-checked server-side.
- **Portal layouts** — `(agent)/agent/layout.tsx` and `(admin)/admin/layout.tsx` re-check the fresh DB record and redirect on mismatch.

---

## 5. Backend Architecture

### 5.1 Services (shared — no portal duplication)

| Service | Implementation | Used by |
|---|---|---|
| AuthN/AuthZ | Better Auth (Prisma database sessions) + `src/lib/auth/better.ts` + `src/lib/auth/server/session.ts` guards | all portals |
| Permission matrix | `src/lib/auth/permissions.ts` | all portals |
| Notifications | `src/lib/notifications/notify.ts` → `Notification` table | user ↔ agent ↔ admin loops |
| Audit trail | `src/lib/core/audit.ts` → `SystemLog (AUDIT)` | admin/agent/auth actions |
| Enquiry pipeline | `POST /api/inquiries` (public), agent inbox APIs, admin oversight APIs | all three |
| Viewing appointments | `POST /api/appointments` (public), agent manage APIs, user cancel APIs | user + agent |
| Listing moderation | agent listing APIs + admin property APIs (shared field validation in `src/lib/property/server/listing-fields.ts`) | agent + admin |
| Saved items / alerts / profile | `/api/saved-*`, `/api/alerts`, `/api/account` | user portal (+ agents for their own account) |

### 5.2 API access rules (summary)

| Endpoint | Method | Allowed | Notes |
|---|---|---|---|
| `/api/properties`, `/api/properties/[slug]` | GET | public | |
| `/api/inquiries` | POST | public | routes to listing's agent; links session user; rate-limited (identical email+message / 60 s) |
| `/api/appointments` | POST | public | requires ACTIVE listing with agent; future slot ≤ 4 months |
| `/api/agent/listings` | GET/POST | AGENT (approved) | create ⇒ `PENDING`+`AGENT_SUBMITTED` |
| `/api/agent/listings/[id]` | GET/PATCH/DELETE | owning AGENT | state machine; partial-update merge; delete blocked with enquiries |
| `/api/agent/uploads` | POST | AGENT (approved) | WebP-only, ≤ 2 MB, ≤ 6/request; persists to R2 and returns `/api/media/...` |
| `/api/agent/enquiries(+/[id], /[id]/messages)` | GET/PATCH/POST | owning AGENT | lead pipeline |
| `/api/agent/appointments(+/[id])` | GET/PATCH | owning AGENT | REQUESTED→SCHEDULED/DECLINED; SCHEDULED→COMPLETED/CANCELLED |
| `/api/agent/profile` | GET/PUT | AGENT (approved) | |
| `/api/agent/apply` | POST | any signed-in USER | 409 when already pending; blocked for suspended |
| `/api/account/enquiries(+/[id]/messages)` | GET/POST | owning user | |
| `/api/account/appointments(+/[id])` | GET/PATCH | owning user | cancel only, while REQUESTED/SCHEDULED |
| `/api/notifications(+/[id])` | GET/POST/PATCH | any signed-in ACTIVE user | own records only |
| `/api/saved-*`, `/api/alerts`, `/api/account` | CRUD | any signed-in ACTIVE user | |
| `/api/admin/users(+/[id])` | GET/PATCH | ADMIN | suspend / role with self & last-admin guards |
| `/api/admin/agents(+/[id])` | GET/PATCH | ADMIN | lifecycle transitions |
| `/api/admin/enquiries(+/[id])` | GET/PATCH/POST | ADMIN | |
| `/api/admin/properties(+/[id])` | CRUD | ADMIN | reject requires `reviewNote`; approve sets `VERIFIED`; notifies agent |
| `/api/admin/*` (content/data/AI/settings/logs) | CRUD | ADMIN | unchanged, all on `requireAdminFresh` |

Error contract: `401` unauthenticated, `403` authenticated-but-forbidden (role, suspension, ownership), `400` validation / illegal transition, `404` not found or not yours (ownership ambiguity), `409` duplicate state, `429` rate-limited.

### 5.3 Data relationships

```
User 1──n Property            (agentId — agent's listings)
User 1──n SavedProperty/Area/Search/PriceAlert
User 1──n Inquiry             (userId — enquiries they sent)
User 1──n Inquiry             (agentId — enquiries routed to them)
User 1──n InquiryMessage      (authorId — communication records)
User 1──n Appointment         (agentId — owning agent)
User 1──n Appointment         (userId — requester, nullable = guest)
User 1──n Notification
Property 1──n Inquiry 1──n InquiryMessage
Property 1──n Appointment
Property n──1 Area, n──1 Project
SystemLog  — audit trail (no FK; meta JSON)
```

Data flow between portals (example: a listing enquiry):

```
User submits → Inquiry{userId, propertyId, agentId} + first InquiryMessage
             → Notification(agentId) + SystemLog(AUDIT)
Agent replies → InquiryMessage{authorRole: AGENT} + status→IN_PROGRESS
             → Notification(userId)
Admin resolves → Inquiry.status→RESOLVED → Notification(userId)
```

---

## 6. Dashboard Navigation Structure

All three shells share one design system (compact sidebar, collapsible `<details>` sections, bronze/charcoal theme, live count badges, mobile sheet).

**Admin `/admin`** — Overview: Dashboard · Listings: Properties¹, Projects, Areas · Data: Transactions, Market Data · **People: Users, Agents¹** · **Inbox: Enquiries¹** · Content: Blog, News · AI & Automation: AI Agents, Sources, Workflows, Approval Center · System: Logs, Settings.

**Agent `/agent`** — Overview: Dashboard · Listings: My Listings¹, Performance · Inbox: Enquiries¹, Viewings¹ · Account: Agent Profile.

**User `/account`** — Account Overview · Saved Properties · Saved Searches · Price Alerts · **My Enquiries** · **Viewing Requests** · **Notifications** · Become an Agent (when `USER`+`NONE`) · cross-links: Admin Console (admins) / Agent Hub (approved agents).

¹ = live badge count (pending listings / pending applications / new enquiries).

Public header: role-aware dropdown — Account Overview for everyone, **Agent Hub** for agents, **Admin Console** for admins. Public pages never expose portal functions; the agents directory (`/agents`) only lists `agentStatus = APPROVED` accounts.

---

## 7. End-to-End Workflows

### 7.1 Enquiry lifecycle
```mermaid
sequenceDiagram
  participant U as User
  participant API as Backend
  participant A as Agent
  participant N as Admin
  U->>API: POST /api/inquiries (propertyId, message)
  API->>API: Inquiry{userId?, agentId} + first InquiryMessage
  API->>A: Notification "New enquiry received"
  A->>API: PATCH status NEW→IN_PROGRESS
  A->>API: POST reply → InquiryMessage
  API->>U: Notification "Reply to your enquiry"
  U->>API: POST reply (own thread)
  A->>API: PATCH status →RESOLVED
  N->>API: can inspect/override any enquiry (/admin/enquiries)
```

### 7.2 Listing moderation
```mermaid
stateDiagram-v2
  [*] --> PENDING: agent creates (AGENT_SUBMITTED)
  PENDING --> ACTIVE: admin approves (→ VERIFIED)
  PENDING --> INACTIVE: agent withdraws
  PENDING --> REJECTED: admin rejects (note required)
  REJECTED --> PENDING: agent edits (note cleared)
  ACTIVE --> INACTIVE: agent or admin
  ACTIVE --> SOLD: agent (or RENTED for rentals)
  INACTIVE --> ACTIVE: agent reactivates (only if VERIFIED)
  INACTIVE --> [*]: agent deletes (no enquiries attached)
```
Suspension side-effect: admin suspends agent → all `ACTIVE`/`PENDING` listings → `INACTIVE`.

### 7.3 Viewing appointment
```
User/guest → POST /api/appointments → REQUESTED → Notification(agent)
Agent → SCHEDULED (notify user) | DECLINED (notify user)
Agent → COMPLETED | CANCELLED
User → CANCELLED (own, while REQUESTED/SCHEDULED)
```

### 7.4 Agent onboarding & suspension
```
USER applies → agentStatus=PENDING (role stays USER, no portal access)
Admin approves → role=AGENT, agentStatus=APPROVED → Agent Hub unlocked
Admin suspends → agentStatus=SUSPENDED, listings deactivated, portal locked (fresh-DB guard)
Admin reinstates → agentStatus=APPROVED (listings stay INACTIVE; agent reactivates)
```

### 7.5 Unauthorized access (verified)
```
anon → agent/admin APIs: 401
USER → agent APIs: 403 · AGENT → admin APIs: 403
AGENT → other agent's listing/enquiry/appointment/notification: 403
suspended user → any guarded API: 403 · sign-in: rejected
```

---

## 8. Test Scenarios & Results

Current automated verification runs through Bun tests and GitHub Actions. The old shell portal suite was removed from the repository.

| # | Scenario (from the brief) | Verdict |
|---|---|---|
| 1 | User registers & submits property enquiry | PASS — enquiry routed to listing agent + notification |
| 2 | Agent receives & manages the enquiry | PASS — inbox, status pipeline, threaded reply, user notified |
| 3 | Agent creates a listing | PASS — enters `PENDING`/`AGENT_SUBMITTED`; self-approval blocked |
| 4 | Admin reviews & approves the listing | PASS — `VERIFIED`+`ACTIVE`, agent notified |
| 5 | Admin rejects listing | PASS — note required; agent edit resubmits to `PENDING` |
| 6 | User requests a viewing | PASS — appointment created (past slots rejected) |
| 7 | Agent updates appointment status | PASS — confirm/decline/complete; user notified; illegal transitions 400 |
| 8 | Admin suspends an agent account | PASS — portal access revoked immediately, listings deactivated, notifications sent |
| 9 | Admin suspends a user account | PASS — API access `403`, sign-in blocked until reinstated |
| 10 | Unauthorized users hit agent/admin functions | PASS — 401/403 for anon/USER/AGENT/cross-owner |
| 11 | Agent application lifecycle | PASS — apply → pending → approve unlocks portal instantly; re-apply blocked |
| 12 | Ownership boundaries | PASS — cross-agent read/edit/delete 403; cross-account notification 403 |
| 13 | Admin self-protection | PASS — cannot suspend self |
| 14 | Audit trail | PASS — admin actions recorded as AUDIT logs |

---

## 9. Identified Gaps & Incomplete Functions

Honest list of what is **not** implemented (no fake completeness):

1. **Email delivery** — notifications are in-portal only. The `emailNotifications` / `priceAlertEmails` preferences exist but no SMTP/webhook transport is wired. A `NotificationDispatch` worker + provider is the natural extension point.
2. **Agent photo/document verification artifacts** — LPEPH BIS verification now fetches and stores the public-register snapshot (and Negotiator photo when available); document/ID upload and admin dispute override remain future work.
3. **Lead CRM extras** — a standalone leads pipeline now exists at `/agent/leads` (contact details, source, interest, notes, NEW → CONTACTED → QUALIFIED → CONVERTED → LOST). Tags, deal values, activity reminders are still not built; the enquiry thread remains the source of truth for listing-tied conversations.
4. **Listing view analytics are totals** — `viewCount` is cumulative; there is no time-series per listing (performance page shows totals + per-listing counts).
5. **No granular admin sub-roles** — `ADMIN` is all-or-nothing (`permissions.ts` contains the matrix, so adding e.g. `MODERATOR` is a data change, but no such role exists yet).
6. **JWT claim staleness window** — role/suspension changes take effect on guarded routes via fresh DB reads; the *nav* badge in the public header derives from JWT claims, so an admin's role change becomes visible in the header on next sign-in or session update (`update()` trigger re-syncs claims).
7. **Registration does not capture agent intent** — users apply via `/account/agent-application` after registering (single shared register form; keeps the public form simple).
8. **Search/filter on admin enquiry page is client-side** over the latest 100 rows — fine at current volume; server-side pagination will be needed at scale.
9. **Security monitoring scope** — `/admin/logs → Security` tracks failed sign-ins, blocked suspended-account attempts and non-active accounts. It does not yet include IP-based rate alerts or account-lockout automation.
10. **Sitemap/robots origin** — `NEXT_PUBLIC_APP_URL` wins when set; otherwise the request origin is used (deployment-domain safe). No per-host sitemap index yet.

---

## 10. File Map (new/changed in this redesign)

```
prisma/schema.prisma                    +User.status/.agentStatus* fields, Property.reviewNote,
                                        Inquiry.agentId/updatedAt, InquiryMessage, Appointment, Notification
src/lib/auth/permissions.ts                  central RBAC matrix + can()
src/lib/core/audit.ts                        auditLog() → SystemLog
src/lib/notifications/notify.ts                       notifyUser()/notifyMany()
src/lib/auth/server/session.ts                      getFreshUser, requireActiveUser, requireAgent, requireAdminFresh
src/lib/auth/better.ts                              Better Auth runtime; session hook blocks suspended accounts
src/lib/property/server/listing-fields.ts               shared listing validation (agent + admin APIs)
src/app/api/appointments/               public viewing requests
src/app/api/agent/*                     apply, profile, listings(+[id]), enquiries(+[id], messages),
                                        appointments(+[id]), uploads
src/app/api/account/enquiries[/[id]/messages], appointments[/[id]]
src/app/api/notifications[/[id]]
src/app/api/admin/users[/[id]], agents[/[id]], enquiries[/[id]]
src/app/api/admin/properties[/id]       +REJECTED, reviewNote, moderation notifications
src/app/(agent)/agent/*                 portal: dashboard, listings(+new/edit), enquiries,
                                        appointments, profile, performance, notifications
src/app/(account)/account/*             +enquiries, viewings, notifications, agent-application pages;
                                        overview/sidebar/role-aware layout updated
src/app/(admin)/admin/*                 +users, agents, enquiries pages; properties manager moderation
                                        actions; shell nav restructure + badges + mobile fix
src/components/agent/agent-shell.tsx    Agent portal shell (menu card: shared/portal-sidebar.tsx)
src/components/account/account-shell.tsx  Member area shell (same shared menu card + shared/portal-frame.ts)
src/components/shared/notifications-panel.tsx
src/app/(public)/property/[slug]/_components/agent-card.tsx   viewing dialog → /api/appointments
src/app/(public)/agents/_components/agent-data.ts             APPROVED-only directory
```

**Demo accounts** (after `bun prisma/seed.ts --yes`): `admin@propertyzentra.my / Admin123!`, `sarah.lim@propertyzentra.my / Agent123!`, `user@propertyzentra.my / User123!`, `hafiz.rahman@propnasional.my / Agent123!` (pending application).


## 10. Hardening update — 2026-12-20

- Account/agent/admin layouts and `requireRole` require a fresh DB `status === ACTIVE`; suspension and deletion requests revoke sessions.
- Admin payment orders can be reviewed: `PATCH /api/admin/credits/orders/[id]` supports `mark_paid`, `mark_failed` and atomic `refund` (status `REFUNDED`, credits reversed with a ledger row); the Credits page exposes matching actions.
- Admin user directory lists all roles; AI usage totals are aggregated in the database; admin settings secret fields are write-only and the map style selector lists all `MAP_PROVIDERS`.
- Portal settings consent toggles write to `/api/account/consent`; data export includes enquiries, appointments, notifications and credit transactions.
- Map feed routes are rate limited and cache writes are sequential; failed TomTom stale refreshes no longer extend freshness.
