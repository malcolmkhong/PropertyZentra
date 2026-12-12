import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { ensureFeatureSettings } from "@/lib/settings/default-settings";
import { maskApiKey } from "@/lib/ai/provider-config";
import { BLOCKED_SETTING_KEYS } from "@/lib/settings/settings-validation";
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
      // secrets are masked server-side; the AI section fetches its own config
      value: setting.key === "aiApiKey" ? maskApiKey(setting.value) : setting.value,
      group: setting.group,
      label: setting.label,
      updatedAt: setting.updatedAt.toISOString(),
    }));

  return <SettingsEditor initialItems={items} />;
}
