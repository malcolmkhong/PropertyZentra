import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

/** Cloudflare Worker Cron calls this route with Bearer CRON_SECRET. */
export async function POST(req: NextRequest) {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const store = (db as unknown as { aiJobLedger?: any }).aiJobLedger;
  if (!store) return NextResponse.json({ ok: true, ran: 0, note: "job ledger unavailable" });
  const claimed = await store.findMany({
    where: { status: "PENDING", runAfter: { lte: new Date() } },
    orderBy: { runAfter: "asc" },
    take: 20,
  });
  // Real job handlers land with each feature. This endpoint only claims due work safely.
  return NextResponse.json({ ok: true, claimed: claimed.length });
}
