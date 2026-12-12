/**
 * Minimal read-only tier resolver (no full Tier Management backend in this task).
 * Tier labels come from Settings — never hardcoded in the UI:
 *   tierAssignments: { "<userId>": "<tier label>" }
 *   tierDefaults:    { "USER": "<tier>", "AGENT": "<tier>" }
 * Admin has no tier. No assignment + no default → no badge.
 */
import { db } from "@/lib/core/db";
import { ensureFeatureSettings } from "@/lib/settings/default-settings";
import { emptyTierInfo, type TierCatalog, type TierInfo } from "../types";

const ASSIGNMENTS_KEY = "tierAssignments";
const DEFAULTS_KEY = "tierDefaults";
const CATALOG_KEY = "tierCatalog";

function parseMap(value: string | undefined): Record<string, string> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === "string" && val.trim()) out[key] = val.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export async function resolveTierBadge(userId: string, role: "USER" | "AGENT" | "ADMIN"): Promise<string | null> {
  if (role === "ADMIN") return null;
  await ensureFeatureSettings();
  const rows = await db.setting.findMany({
    where: { key: { in: [ASSIGNMENTS_KEY, DEFAULTS_KEY, CATALOG_KEY] } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const assignments = parseMap(byKey.get(ASSIGNMENTS_KEY));
  const defaults = parseMap(byKey.get(DEFAULTS_KEY));
  return assignments[userId] ?? defaults[role] ?? null;
}

/** Benefits and next step of a tier, read from the settings catalog (no hardcoded tier data). */
export async function resolveTierInfo(userId: string, role: "USER" | "AGENT" | "ADMIN"): Promise<TierInfo | null> {
  if (role === "ADMIN") return null;
  await ensureFeatureSettings();
  const rows = await db.setting.findMany({
    where: { key: { in: [ASSIGNMENTS_KEY, DEFAULTS_KEY, CATALOG_KEY] } },
    select: { key: true, value: true },
  });
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const label = parseMap(byKey.get(ASSIGNMENTS_KEY))[userId] ?? parseMap(byKey.get(DEFAULTS_KEY))[role];
  if (!label) return null;
  let catalog: TierCatalog = { USER: {}, AGENT: {} };
  try {
    catalog = (JSON.parse(byKey.get(CATALOG_KEY) || "{}") as TierCatalog) ?? catalog;
  } catch {
    // fall back to an empty catalog; the tier label is still valid
  }
  const entry = (catalog[role] ?? {})[label];
  if (!entry) return emptyTierInfo(label);
  return {
    label: entry.label || label,
    summary: entry.summary || "",
    benefits: Array.isArray(entry.benefits) ? entry.benefits.filter((item) => typeof item === "string") : [],
    next: entry.next,
    nextHow: entry.nextHow,
  };
}
