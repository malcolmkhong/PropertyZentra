import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const LEVELS = ["INFO", "WARN", "ERROR", "AUDIT"];

// GET /api/admin/logs?level=&source=&actionPrefix=&q=&page=&pageSize=
export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(sp.get("pageSize")) || 50));
    const level = sp.get("level") || "";
    const source = (sp.get("source") || "").trim();
    const actionPrefix = (sp.get("actionPrefix") || "").trim();
    const q = (sp.get("q") || "").trim();

    const where: Prisma.SystemLogWhereInput = {};
    if (LEVELS.includes(level)) where.level = level;
    if (source) where.source = { contains: source };
    if (actionPrefix) where.action = { startsWith: actionPrefix };
    if (q) where.message = { contains: q };

    const [items, total] = await Promise.all([
      db.systemLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      db.systemLog.count({ where }),
    ]);

    return NextResponse.json({ items, total, page, pageSize });
  } catch (e) {
    console.error("GET /api/admin/logs", e);
    return NextResponse.json({ error: "Failed to load system logs" }, { status: 500 });
  }
}
