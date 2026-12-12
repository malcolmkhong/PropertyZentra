import { NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { db } from "@/lib/core/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const table = (db as unknown as { aiDataConsent?: any }).aiDataConsent;
  if (!table) return NextResponse.json({ consents: [], note: "Consent table is not available yet" });
  try {
    const consents = await table.findMany({ orderBy: { grantedAt: "desc" }, take: 200 });
    return NextResponse.json({ consents });
  } catch {
    return NextResponse.json({ consents: [], note: "Consent table is not available yet" });
  }
}
