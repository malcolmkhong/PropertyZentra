import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { ensureFeatureSettings } from "@/lib/settings/default-settings";
import { BLOCKED_SETTING_KEYS, isSecretSettingKey, redactSettingValue } from "@/lib/settings/settings-validation";
import { SettingsEditor } from "./_components/settings-editor";

export const metadata: Metadata = {
  title: "Settings",
  description: "Platform-wide settings: AI provider, automation, identity, listing rules, data and maps.",
};
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await ensureFeatureSettings();
  const settings = await db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] });

  const items = settings
    // rows owned by their own features are never handed to the editor; the API key is shown masked
    .filter((setting) => setting.key === "aiApiKey" || !BLOCKED_SETTING_KEYS.has(setting.key))
    .map((setting) => ({
      key: setting.key,
      // Every secret is masked server-side; raw values never enter the RSC payload or DOM.
      value: isSecretSettingKey(setting.key) ? redactSettingValue(setting.key, setting.value) : setting.value,
      group: setting.group,
      label: setting.label,
      updatedAt: setting.updatedAt.toISOString(),
    }));

  return <SettingsEditor initialItems={items} />;
}
