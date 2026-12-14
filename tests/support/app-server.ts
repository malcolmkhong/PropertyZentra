/**
 * [INPUT]: depends on Node net/child_process/fs and the Next.js dev server
 * [OUTPUT]: starts one real app server for local workflow tests and stops its process tree
 * [POS]: local test support; owns server lifecycle so test files never start their own server
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";

export type LocalAppServer = {
  origin: string;
  stop: () => Promise<void>;
};

type SpawnedServer = ReturnType<typeof spawn>;

const LOG_DIR = join(process.cwd(), "test-results");
const LOG_FILE = join(LOG_DIR, "local-flow-server.log");

function findPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close(() => reject(new Error("cannot allocate test port")));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

function log(line: string): void {
  mkdirSync(LOG_DIR, { recursive: true });
  appendFileSync(LOG_FILE, `${new Date().toISOString()} ${line}\n`);
}

function tailLog(limit = 80): string {
  try {
    return readFileSync(LOG_FILE, "utf8").split(/\r?\n/).filter(Boolean).slice(-limit).join("\n");
  } catch {
    return "";
  }
}

function killServer(child: SpawnedServer): void {
  if (!child.pid) return;
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  }
}

async function waitForServer(origin: string, child: SpawnedServer, timeoutMs = 60_000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (child.exitCode !== null) {
      throw new Error(`Next dev server exited with ${child.exitCode}\n${tailLog()}`);
    }
    try {
      const response = await fetch(`${origin}/api/auth/ok`, { signal: AbortSignal.timeout(3_000) });
      if (response.ok) return;
    } catch {
      // server not ready
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Next dev server did not start at ${origin}\n${tailLog()}`);
}

export async function startLocalAppServer(): Promise<LocalAppServer> {
  const port = await findPort();
  const origin = `http://127.0.0.1:${port}`;
  log(`Starting local app server at ${origin}`);

  const child = spawn(process.execPath, ["x", "next", "dev", "-p", String(port)], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "development",
      BETTER_AUTH_URL: origin,
      NEXT_PUBLIC_APP_URL: origin,
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });

  child.stdout?.on("data", (chunk: Buffer) => log(chunk.toString("utf8").trimEnd()));
  child.stderr?.on("data", (chunk: Buffer) => log(chunk.toString("utf8").trimEnd()));

  await waitForServer(origin, child);
  return {
    origin,
    stop: async () => {
      killServer(child);
      await new Promise((resolve) => setTimeout(resolve, 500));
      log(`Stopped local app server at ${origin}`);
    },
  };
}
