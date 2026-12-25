/**
 * [INPUT]: depends on Prisma Setting, AiProviderSelection store, audit logging and public cache invalidation
 * [OUTPUT]: validated settings save service; routes aiProvider through platform-selection and other keys through Setting
 * [POS]: settings write service; invalidates the public settings cache after saves
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * Platform settings writes — one rule for PUT /api/admin/settings and the AI settings
 * tools (settings_write, setting_update): only existing keys, never the rows owned by
 * the AI provider section, every value through the shared validators, one AUDIT row
 * with secret values masked.
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { auditLog } from "@/lib/core/audit";
import { clearTomTomKeyCache } from "@/lib/map/tomtom/server";
import { getSelectedProviderId, setSelectedProviderId } from "@/lib/ai/platform-selection";
import { BLOCKED_SETTING_KEYS, BLOCKED_SETTING_OWNERS, SECRET_SETTING_MASK, auditSettingValue, isSecretSettingKey, validateSettingValue } from "@/lib/settings/settings-validation";

/** A refused save; message is safe to show (HTTP 400). */
export class SettingsError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:settings" }); }
}

export type SettingsActor = { name: string; via?: "ai_chat" };

/** Validate and store { key, value } pairs; all-or-nothing. Returns the saved pairs and the previous values. */
export async function saveSettings(list: { key?: unknown; value?: unknown }[], actor: SettingsActor) {
  const requested = list
    .map((s) => ({ key: String(s.key ?? "").trim(), value: s.value === undefined || s.value === null ? "" : String(s.value) }))
    .filter((s) => s.key)
    // A masked secret means "unchanged": the editor never receives the real value.
    .filter((s) => !(isSecretSettingKey(s.key) && s.value === SECRET_SETTING_MASK));
  if (requested.length === 0) throw new SettingsError("settings must be a non-empty array of { key, value }");

  const selectionItems = requested.filter((s) => s.key === "aiProvider");
  const settingItems = requested.filter((s) => s.key !== "aiProvider");
  const known = settingItems.length > 0
    ? await db.setting.findMany({ where: { key: { in: settingItems.map((s) => s.key) } }, select: { key: true, value: true } })
    : [];
  const previous = new Map(known.map((s) => [s.key, s.value]));
  if (selectionItems.length > 0) previous.set("aiProvider", await getSelectedProviderId());
  const invalid = settingItems.filter((s) => !previous.has(s.key)).map((s) => s.key);
  if (invalid.length > 0) throw new SettingsError(`Unknown settings keys: ${invalid.join(", ")}`);
  // API keys + the provider config blob are managed by the AI provider section only
  const blocked = requested.filter((s) => BLOCKED_SETTING_KEYS.has(s.key)).map((s) => s.key);
  if (blocked.length > 0) throw new SettingsError(blocked.map((key) => `${key} is managed in ${BLOCKED_SETTING_OWNERS[key]}`).join("; ") + " and cannot be saved here");
  for (const item of requested) {
    const violation = validateSettingValue(item.key, item.value);
    if (violation) throw new SettingsError(violation);
  }

  for (const item of settingItems) {
    await db.setting.update({ where: { key: item.key }, data: { value: item.value } });
  }
  const selection = selectionItems.at(-1);
  if (selection) await setSelectedProviderId(selection.value);
  invalidatePublicCache(PUBLIC_CACHE_TAGS.settings);
  if (requested.some((item) => item.key === "mapProviderApiKey")) clearTomTomKeyCache();
  await auditLog({
    source: "admin",
    action: "settings_update",
    message: `Settings updated: ${requested.map((s) => s.key).join(", ")}`,
    meta: {
      keys: requested.map((s) => s.key),
      // secrets and credential-like values are redacted from the audit log
      values: Object.fromEntries(requested.map((s) => [s.key, auditSettingValue(s.key, s.value)])),
      by: actor.name,
      ...(actor.via ? { via: actor.via } : {}),
    },
  });
  return { saved: requested, previous: Object.fromEntries(requested.map((s) => [s.key, previous.get(s.key) ?? ""])) };
}
