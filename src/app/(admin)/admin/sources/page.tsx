import type { Metadata } from "next";
import { db } from "@/lib/db";
import { SourcesManager } from "./_components/sources-manager";

export const metadata: Metadata = {
  title: "Research Sources",
  description: "Manage research sources, access levels and collection health.",
};
export const dynamic = "force-dynamic";

export default async function AdminSourcesPage() {
  const sources = await db.researchSource.findMany({ orderBy: { name: "asc" } });

  const items = sources.map((s) => ({
    name: s.name,
    type: s.type,
    url: s.url,
    method: s.method,
    accessLevel: s.accessLevel,
    status: s.status,
    notes: s.notes,
    reliability: s.reliability,
    recordsCollected: s.recordsCollected,
    lastCheckedAt: s.lastCheckedAt ? s.lastCheckedAt.toISOString() : null,
    lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
  }));

  return <SourcesManager initialItems={items} />;
}
