/**
 * [INPUT]: requireActiveUser guard and buildDataExport service from @/features/data-rights
 * [OUTPUT]: GET /api/account/data-export — one member's own data as a JSON attachment
 * [POS]: read boundary of member PDPA self-service; session identity is the only owner selector
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { buildDataExport } from "@/features/data-rights";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const snapshot = await buildDataExport(user);
    if (!snapshot) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    await auditLog({ source: "api", action: "account.data_exported", message: "Member data export generated.", meta: { userId: user.id } });
    return new NextResponse(JSON.stringify(snapshot, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="propertyzentra-data-export-${user.id}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not generate your data export." }, { status: 500 });
  }
}
