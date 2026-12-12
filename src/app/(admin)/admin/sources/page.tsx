import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { SourcesManager } from "./_components/sources-manager";

export const metadata: Metadata = {
  title: "Research Sources",
  description: "Manage research sources, access levels and collection health.",
};
export const dynamic = "force-dynamic";

export default async function AdminSourcesPage() {
  const sources = await db.researchSource.findMany({ orderBy: { name: "asc" } });

  const items = sources.map((source) => ({
    name: source.name,
    type: source.type,
    url: source.url,
    feedUrl: source.feedUrl,
    method: source.method,
    accessLevel: source.accessLevel,
    status: source.status,
    notes: source.notes,
    reliability: source.reliability,
    recordsCollected: source.recordsCollected,
    lastCheckedAt: source.lastCheckedAt ? source.lastCheckedAt.toISOString() : null,
    lastSyncAt: source.lastSyncAt ? source.lastSyncAt.toISOString() : null,
    createdAt: source.createdAt.toISOString(),
  }));

  return <SourcesManager initialItems={items} />;
}
