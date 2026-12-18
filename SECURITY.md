# Security

## Authentication & RBAC

- **Better Auth** owns authentication, database sessions and credentials through the Prisma adapter.
  Passwords stay bcrypt-compatible (cost 10) and are never stored or logged in plaintext.
- **Google sign-in is primary** (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`):
  Better Auth social provider, verified Google email, trusted-provider account linking to existing
  PropertyZentra accounts. New verified emails create a normal `USER` account. Email/password sign-in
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
- **Account lifecycle hooks** — Better Auth `databaseHooks.user.create` creates default AI consent rows
  and copies Google profile images to `User.avatar`. `databaseHooks.session.create` blocks accounts
  whose status is not `ACTIVE` and writes a `signin.blocked` WARN audit row. Email sign-up and Google
  OAuth both run through Better Auth; admin user creation mirrors the credential `Account` row.
- **LPEPH verification** — signed-in agents and applicants may verify one LPEPH BIS record by choosing
  `FIRM`, `MEMBER`, or `NEGOTIATOR` and entering a registration number. The verifier stores only the
  minimal public-register snapshot (name, registration number, firm, status, expiry, photo URL);
  mobile, email, address and IC are not stored. Verification is point-in-time and expires; license or
  agency changes reset it. `requireVerifiedAgent()` guards agent writes, enquiries, leads, viewings,
  uploads, AI tools and API v1 agent keys. Negotiator photos are fetched from LPEPH only after a
  successful match and copied to R2 for stable delivery.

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
- Personal features (saves, alerts, searches) are strictly ownership-scoped: PATCH/DELETE
  verify `userId` before mutation.
- Minimal collection: name/email/phone only; PDPA-conscious — no trackers, no third-party
  analytics wired by default; contact form data is stored solely to respond to enquiries.

## Platform hardening

- Secrets in `.env` only; `.env.example` documents every variable without real values.
- Client/server split: the AI provider runtime (`src/lib/ai/runtime.ts`) and the automation
  engine are imported exclusively in server code — no AI capabilities or API keys ship to the browser.
- **AI provider credentials**: static provider keys in Setting `aiProviderConfig` and dynamic
  provider keys in `AiCustomProvider.encryptedApiKey` are AES-256-GCM encrypted at rest
  (`src/lib/ai/providers/secret-box.ts`, `PROVIDER_KEY_ENCRYPTION_SECRET`). Admin APIs return only
  masked previews; write/remove routes require `requireAdminFresh()`. Gateway tokens are read only
  by the gateway adapter and never by wire adapters or client code.
- Rate limiting: light duplicate-inquiry throttling (429) is implemented; front the app with
  a reverse proxy (Caddy/Nginx) for production-grade limits and TLS.
- **Audit logging** — admin mutations and agent runs write `AUDIT` rows (`SystemLog`) with
  actor, action and metadata.
- Security headers/TLS are delegated to the reverse proxy (Caddy config in this environment);
  enable HSTS + CSP at the edge in production.

## Reporting

Security issues: contact `hello@propertyzentra.my`. Please include reproduction steps; we respond
within 5 business days.
