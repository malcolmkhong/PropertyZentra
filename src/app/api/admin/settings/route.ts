/**
 * [INPUT]: depends on admin session, settings service (saveSettings), blocked settings keys and central serviceErrorBody
 * [OUTPUT]: GET/PUT /api/admin/settings with redacted values and central validation error body
 * [POS]: admin settings HTTP boundary; validation and blocking live in settings-validation.ts and services/settings.ts
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { BLOCKED_SETTING_KEYS, redactSettingValue as redactValue } from "@/lib/settings/settings-validation";
import { saveSettings } from "@/lib/services/settings";


export const dynamic = "force-dynamic";


// GET /api/admin/settings — all settings grouped (secrets masked, provider config excluded)
export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const rows = await db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] });
    const visible = rows.filter((r) => !BLOCKED_SETTING_KEYS.has(r.key));
    const groups: Record<string, { key: string; value: string; label: string | null; updatedAt: string }[]> = {};
    for (const row of visible) {
      (groups[row.group] ??= []).push({
        key: row.key,
        value: redactValue(row.key, row.value),
        label: row.label,
        updatedAt: row.updatedAt.toISOString(),
      });
    }
    return NextResponse.json({ groups, total: visible.length, items: visible.map((s) => ({ ...s, value: redactValue(s.key, s.value) })) });
  } catch (e) {
    console.error("GET /api/admin/settings", e);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

// PUT /api/admin/settings — { settings: [{ key, value }] } — validate keys exist, upsert each
export async function PUT(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json()) as { settings?: { key?: unknown; value?: unknown }[] };
    // rules (known keys, blocked keys, validators, audit) in src/lib/services/settings.ts
    await saveSettings(Array.isArray(body.settings) ? body.settings : [], { name: user.name });

    const rows = await db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }] });
    const items = rows
      .filter((s) => !BLOCKED_SETTING_KEYS.has(s.key))
      .map((s) => ({
        key: s.key,
        value: redactValue(s.key, s.value),
        group: s.group,
        label: s.label,
        updatedAt: s.updatedAt.toISOString(),
      }));

    return NextResponse.json({ ok: true, items });
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PUT /api/admin/settings", e);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
