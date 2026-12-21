/**
 * [INPUT]: depends on runMemoryGoldenEvals from src/features/memory/evals and db from src/lib/core/db
 * [OUTPUT]: writes the golden memory eval report JSON to stdout, stores the summary Setting when all checks run, and exits non-zero on failure
 * [POS]: explicit local eval entry point outside Next.js; never runs automatically and never starts a cron or scheduler
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { db } from "../src/lib/core/db";
import { runMemoryGoldenEvals } from "../src/features/memory/evals";

try {
  const report = await runMemoryGoldenEvals({ writeReport: true });
  console.log(JSON.stringify(report, null, 2));
  if (report.failed > 0) process.exitCode = 1;
} finally {
  await db.$disconnect();
}
