/**
 * [INPUT]: depends on ensureFeatureSettings(), Setting rows, collectSystemStatus() and the settings editor
 * [OUTPUT]: renders /admin/settings with an inline alert for failing/misconfigured system gates above the redacted settings editor
 * [POS]: admin settings page; shows gate blockers from the central status report without exposing secret values
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { ensureFeatureSettings } from "@/lib/settings/default-settings";
import { BLOCKED_SETTING_KEYS, isSecretSettingKey, redactSettingValue } from "@/lib/settings/settings-validation";
import { SettingsEditor } from "./_components/settings-editor";
import { collectSystemStatus } from "@/lib/core/pipeline-status";
import { Alert, AlertDescription } from "@/components/ui/alert";

export const metadata: Metadata = {
  title: "Settings",
  description: "Platform-wide settings: AI provider, automation, identity, listing rules, data and maps.",
};
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  await ensureFeatureSettings();
  const [settings, system] = await Promise.all([
    db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] }),
    collectSystemStatus(),
  ]);
  const blockers = system.components.filter((item) => item.status === "failing" || item.status === "misconfigured");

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

  return (
    <>
      {blockers.length > 0 && (
        <div className="mb-4">
          <Alert variant="destructive">
            <AlertDescription className="text-sm">
              <strong>System gate problem:</strong>{" "}
              {blockers.slice(0, 4).map((item) => `${item.label} — ${item.message}`).join("; ")}
              {blockers.length > 4 ? ` (+${blockers.length - 4} more on AI Overview)` : ""}
            </AlertDescription>
          </Alert>
        </div>
      )}
      <SettingsEditor initialItems={items} />
    </>
  );
}
