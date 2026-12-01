import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdminFresh } from "@/lib/session";
import { MAP_PROVIDER_IDS } from "@/lib/map-providers";
import { AI_PROVIDER_IDS } from "@/lib/ai-providers";
import { maskApiKey } from "@/lib/ai/provider-config";

export const dynamic = "force-dynamic";

/** Rows managed exclusively by the AI provider section — never exposed or writable here */
const BLOCKED_SETTING_KEYS = new Set(["aiProviderConfig", "aiApiKey"]);

/** Values that must never reach the browser or the audit log in clear text */
function redactValue(key: string, value: string): string {
  if (key === "aiApiKey") return maskApiKey(value);
  return value;
}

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
    const list = Array.isArray(body.settings) ? body.settings : [];
    if (list.length === 0) {
      return NextResponse.json({ error: "settings must be a non-empty array of { key, value }" }, { status: 400 });
    }

    // Validate: every key must exist
    const known = await db.setting.findMany({ select: { key: true } });
    const knownSet = new Set(known.map((s) => s.key));
    const requested = list
      .map((s) => ({ key: String(s.key ?? "").trim(), value: s.value === undefined || s.value === null ? "" : String(s.value) }))
      .filter((s) => s.key);
    const invalid = requested.filter((s) => !knownSet.has(s.key)).map((s) => s.key);
    if (invalid.length > 0) {
      return NextResponse.json({ error: `Unknown settings keys: ${invalid.join(", ")}` }, { status: 400 });
    }
    // API keys + the provider config blob are managed by the AI provider section only
    const blocked = requested.filter((s) => BLOCKED_SETTING_KEYS.has(s.key)).map((s) => s.key);
    if (blocked.length > 0) {
      return NextResponse.json(
        { error: `${blocked.join(", ")} ${blocked.length === 1 ? "is" : "are"} managed by the AI provider section and cannot be saved here` },
        { status: 400 },
      );
    }

    // Per-key validators: keep map + AI settings inside the curated registries
    const perKeyValidators: Record<string, (v: string) => string | null> = {
      mapProvider: (v) =>
        (MAP_PROVIDER_IDS as readonly string[]).includes(v)
          ? null
          : `Invalid mapProvider "${v}". Allowed values: ${MAP_PROVIDER_IDS.join(", ")}`,
      mapProviderApiKey: (v) => (v.length <= 200 ? null : "mapProviderApiKey must be at most 200 characters"),
      mapCustomStyleUrl: (v) =>
        (v === "" || (/^https:\/\/\S+$/i.test(v) && v.length <= 500))
          ? null
          : "mapCustomStyleUrl must be empty or a https URL to a MapLibre style JSON (max 500 characters)",
      aiProvider: (v) =>
        (AI_PROVIDER_IDS as readonly string[]).includes(v)
          ? null
          : `Invalid aiProvider "${v}". Allowed values: ${AI_PROVIDER_IDS.join(", ")}`,
      aiApiKey: (v) => (v.length <= 500 ? null : "aiApiKey must be at most 500 characters"),
      aiBaseUrl: (v) =>
        (v === "" || (/^https:\/\/\S+$/i.test(v) && v.length <= 500))
          ? null
          : "aiBaseUrl must be empty or a https URL (max 500 characters)",
      aiModel: (v) => (v.length <= 200 ? null : "aiModel must be at most 200 characters"),
      aiNetworkAccess: (v) => (["true", "false"].includes(v) ? null : "aiNetworkAccess must be true or false"),
      aiCustomFlavor: (v) => (["openai", "anthropic"].includes(v) ? null : "aiCustomFlavor must be openai or anthropic"),
      aiModelsCache: (v) => {
        if (v.length > 100_000) return "aiModelsCache exceeds 100k characters";
        try {
          const parsed = JSON.parse(v || "{}") as { models?: unknown };
          if (!Array.isArray(parsed.models ?? [])) return "aiModelsCache must be JSON with a models array";
          return null;
        } catch {
          return "aiModelsCache must be valid JSON";
        }
      },
      aiPermissionMatrix: (v) => {
        if (v.length > 20_000) return "aiPermissionMatrix exceeds 20k characters";
        try {
          const parsed = JSON.parse(v || "{}") as Record<string, unknown>;
          for (const [k, val] of Object.entries(parsed)) {
            if (val !== "ALLOWED" && val !== "APPROVAL" && val !== "FORBIDDEN") {
              return `aiPermissionMatrix has invalid decision "${String(val)}" for ${k}`;
            }
          }
          return null;
        } catch {
          return "aiPermissionMatrix must be valid JSON";
        }
      },
      creditsUsdToMyrRate: (v) => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 && n < 100 ? null : "creditsUsdToMyrRate must be a positive number below 100";
      },
      creditsWelcomeGrantSen: (v) => {
        const n = Number(v);
        return Number.isInteger(n) && n >= 0 && n <= 100_000_000 ? null : "creditsWelcomeGrantSen must be a non-negative integer (sen)";
      },
      creditsExemptRoles: (v) => (/^[A-Z_,\s]*$/.test(v) ? null : "creditsExemptRoles must be a comma-separated list of roles (ADMIN, AGENT, USER)"),
      creditsPackagesSen: (v) => {
        if (v.trim() === "") return null;
        for (const pair of v.split(",")) {
          const parts = pair.trim().split(":");
          if (parts.length !== 2 || !Number.isInteger(Number(parts[0])) || !Number.isInteger(Number(parts[1]))) {
            return "creditsPackagesSen must be comma-separated creditsSen:priceSen integer pairs";
          }
        }
        return null;
      },
    };
    for (const item of requested) {
      const violation = perKeyValidators[item.key]?.(item.value);
      if (violation) {
        return NextResponse.json({ error: violation }, { status: 400 });
      }
    }

    // Upsert each (update value; create branch kept defensively with a generic group)
    for (const item of requested) {
      await db.setting.upsert({
        where: { key: item.key },
        update: { value: item.value },
        create: { key: item.key, value: item.value, group: "general", label: item.key },
      });
    }

    await db.systemLog.create({
      data: {
        level: "AUDIT", source: "admin", action: "settings_update",
        message: `Settings updated: ${requested.map((s) => s.key).join(", ")}`,
        meta: JSON.stringify({
          keys: requested.map((s) => s.key),
          // secrets and credential-like values are redacted from the audit log
          values: Object.fromEntries(requested.map((s) => [s.key, redactValue(s.key, s.value)])),
          by: user.name,
        }),
      },
    });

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
    console.error("PUT /api/admin/settings", e);
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
