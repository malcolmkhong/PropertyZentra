/**
 * [INPUT]: depends on the cron Bearer secret, ensureApprovedRecurringJobs, and runDueJobs from @/features/jobs
 * [OUTPUT]: POST /api/jobs/tick — authenticated cron trigger that enqueues daily approved jobs and runs due jobs
 * [POS]: protected Cloudflare Cron entry point; never accepts public callers
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { ensureApprovedRecurringJobs, runDueJobs } from "@/features/jobs";

export const dynamic = "force-dynamic";

/** Cloudflare Worker Cron calls this route with Bearer CRON_SECRET. */
export async function POST(req: NextRequest) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const enqueued = await ensureApprovedRecurringJobs();
    const result = await runDueJobs();
    return NextResponse.json({ ok: true, enqueued, ...result });
  } catch (error) {
    console.error("POST /api/jobs/tick", error);
    return NextResponse.json({ error: "Job tick failed" }, { status: 500 });
  }
}
