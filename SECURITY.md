# Security

## Authentication & RBAC

- **Better Auth** owns authentication, database sessions and credentials through the Prisma adapter.
  Passwords stay bcrypt-compatible (cost 10) and are never stored or logged in plaintext.
- **Google sign-in is primary** (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`):
  Better Auth social provider, verified Google email, trusted-provider account linking to existing
  PropertyZentra accounts only when the local email is verified (`requireLocalEmailVerified`). New verified emails create a normal `USER` account. Email/password sign-in
  and sign-up are optional and use the same Better Auth runtime, password hashing and session store.
  Portal rules still run at `/login/continue`.
- Roles: `USER` | `AGENT` | `ADMIN`, stored in the database and re-read by `getFreshUser()` for
  permission decisions. Cookie-cache values are not the authority for role changes or suspension.
- **Route guards** — `(account)` layout redirects unauthenticated users to
  `/login?callbackUrl=…`; `(admin)` layout additionally requires `ADMIN` (USER/AGENT are
  redirected to `/account`). Verified in E2E: a USER session hitting `/admin/*` lands on `/account`.
- **API guards** — every user-feature endpoint calls the compatibility guard wrappers in
  `src/lib/auth/server/session.ts`; every admin endpoint returns 401/403 JSON before any data access.
- **Abuse protection (Better Auth Sentinel)** — `src/lib/auth/better.ts` registers `sentinel()` alongside
  `dash()` using `BETTER_AUTH_API_KEY`; credential stuffing uses challenge/block thresholds `3`/`5`.
  `src/lib/auth/client.ts` registers `sentinelClient()` with the project identify URL, sends browser
  fingerprint headers and solves PoW challenges automatically. Risk checks fail open when hosted
  Infra is unreachable or rejects the key; malformed enforcement responses still fail closed.
- **Account lifecycle hooks** — Better Auth `databaseHooks.user.create` creates default consent rows
  (optional consents `AI_MEMORY`, `AI_PRODUCT_ANALYSIS`, `MODEL_TRAINING`, `WEB_ANALYTICS`,
  `SESSION_REPLAY` and `AI_CONTENT_DIAGNOSTICS` start withdrawn; operational processing and
  cross-border AI consent start active) and copies Google profile images to `User.avatar`.
  Admin suspension and data-rights deletion requests revoke the user's `Session` rows. `databaseHooks.session.create` blocks accounts
  whose status is not `ACTIVE` and writes a `signin.blocked` WARN audit row. Email sign-up and Google
  OAuth both run through Better Auth; admin user creation mirrors the credential `Account` row.
- **LPEPH verification** — signed-in agents and applicants may verify one LPEPH BIS record by choosing
  `FIRM`, `MEMBER`, or `NEGOTIATOR` and entering a registration number. The verifier stores only the
  minimal public-register snapshot (name, registration number, firm, status, expiry, photo URL);
  mobile, email, address and IC are not stored. Verification is point-in-time and expires; license or
  agency, license or name changes reset it; an LPEPH outage retains the last verified snapshot.
  Agent approve/reinstate, listing approval and public agent contact require active verification.
  `requireVerifiedAgent()` guards agent writes, enquiries, leads, viewings, uploads, AI tools and
  API v1 agent keys. Negotiator photos are fetched from LPEPH only after a successful match and
  copied to R2 for stable delivery.

## Input validation & injection safety

- All API inputs are validated manually (lengths, regex emails, numeric clamps, enum
  whitelists) before touching the database.
- **Prisma parameterises all queries** — SQL injection is structurally prevented; no raw SQL
  is used anywhere.
- Rich text: blog content renders through `react-markdown` (no `dangerouslySetInnerHTML` for
  user content; the two JSON-LD snippets are app-generated constants).

## Data protection

- Agent/property contact details are server-side selections (no password fields ever leave
  the DB layer).
- **Public property visibility**: public list, compare, detail API and detail page reads restrict
  status to `ACTIVE`, `SOLD` and `RENTED`. `PENDING`, `INACTIVE` and `REJECTED` listings are never
  returned. Public responses omit `reviewNote` and nested/top-level `source`
  (`src/lib/services/public-property.ts`). Agent contact fields and the LPEPH badge are only exposed
  while verification is active; reports route only to admins. Project detail requires `ACTIVE` and
  draft blog/news metadata is never returned.
- Personal features (saves, alerts, searches) are strictly ownership-scoped: PATCH/DELETE
  verify `userId` before mutation.
- Archive boundary: MEMBER chats stay in the account and are deleted locally after retention; only INVESTOR and AGENT chats move to encrypted R2 archive. Agency AGENT chats use the agency id as archive owner, personal chats use the user id; restore requires admin or matching owner scope, checksum verification and an audit row. Personal account-deletion fulfilment removes only personal archives. The daily retention job expires old ACTIVE archives by deleting the R2 object first and then marking the row `EXPIRED`; storage failure keeps it ACTIVE for retry.
  Insights are consent-gated and off by default (`WEB_ANALYTICS` / anonymous cookie choice), session
  replay is public-route only with masking, Vercel Speed Insights drops events without consent or
  on private routes and stops sending after withdrawal, AI events send metadata unless
  `AI_CONTENT_DIAGNOSTICS` is active and never capture admin chats, and the PostHog token stays
  empty until the consent flow is verified; contact form data is stored solely to respond to
  enquiries.

## Platform hardening

- Secrets in `.env` only; `.env.example` documents every variable without real values.
- Client/server split: the AI provider runtime (`src/lib/ai/runtime.ts`) and the automation
  engine are imported exclusively in server code — no AI capabilities or API keys ship to the browser.
- **AI provider credentials**: static provider keys in Setting `aiProviderConfig` and dynamic
  provider keys in `AiCustomProvider.encryptedApiKey` are AES-256-GCM encrypted at rest
  (`src/lib/ai/providers/secret-box.ts`, `PROVIDER_KEY_ENCRYPTION_SECRET`). Admin APIs return only
  masked previews; write/remove routes require `requireAdminFresh()`. Gateway tokens are read only
  by the gateway adapter and never by wire adapters or client code.
- Rate limiting: duplicate-inquiry throttling, TomTom proxy per-IP limiting and public map feed
  throttling (`/api/map/traffic`, `/api/map/poi`) are implemented; front the app with a reverse
  proxy (Caddy/Nginx) for production-grade distributed limits and TLS.
- **Secret handling**: admin settings mask every secret key server-side and accept masked values as
  "unchanged"; map marker/popup HTML escapes all dynamic values; AI approval payloads encrypt
  `secretArgs` at rest and return masked payloads only.
- **Payment verification**: Stripe fulfils only `payment_status === "paid"` sessions with matching
  order gateway, amount and currency; iPay88 binds `Status` into the HMAC signature, requires exact
  success, amount/currency/merchant/ref checks and a strict requery match before fulfilment.
- **Audit logging** — admin mutations and agent runs write `AUDIT` rows (`SystemLog`) with
  actor, action and metadata.
- Security headers/TLS are delegated to the reverse proxy (Caddy config in this environment);
  enable HSTS + CSP at the edge in production.

## Reporting

Security issues: contact `hello@propertyzentra.my`. Please include reproduction steps; we respond
within 5 business days.
