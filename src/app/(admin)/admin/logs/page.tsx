import type { Metadata } from "next";
import { db } from "@/lib/db";
import { LogsViewer } from "./_components/logs-viewer";

export const metadata: Metadata = {
  title: "System Logs",
  description: "Inspect agent runs, scheduler activity, API events and admin audit trail.",
};
export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const [items, total] = await Promise.all([
    db.systemLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    db.systemLog.count(),
  ]);

  const rows = items.map((l) => ({
    id: l.id,
    level: l.level,
    source: l.source,
    action: l.action,
    message: l.message,
    meta: l.meta,
    createdAt: l.createdAt.toISOString(),
  }));

  return <LogsViewer initialItems={rows} initialTotal={total} />;
}
