/**
 * [INPUT]: depends on real Better Auth endpoints, Prisma DB and LOCAL_APP_URL
 * [OUTPUT]: provides app origin, shared or signed-in session cookies, per-file client IP and app-fetch routing helpers
 * [POS]: local test support; connects test files to the one server started by run-local-flows
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export type LocalApp = {
  origin: string;
  cookie: string;
};

const TEST_EMAIL = "workflow-test@gmail.com";
const TEST_PASSWORD = "WorkflowTest2026!";

const TEST_CLIENT_IP =
  (process.env.LOCAL_TEST_CLIENT_IP ?? "").trim() || `198.51.100.${Math.floor(Math.random() * 200) + 1}`;

export function testClientIp(): string {
  return TEST_CLIENT_IP;
}

function nodeFetch(): typeof fetch {
  const saved = (globalThis as { __nodeFetch?: typeof fetch }).__nodeFetch;
  return saved ?? fetch;
}

export function appOrigin(): string {
  const origin = (process.env.LOCAL_APP_URL ?? "").trim();
  if (!origin) throw new Error("LOCAL_APP_URL is missing; run tests through bun run test:local");
  return origin;
}

export type SignUpInput = {
  name: string;
  email: string;
  password: string;
  phone?: string;
  newsletter?: boolean;
  origin?: string;
};

export async function signUpWithPassword(
  input: SignUpInput
): Promise<{ userId: string; cookie: string }> {
  const origin = input.origin ?? appOrigin();
  const response = await nodeFetch()(`${origin}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, "X-Forwarded-For": TEST_CLIENT_IP },
    body: JSON.stringify({
      name: input.name,
      email: input.email,
      password: input.password,
      ...(input.phone ? { phone: input.phone } : {}),
      ...(input.newsletter !== undefined ? { newsletter: input.newsletter } : {}),
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`sign-up failed for ${input.email}: ${response.status} ${text}`);
  let body: { user?: { id?: string } } = {};
  try {
    body = JSON.parse(text) as { user?: { id?: string } };
  } catch {
    // Response body is not needed beyond user id.
  }
  const cookie = (response.headers.getSetCookie?.() ?? []).find((value) => value.startsWith("better-auth.session_token"));
  return { userId: body.user?.id ?? "", cookie: cookie?.split(";")[0] ?? "" };
}

async function ensureTestUser(): Promise<void> {
  const { db } = await import("@/lib/core/db");
  const existing = await db.user.findUnique({ where: { email: TEST_EMAIL }, select: { id: true } });
  if (existing) {
    await db.user.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
    return;
  }
  await signUpWithPassword({ name: "Workflow Test", email: TEST_EMAIL, password: TEST_PASSWORD });
}

export async function signInWithPassword(email: string, password: string): Promise<string> {
  const response = await nodeFetch()(`${appOrigin()}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: appOrigin(), "X-Forwarded-For": TEST_CLIENT_IP },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new Error(`sign-in failed for ${email}: ${response.status} ${await response.text()}`);
  const cookie = (response.headers.getSetCookie?.() ?? []).find((value) => value.startsWith("better-auth.session_token"));
  if (!cookie) throw new Error(`no session cookie for ${email}`);
  return cookie.split(";")[0];
}

export async function connectLocalApp(): Promise<LocalApp> {
  const sharedCookie = (process.env.LOCAL_TEST_COOKIE ?? "").trim();
  if (sharedCookie) return { origin: appOrigin(), cookie: sharedCookie };
  await ensureTestUser();
  return { origin: appOrigin(), cookie: await signInWithPassword(TEST_EMAIL, TEST_PASSWORD) };
}

export function anonymousFetch(): typeof fetch {
  return nodeFetch();
}

let originalFetch: typeof fetch | null = null;
let originalWindowFetch: typeof fetch | null = null;

function nodeRequestInit(init?: RequestInit): RequestInit | undefined {
  if (!init) return init;
  const nodeAbortSignal = (globalThis as { __nodeAbortSignal?: typeof AbortSignal }).__nodeAbortSignal;
  const signal = init.signal && nodeAbortSignal && init.signal instanceof nodeAbortSignal ? init.signal : undefined;
  const { signal: _signal, ...rest } = init;
  return { ...rest, ...(signal ? { signal } : {}) };
}

/** Route relative fetches from rendered client components to the one local app. */
export function installAppFetch(app: LocalApp): void {
  if (!originalFetch) originalFetch = nodeFetch();
  const wrapper = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const url = new URL(raw, app.origin);
    const nodeInit = nodeRequestInit(init);
    if (url.origin !== new URL(app.origin).origin) return originalFetch!(input as RequestInfo, nodeInit);
    const headers = new Headers(nodeInit?.headers ?? {});
    if (!headers.has("Cookie")) headers.set("Cookie", app.cookie);
    if (!headers.has("Origin")) headers.set("Origin", new URL(app.origin).origin);
    if (nodeInit?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    return originalFetch!(url.href, { ...nodeInit, headers });
  }) as typeof fetch;
  globalThis.fetch = wrapper;
  const win = (globalThis as { window?: { fetch: typeof fetch } }).window;
  if (win && win.fetch !== wrapper) {
    originalWindowFetch = win.fetch;
    win.fetch = wrapper;
  }
}

export function restoreAppFetch(): void {
  if (originalFetch) globalThis.fetch = originalFetch;
  const win = (globalThis as { window?: { fetch: typeof fetch } }).window;
  if (win && originalWindowFetch) win.fetch = originalWindowFetch;
  originalFetch = null;
  originalWindowFetch = null;
}
