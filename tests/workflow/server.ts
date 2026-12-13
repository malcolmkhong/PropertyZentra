/**
 * Boots the REAL Next.js dev server for workflow tests and signs in over the
 * REAL Better Auth endpoint. No mocked handlers, no fake request contexts:
 * the component talks to the running app over HTTP, and the app talks to Neon.
 */
import { spawn as nodeSpawn } from "node:child_process";

export type TestServer = {
  origin: string;
  cookie: string;
  stop: () => Promise<void>;
};

const TEST_EMAIL = "workflow-test@propertyzentra.test";
const TEST_PASSWORD = "WorkflowTest2026!";

/** Node's fetch and AbortSignal, not happy-dom's browser-like ones. */
function nodeFetch(): typeof fetch {
  const saved = (globalThis as { __nodeFetch?: typeof fetch }).__nodeFetch;
  return saved ?? fetch;
}

function nodeTimeout(ms: number): AbortSignal {
  const saved = (globalThis as { __nodeAbortSignal?: typeof AbortSignal }).__nodeAbortSignal;
  const Signal = saved ?? AbortSignal;
  return Signal.timeout(ms);
}

async function waitForServer(origin: string, timeoutMs = 180_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await nodeFetch()(`${origin}/api/auth/ok`, { signal: nodeTimeout(5000) });
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`dev server did not start at ${origin}`);
}

/** Create the workflow test account with a real credential account row. */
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

/** Sign in with the real credential endpoint and return the session cookie. */
async function signIn(origin: string): Promise<string> {
  await ensureTestUser();
  const response = await nodeFetch()(`${origin}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: TEST_EMAIL, password: TEST_PASSWORD }),
  });
  if (!response.ok) throw new Error(`sign-in failed: ${response.status} ${await response.text()}`);
  const setCookie = response.headers.getSetCookie?.() ?? [];
  const session = setCookie.find((cookie) => cookie.startsWith("better-auth.session_token="));
  if (!session) throw new Error(`no session cookie in ${JSON.stringify(setCookie.map((c) => c.split("=")[0]))}`);
  return session.split(";")[0];
}

/** Kill the whole process tree (the shell wrapper plus Next's node child). */
function killTree(child: ReturnType<typeof nodeSpawn>): void {
  if (!child.pid) return;
  if (process.platform === "win32") {
    try {
      nodeSpawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      child.kill();
    }
  } else {
    child.kill("SIGTERM");
  }
}

/**
 * Next.js holds one `.next/dev` lock per project, so any other dev server
 * makes the test server fail to start (and the test then talks to the stale
 * one). Free the lock and the port before the harness starts its own server.
 */
async function freePort(port: number): Promise<void> {
  if (process.platform !== "win32") return;
  const listing = await new Promise<string>((resolve) => {
    const proc = nodeSpawn("netstat", ["-ano"], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    proc.stdout?.on("data", (chunk) => (out += String(chunk)));
    proc.on("close", () => resolve(out));
  });
  const pids = new Set<string>();
  for (const line of listing.split(/\r?\n/)) {
    if (!line.includes(`:${port}`)) continue;
    const match = line.trim().split(/\s+/).pop();
    if (match && /^\d+$/.test(match)) pids.add(match);
  }
  // the lock holder: any other `next dev` of this project
  const processes = await new Promise<string>((resolve) => {
    const proc = nodeSpawn(
      "powershell",
      ["-NoProfile", "-Command", "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress"],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    let out = "";
    proc.stdout?.on("data", (chunk) => (out += String(chunk)));
    proc.on("close", () => resolve(out));
  });
  try {
    const parsed = JSON.parse(processes || "[]") as { ProcessId?: number; CommandLine?: string }[];
    for (const entry of Array.isArray(parsed) ? parsed : []) {
      const command = entry.CommandLine ?? "";
      if (!command.includes("next") || !command.includes("dev")) continue;
      if (command.includes(`-p ${port}`)) continue;
      if (entry.ProcessId) pids.add(String(entry.ProcessId));
    }
  } catch {
    // no process list: the port cleanup below still runs
  }
  for (const pid of pids) {
    nodeSpawn("taskkill", ["/pid", pid, "/T", "/F"], { stdio: "ignore" });
  }
  if (pids.size > 0) await new Promise((resolve) => setTimeout(resolve, 1000));
}

/** Start the real dev server on a free port and sign in as the demo member. */
export async function startTestServer(port = 3210): Promise<TestServer> {
  const origin = `http://localhost:${port}`;
  await freePort(port);
  const child = nodeSpawn("bunx", ["next", "dev", "-p", String(port)], {
    cwd: process.cwd(),
    stdio: "ignore",
    env: { ...process.env, NODE_ENV: "development" },
    shell: true,
  });
  await waitForServer(origin);
  const cookie = await signIn(origin);
  return {
    origin,
    cookie,
    stop: async () => {
      killTree(child);
      await new Promise((resolve) => setTimeout(resolve, 500));
    },
  };
}

/**
 * Point the component's fetch at the running server with the signed-in cookie.
 * Everything else (routing, guards, Prisma, Neon) is the real application.
 */
export function installServerFetch(server: TestServer): void {
  const original = nodeFetch();
  (globalThis as { __workflowOriginalFetch?: typeof fetch }).__workflowOriginalFetch = original;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const url = new URL(raw, "http://localhost:3000");
    // Only rewrite relative app URLs. Absolute localhost URLs already name
    // their target test server; rewriting them can send a request to another
    // suite's stopped server when Bun runs files in parallel.
    if (url.port !== "3000") return original(input as RequestInfo, init);
    const headers = new Headers(init?.headers ?? {});
    // a caller-provided cookie wins: tests may act as another account
    if (!headers.has("Cookie")) headers.set("Cookie", server.cookie);
    if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const response = await original(`${server.origin}${url.pathname}${url.search}`, { ...init, headers });
    if (process.env.WORKFLOW_DEBUG) {
      console.log(`[workflow] ${init?.method ?? "GET"} ${url.pathname} -> ${response.status} ${await response.clone().text()}`);
    }
    return response;
  }) as typeof fetch;
}

const savedFetch = (globalThis as { __workflowOriginalFetch?: typeof fetch }).__workflowOriginalFetch;

/** Restore the process fetch after a workflow test suite stops its server. */
export function restoreServerFetch(): void {
  if (savedFetch) globalThis.fetch = savedFetch;
}

/** Fetch WITHOUT the session cookie: used to prove the guards refuse anonymous callers. */
export function anonymousFetch(): typeof fetch {
  return nodeFetch();
}
