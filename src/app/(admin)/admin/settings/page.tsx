import type { Metadata } from "next";
import { db } from "@/lib/db";
import { ensureFeatureSettings } from "@/lib/default-settings";
import { maskApiKey } from "@/lib/ai/provider-config";
import { SettingsEditor } from "./_components/settings-editor";

export const metadata: Metadata = {
  title: "Settings",
  description: "Platform-wide settings: AI provider, automation, identity, listing rules, data and maps.",
};
export const dynamic = "force-dynamic";

/** Rows the AI provider section owns exclusively — never handed to the editor */
const AI_MANAGED_KEYS = new Set(["aiProviderConfig"]);

export default async function AdminSettingsPage() {
  await ensureFeatureSettings();
  const settings = await db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] });

  const items = settings
    .filter((s) => !AI_MANAGED_KEYS.has(s.key))
    .map((s) => ({
      key: s.key,
      // secrets are masked server-side; the AI section fetches its own config
      value: s.key === "aiApiKey" ? maskApiKey(s.value) : s.value,
      group: s.group,
      label: s.label,
      updatedAt: s.updatedAt.toISOString(),
    }));

  return <SettingsEditor initialItems={items} />;
}
