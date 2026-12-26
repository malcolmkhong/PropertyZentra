# src/lib/auth/
> L2 | Parent: ../../../.claude/CLAUDE.md

Authentication boundaries, portal permissions, Better Auth server/client setup and visible demo credentials.

- `better.ts`: Better Auth server setup with Prisma adapter, bcrypt password hashing, Google OAuth, Dash/Sentinel plugins, suspended-session blocking and default consent creation; trusts `Fly-Client-IP` then `X-Forwarded-For` for client IP rate limiting (Fly.io and Vercel proxies).
- `client.ts`: browser Better Auth client.
- `client/`: `use-session.tsx` and `use-signout.ts` client hooks for session state and sign-out.
- `demo-accounts.ts`: single source of truth for the ADMIN, AGENT and USER credentials shown on `/login`; imported by the login form, seed and demo-account sync script.
- `google.ts`: detects whether Google OAuth environment configuration is enabled.
- `permissions.ts`: role constants, portal login methods, login landing rules and error codes shared by auth UI and server guards.
- `server/session.ts`: server session helpers, fresh-user lookup and role guards that reject suspended accounts.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
