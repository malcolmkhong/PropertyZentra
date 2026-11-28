import type { Metadata } from "next";
import { db } from "@/lib/db";
import { SettingsEditor } from "./_components/settings-editor";

export const metadata: Metadata = {
  title: "Settings",
  description: "Platform-wide settings: identity, AI approvals, listing rules and data disclosures.",
};
export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const settings = await db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] });

  const items = settings.map((s) => ({
    key: s.key,
    value: s.value,
    group: s.group,
    label: s.label,
    updatedAt: s.updatedAt.toISOString(),
  }));

  return <SettingsEditor initialItems={items} />;
}
