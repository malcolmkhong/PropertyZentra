/**
 * [INPUT]: depends on one local app server, tests/flows files and local runtime env
 * [OUTPUT]: runs each user-flow test file in its own process and returns its exit code
 * [POS]: local pass-gate runner; prevents duplicate dev servers and global fetch leaks
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { startLocalAppServer } from "./app-server";
import { startLpephBisFixture } from "./lpeph-bis-fixture";

function listFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return listFiles(path);
    return /\.flow\.test\.tsx?$/.test(name) ? [path.replaceAll("\\", "/")] : [];
  });
}

const requested = process.argv.slice(2);
const files = requested.length ? requested : listFiles("tests/flows").sort();
if (files.length === 0) throw new Error("No local flow tests found");

const lpephFixture = await startLpephBisFixture();
const previousBisUrl = process.env.LPEPH_BIS_BASE_URL;
process.env.LPEPH_BIS_BASE_URL = `${lpephFixture.origin}/search`;
const server = await startLocalAppServer();
let failed = false;

try {
  for (const file of files) {
    console.log(`\n=== ${file} ===`);
    const child = Bun.spawn([process.execPath, "test", "--timeout", "60000", file], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        LOCAL_APP_URL: server.origin,
        BETTER_AUTH_URL: server.origin,
        NEXT_PUBLIC_APP_URL: server.origin,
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
  if (previousBisUrl === undefined) delete process.env.LPEPH_BIS_BASE_URL;
  else process.env.LPEPH_BIS_BASE_URL = previousBisUrl;
}

if (failed) process.exit(1);
console.log("\nAll requested local tests passed.");
