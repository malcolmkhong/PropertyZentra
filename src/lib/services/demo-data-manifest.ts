/**
 * Demo data manifest — the record of which rows were created as demo content,
 * so "Remove demo data" deletes exactly those rows and nothing you added.
 *
 * Kept as real platform setup (never listed): areas, banks, loan products,
 * rate records, AI copilots, workflows, research sources, settings and every
 * ADMIN account. Pure module with relative imports only: the seed script
 * (which runs outside Next.js) imports it too.
 */
import type { PrismaClient } from "@prisma/client";

export const DEMO_MANIFEST_SETTING_KEY = "demoDataManifest";

/** Words the admin types to confirm removing demo data */
export const DEMO_REMOVAL_CONFIRMATION = "REMOVE DEMO DATA";

/** Models whose demo rows are removable, in a safe deletion order (children first). */
export const DEMO_MODELS = [
  "inquiryMessage", "appointment", "inquiry", "approval", "notification", "lead",
  "savedProperty", "savedArea", "savedSearch", "priceAlert", "systemLog",
  "blogPost", "newsArticle", "transaction", "marketStatistic", "property", "project", "user",
] as const;

export type DemoModel = (typeof DEMO_MODELS)[number];

export type DemoManifest = {
  /** when the manifest was recorded */
  recordedAt: string;
  /** "seed" = written by the seed script; "backfill" = rebuilt from row ids created during the original seed run */
  source: "seed" | "backfill";
  records: Partial<Record<DemoModel, string[]>>;
};

type IdDelegate = { findMany: (args: { select: { id: true }; where?: Record<string, unknown> }) => Promise<{ id: string }[]> };

/** Time a cuid id was generated (cuid v1 embeds a base-36 millisecond timestamp after the "c"). */
export function cuidTimestamp(id: string): number {
  return parseInt(id.slice(1, 9), 36);
}

/**
 * List the demo rows currently in the database. Without a window every row of
 * the demo models counts (right after seeding); with a window only rows whose
 * id was generated inside it count (rebuilding the list for an older seed run).
 */
export async function collectDemoManifest(
  client: PrismaClient,
  source: DemoManifest["source"],
  window?: { from: number; to: number },
): Promise<DemoManifest> {
  const records: DemoManifest["records"] = {};
  for (const model of DEMO_MODELS) {
    const delegate = (client as unknown as Record<DemoModel, IdDelegate>)[model];
    const where = model === "user" ? { role: { not: "ADMIN" } } : undefined;
    const rows = await delegate.findMany({ select: { id: true }, ...(where ? { where } : {}) });
    const ids = rows
      .map((row) => row.id)
      .filter((id) => !window || (cuidTimestamp(id) >= window.from && cuidTimestamp(id) <= window.to));
    if (ids.length > 0) records[model] = ids;
  }
  return { recordedAt: new Date().toISOString(), source, records };
}

export function parseDemoManifest(raw: string | null | undefined): DemoManifest | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DemoManifest;
    return parsed && typeof parsed === "object" && parsed.records ? parsed : null;
  } catch {
    return null;
  }
}

export async function saveDemoManifest(client: PrismaClient, manifest: DemoManifest): Promise<void> {
  const value = JSON.stringify(manifest);
  await client.setting.upsert({
    where: { key: DEMO_MANIFEST_SETTING_KEY },
    update: { value },
    create: { key: DEMO_MANIFEST_SETTING_KEY, value, group: "data", label: "Demo data manifest" },
  });
}
