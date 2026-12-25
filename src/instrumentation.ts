/**
 * [INPUT]: depends on the scheduler gate and a dynamic import of the in-process scheduler
 * [OUTPUT]: exports register(), the Next.js server startup hook
 * [POS]: Node-runtime startup boundary; starts the self-hosted scheduler only outside Vercel and non-production runtimes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { shouldStartInProcessScheduler } from "@/lib/automation/scheduler-gate";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (!shouldStartInProcessScheduler()) return;
  try {
    const { startScheduler } = await import("@/lib/automation/scheduler");
    startScheduler();
  } catch (e) {
    console.error("PropertyZentra scheduler failed to start:", e);
  }
}
