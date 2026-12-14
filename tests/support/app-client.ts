/**
 * [INPUT]: depends on real Better Auth endpoints, Prisma DB and LOCAL_APP_URL
 * [OUTPUT]: provides app origin, real session cookies and app-fetch routing helpers
 * [POS]: local test support; connects test files to the one server started by run-local-flows
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export type LocalApp = {
  origin: string;
  cookie: string;
};

const TEST_EMAIL = "workflow-test@propertyzentra.test";
const TEST_PASSWORD = "WorkflowTest2026!";

function nodeFetch(): typeof fetch {
  const saved = (globalThis as { __nodeFetch?: typeof fetch }).__nodeFetch;
  return saved ?? fetch;
}

export function appOrigin(): string {
  const origin = (process.env.LOCAL_APP_URL ?? "").trim();
  if (!origin) throw new Error("LOCAL_APP_URL is missing; run tests through bun run test:local");
  return origin;
}

async function ensureTestUser(): Promise<void> {
  const { db } = await import("@/lib/core/db");
  const { createUserAccount } = await import("@/lib/auth/server/user-accounts");
  const existing = await db.user.findUnique({ where: { email: TEST_EMAIL }, select: { id: true } });
  if (existing) {
    await db.user.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
    return;
  }
  await createUserAccount({ name: "Workflow Test", email: TEST_EMAIL, password: TEST_PASSWORD });
}

export async function signInWithPassword(email: string, password: string): Promise<string> {
  const response = await nodeFetch()(`${appOrigin()}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: appOrigin() },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`sign-in failed for ${email}: ${response.status} ${await response.text()}`);
  const cookie = (response.headers.getSetCookie?.() ?? []).find((value) => value.startsWith("better-auth.session_token"));
  if (!cookie) throw new Error(`no session cookie for ${email}`);
  return cookie.split(";")[0];
}

export async function connectLocalApp(): Promise<LocalApp> {
  await ensureTestUser();
  return { origin: appOrigin(), cookie: await signInWithPassword(TEST_EMAIL, TEST_PASSWORD) };
}

export function anonymousFetch(): typeof fetch {
  return nodeFetch();
}

let originalFetch: typeof fetch | null = null;

/** Route relative fetches from rendered client components to the one local app. */
export function installAppFetch(app: LocalApp): void {
  if (!originalFetch) originalFetch = nodeFetch();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const url = new URL(raw, app.origin);
    if (url.origin !== new URL(app.origin).origin) return originalFetch!(input as RequestInfo, init);
    const headers = new Headers(init?.headers ?? {});
    if (!headers.has("Cookie")) headers.set("Cookie", app.cookie);
    if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    return originalFetch!(url.href, { ...init, headers });
  }) as typeof fetch;
}

export function restoreAppFetch(): void {
  if (originalFetch) globalThis.fetch = originalFetch;
  originalFetch = null;
}
