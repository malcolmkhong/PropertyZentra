import { NextRequest, NextResponse } from "next/server";
import { readPagination } from "@/lib/core/pagination";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { malaysiaIsoDate } from "@/lib/core/format";
import type { Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

const LEVELS = ["INFO", "WARN", "ERROR", "AUDIT"];
const CSV_MAX_ROWS = 10_000; // keep in sync with LOG_CSV_MAX_ROWS in src/lib/ai/tools/executors/system.ts
const EXPORT_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** RFC 4180 cell + spreadsheet formula-injection guard */
function csvCell(v: unknown): string {
  const text = v instanceof Date ? v.toISOString() : v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

// GET /api/admin/logs?level=&source=&actionPrefix=&q=&page=&pageSize=
//     (+ &format=csv&days=1..365[&date=YYYY-MM-DD] → CSV attachment system-logs-<date>.csv, newest first, max 10,000 rows)
export async function GET(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const sp = req.nextUrl.searchParams;
    const { page, pageSize, skip } = readPagination(sp, { defaultPageSize: 50, maxPageSize: 200 });
    const level = sp.get("level") || "";
    const source = (sp.get("source") || "").trim();
    const actionPrefix = (sp.get("actionPrefix") || "").trim();
    const q = (sp.get("q") || "").trim();

    const where: Prisma.SystemLogWhereInput = {};
    if (LEVELS.includes(level)) where.level = level;
    if (source) where.source = { contains: source };
    if (actionPrefix) where.action = { startsWith: actionPrefix };
    if (q) where.message = { contains: q };

    if (sp.get("format") === "csv") {
      const days = Math.min(365, Math.max(1, Math.round(Number(sp.get("days")) || 7)));
      where.createdAt = { gte: new Date(Date.now() - days * 86_400_000) };
      const rows = await db.systemLog.findMany({ where, orderBy: { createdAt: "desc" }, take: CSV_MAX_ROWS });
      // file name: the Malaysia date the export was prepared (&date=, set by the AI logs_export link) or today in Malaysia
      const dateParam = sp.get("date") ?? "";
      const exportDate = EXPORT_DATE.test(dateParam) ? dateParam : malaysiaIsoDate(new Date());
      const lines = [
        ["createdAt", "level", "source", "action", "message", "meta"].map(csvCell).join(","),
        ...rows.map((r) => [r.createdAt, r.level, r.source, r.action, r.message, r.meta].map(csvCell).join(",")),
      ];
      await auditLog({ source: "admin", action: "logs_export", message: `System logs exported as CSV (${rows.length} row(s), last ${days} day(s)) by ${user.name}`, meta: {
        rows: rows.length,
        days,
        level: LEVELS.includes(level) ? level : null,
        source: source || null,
        actionPrefix: actionPrefix || null,
        q: q || null,
        by: user.name,
      } });
      return new NextResponse(`\uFEFF${lines.join("\r\n")}`, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="system-logs-${exportDate}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const [items, total] = await Promise.all([
      db.systemLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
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
