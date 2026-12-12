import { db } from "@/lib/core/db";

/**
 * Global per-resource on/off state, controlled from the Admin Console
 * (Admin Console -> System -> API Keys -> API Resources).
 *
 * Persisted as a single Setting row (key: "api_disabled_resources", CSV of
 * disabled resource names). The central gate checks it on every /api/v1
 * request; a short in-memory TTL avoids a DB read per request while keeping
 * admin toggles near-instant.
 */

const SETTING_KEY = "api_disabled_resources";
const CACHE_TTL_MS = 5_000;

let cache: { at: number; disabled: string[] } = { at: 0, disabled: [] };

export async function getDisabledResources(): Promise<string[]> {
  const now = Date.now();
  if (now - cache.at < CACHE_TTL_MS) return cache.disabled;

  try {
    const row = await db.setting.findUnique({ where: { key: SETTING_KEY } });
    const disabled = (row?.value ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    cache = { at: now, disabled };
    return disabled;
  } catch {
    return cache.disabled;
  }
}

export async function isResourceDisabled(resource: string): Promise<boolean> {
  return (await getDisabledResources()).includes(resource);
}

/** Enable or disable a resource. Returns the updated disabled list. */
export async function setResourceEnabled(resource: string, enabled: boolean): Promise<string[]> {
  const current = await getDisabledResources();
  const next = enabled
    ? current.filter((r) => r !== resource)
    : Array.from(new Set([...current, resource]));

  const value = next.join(",");
  await db.setting.upsert({
    where: { key: SETTING_KEY },
    create: { key: SETTING_KEY, value, group: "api", label: "Disabled API resources" },
    update: { value },
  });

  cache = { at: Date.now(), disabled: next };
  return next;
}
