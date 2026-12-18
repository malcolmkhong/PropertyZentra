/**
 * [INPUT]: depends on one local app server, tests/flows or tests/integration files and local runtime env
 * [OUTPUT]: runs each requested flow or integration test file in its own process with a shared session cookie and unique client IP, and returns its exit code
 * [POS]: shared local runner for flow and integration suites; prevents duplicate dev servers and global fetch leaks
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { startLocalAppServer } from "./app-server";
import { startLpephBisFixture } from "./lpeph-bis-fixture";
import { connectLocalApp } from "./app-client";

function listFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return listFiles(path);
    return /\.flow\.test\.tsx?$/.test(name) ? [path.replaceAll("\\", "/")] : [];
  });
}

const requested = process.argv.slice(2);
const files = requested.length ? requested : listFiles("tests/flows").sort();
if (files.length === 0) throw new Error("No local flow or integration tests found");

const lpephFixture = await startLpephBisFixture();
const previousBisUrl = process.env.LPEPH_BIS_BASE_URL;
process.env.LPEPH_BIS_BASE_URL = `${lpephFixture.origin}/search`;
const server = await startLocalAppServer();
const previousAppUrl = process.env.LOCAL_APP_URL;
process.env.LOCAL_APP_URL = server.origin;
let failed = false;

try {
  const sharedSession = await connectLocalApp();
  let fileIndex = 0;
  for (const file of files) {
    const clientIp = `198.51.100.${(fileIndex % 200) + 1}`;
    fileIndex += 1;
    console.log(`\n=== ${file} ===`);
    const child = Bun.spawn([process.execPath, "test", "--timeout", "60000", file], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        LOCAL_APP_URL: server.origin,
        BETTER_AUTH_URL: server.origin,
        NEXT_PUBLIC_APP_URL: server.origin,
        LOCAL_TEST_COOKIE: sharedSession.cookie,
        LOCAL_TEST_CLIENT_IP: clientIp,
      },
      stdout: "inherit",
      stderr: "inherit",
    });
    const code = await child.exited;
    if (code !== 0) failed = true;
  }
} finally {
  await server.stop();
  await lpephFixture.stop();
  if (previousAppUrl === undefined) delete process.env.LOCAL_APP_URL;
  else process.env.LOCAL_APP_URL = previousAppUrl;
  if (previousBisUrl === undefined) delete process.env.LPEPH_BIS_BASE_URL;
  else process.env.LPEPH_BIS_BASE_URL = previousBisUrl;
}

if (failed) process.exit(1);
console.log("\nAll requested local tests passed.");
