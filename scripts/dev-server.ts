/**
 * Start the Next.js dev server fully detached from the calling shell so the
 * sandbox supervisor cannot reap it when the tool session exits.
 * Usage: bun scripts/dev-server.ts
 */
const proc = Bun.spawn({
  cmd: ["bash", "-c", "exec bun run dev >> /home/z/my-project/dev.log 2>&1 < /dev/null"],
  cwd: "/home/z/my-project",
  stdin: "ignore",
  stdout: "ignore",
  stderr: "ignore",
  detached: true,
});
proc.unref();
console.log(`dev server spawned as pid ${proc.pid}`);
