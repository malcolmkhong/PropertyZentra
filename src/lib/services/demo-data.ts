/**
 * Demo data removal — deletes exactly the rows listed in the demo data
 * manifest (plus records that only exist because of them, e.g. enquiries and
 * approvals about demo listings), after taking a database backup. Human-only:
 * there is deliberately no AI tool for this.
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { createDatabaseBackup } from "@/lib/services/backup";
import {
  DEMO_MANIFEST_SETTING_KEY,
  DEMO_MODELS,
  parseDemoManifest,
  type DemoManifest,
  type DemoModel,
} from "@/lib/services/demo-data-manifest";

type CountDelegate = {
  count: (args: { where: { id: { in: string[] } } }) => Promise<number>;
  deleteMany: (args: { where: Record<string, unknown> }) => Promise<{ count: number }>;
};

/** Plain-language names for the confirmation dialog and the result */
export const DEMO_MODEL_LABELS: Record<DemoModel, string> = {
  inquiryMessage: "Enquiry messages", appointment: "Viewings", inquiry: "Enquiries", approval: "Approval requests",
  notification: "Notifications", lead: "Leads", savedProperty: "Saved listings", savedArea: "Saved areas",
  savedSearch: "Saved searches", priceAlert: "Price alerts", systemLog: "System log entries", blogPost: "Blog posts",
  newsArticle: "News entries", transaction: "Sample transactions", marketStatistic: "Sample market statistics",
  property: "Listings", project: "Projects", user: "Demo accounts (agents and users)",
};

function delegateOf(model: DemoModel): CountDelegate {
  return (db as unknown as Record<DemoModel, CountDelegate>)[model];
}

async function loadManifest(): Promise<DemoManifest | null> {
  const row = await db.setting.findUnique({ where: { key: DEMO_MANIFEST_SETTING_KEY } });
  return parseDemoManifest(row?.value);
}

export type DemoDataSummary = {
  present: boolean;
  recordedAt: string | null;
  counts: { model: DemoModel; label: string; count: number }[];
  total: number;
};

/** How many demo rows still exist, per kind. */
export async function summarizeDemoData(): Promise<DemoDataSummary> {
  const manifest = await loadManifest();
  if (!manifest) return { present: false, recordedAt: null, counts: [], total: 0 };
  const counts: DemoDataSummary["counts"] = [];
  const demoAccountIds = manifest.records.user ?? [];
  for (const model of DEMO_MODELS) {
    const ids = manifest.records[model] ?? [];
    if (ids.length === 0) continue;
    const count = model === "property"
      ? await db.property.count({ where: { OR: [{ id: { in: ids } }, { agentId: { in: demoAccountIds } }] } })
      : await delegateOf(model).count({ where: { id: { in: ids } } });
    if (count > 0) counts.push({ model, label: DEMO_MODEL_LABELS[model], count });
  }
  const total = counts.reduce((sum, c) => sum + c.count, 0);
  return { present: total > 0, recordedAt: manifest.recordedAt, counts, total };
}

/**
 * Remove all demo rows. Takes a backup first; deletes children before parents
 * in one transaction; clears the manifest; writes an AUDIT log row.
 */
export async function removeDemoData(actor: { id: string; name: string }): Promise<{ backupPath: string; deleted: { label: string; count: number }[] }> {
  const manifest = await loadManifest();
  if (!manifest) throw new Error("No demo data is recorded — there is nothing to remove.");
  const backup = await createDatabaseBackup("before-demo-removal");

  const ids = (model: DemoModel) => manifest.records[model] ?? [];
  const demoAccountIds = ids("user");
  // listings created later by demo accounts are demo content too (they would otherwise lose their agent)
  const laterDemoListings = await db.property.findMany({ where: { agentId: { in: demoAccountIds } }, select: { id: true } });
  const demoListingIds = [...new Set([...ids("property"), ...laterDemoListings.map((p) => p.id)])];
  const demoContentIds = [...demoListingIds, ...ids("project"), ...ids("blogPost"), ...ids("newsArticle")];
  // records that only exist because of demo listings / content / accounts, whoever created them
  const dependents: Partial<Record<DemoModel, Record<string, unknown>>> = {
    inquiryMessage: { inquiry: { propertyId: { in: demoListingIds } } },
    appointment: { OR: [{ propertyId: { in: demoListingIds } }, { agentId: { in: demoAccountIds } }] },
    inquiry: { propertyId: { in: demoListingIds } },
    approval: { refId: { in: demoContentIds } },
    property: { id: { in: demoListingIds } },
  };

  const results = await db.$transaction(async (tx) => {
    const out: { label: string; count: number }[] = [];
    for (const model of DEMO_MODELS) {
      const delegate = (tx as unknown as Record<DemoModel, CountDelegate>)[model];
      const byId = ids(model);
      const extra = dependents[model];
      const where = extra ? { OR: [{ id: { in: byId } }, extra] } : { id: { in: byId } };
      if (byId.length === 0 && !extra) continue;
      const { count } = await delegate.deleteMany({ where });
      if (count > 0) out.push({ label: DEMO_MODEL_LABELS[model], count });
    }
    await tx.setting.delete({ where: { key: DEMO_MANIFEST_SETTING_KEY } });
    return out;
  });

  await auditLog({
    source: "admin",
    action: "demo_data_remove",
    message: `Demo data removed by ${actor.name}: ${results.map((r) => `${r.count} ${r.label.toLowerCase()}`).join(", ") || "nothing left"}`,
    meta: { adminId: actor.id, by: actor.name, backup: backup.path, deleted: results },
  });
  return { backupPath: backup.path, deleted: results };
}
