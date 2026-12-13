export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { startScheduler } = await import("@/lib/automation/scheduler");
    startScheduler();
  } catch (e) {
    console.error("PropertyZentra scheduler failed to start:", e);
  }
}
