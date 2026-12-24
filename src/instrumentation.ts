export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    // PostHog Logs: emit and move on (batched in the background); flush only when the process winds down.
    const { postHogLog, shutdownPostHogLogs } = await import("@/lib/posthog-logs");
    postHogLog("info", "Server instrumentation registered", { runtime: "nodejs" });
    process.once("beforeExit", () => {
      void shutdownPostHogLogs();
    });
  } catch {
    // Log export must never stop the app from booting.
  }
  try {
    const { startScheduler } = await import("@/lib/automation/scheduler");
    startScheduler();
  } catch (e) {
    console.error("PropertyZentra scheduler failed to start:", e);
  }
}
