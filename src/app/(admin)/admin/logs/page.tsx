import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { LogsViewer } from "./_components/logs-viewer";

export const metadata: Metadata = {
  title: "System Logs",
  description: "Inspect agent runs, scheduler activity, API events and admin audit trail.",
};
export const dynamic = "force-dynamic";

export default async function AdminLogsPage() {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [items, total, failed24h, blocked24h, nonActiveAccounts, lastSignInEvent] = await Promise.all([
    db.systemLog.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    db.systemLog.count(),
    db.systemLog.count({ where: { source: "auth", action: "signin.failed", createdAt: { gte: since24h } } }),
    db.systemLog.count({ where: { source: "auth", action: "signin.blocked", createdAt: { gte: since24h } } }),
    db.user.count({ where: { status: { not: "ACTIVE" } } }),
    db.systemLog.findFirst({ where: { source: "auth", action: { startsWith: "signin." } }, orderBy: { createdAt: "desc" } }),
  ]);

  const rows = items.map((log) => ({
    id: log.id,
    level: log.level,
    source: log.source,
    action: log.action,
    message: log.message,
    meta: log.meta,
    createdAt: log.createdAt.toISOString(),
  }));

  const security = {
    failed24h,
    blocked24h,
    nonActiveAccounts,
    lastEventAt: lastSignInEvent?.createdAt.toISOString() ?? null,
    lastEventMessage: lastSignInEvent?.message ?? null,
  };

  return <LogsViewer initialItems={rows} initialTotal={total} security={security} />;
}
