# Security

## Authentication & RBAC

- **NextAuth v4** credentials flow with **JWT sessions** (`next-auth.session-token`,
  HttpOnly). Passwords hashed with **bcrypt (cost 10)** — never stored or logged in plaintext.
- **Optional Google sign-in** (off unless `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set;
  `src/lib/auth-google.ts`): no database adapter — only **verified** Google emails are accepted,
  matched to an existing account by email or used to create a `USER` account (random, unusable
  password hash). Suspension and portal rules match the password login (`/login/continue`).
- Roles: `USER` | `AGENT` | `ADMIN`, embedded in the JWT (`token.role`) and exposed on the
  session. 
- **Route guards** — `(account)` layout redirects unauthenticated users to
  `/login?callbackUrl=…`; `(admin)` layout additionally requires `ADMIN` (USER/AGENT are
  redirected to `/account`). Verified in E2E: a USER session hitting `/admin/*` lands on `/account`.
- **API guards** — every user-feature endpoint calls `requireAnyUser()`; every admin endpoint
  calls `requireAdmin()` and returns 401/403 JSON before any data access.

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
- Rate limiting: light duplicate-inquiry throttling (429) is implemented; front the app with
  a reverse proxy (Caddy/Nginx) for production-grade limits and TLS.
- **Audit logging** — admin mutations and agent runs write `AUDIT` rows (`SystemLog`) with
  actor, action and metadata.
- Security headers/TLS are delegated to the gateway (Caddy config in this environment);
  enable HSTS + CSP at the edge in production.

## Reporting

Security issues: contact `hello@rumahiq.my`. Please include reproduction steps; we respond
within 5 business days.
