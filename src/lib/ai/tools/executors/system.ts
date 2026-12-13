/** System tools — platform settings, files, logs, API platform and data management. */
import { db } from "@/lib/core/db";
import { slugify } from "@/lib/property/server/listing-fields";
import path from "path";
import { readdir, stat } from "fs/promises";
import { BLOCKED_SETTING_KEYS, auditSettingValue, isSecretSettingKey, validateSettingValue } from "@/lib/settings/settings-validation";
import { saveSettings } from "@/lib/services/settings";
import { createDatabaseBackup } from "@/lib/services/backup";
import { DEMO_MANIFEST_SETTING_KEY } from "@/lib/services/demo-data-manifest";
import { PROVIDER_CONFIG_KEY } from "@/lib/ai/provider-config";
import { MATRIX_SETTING_KEY } from "@/lib/ai/permission-catalog";
import { SETTINGS_SECTIONS, pageLabel } from "@/lib/ai/page-links";
import { AI_SETTING_KEYS } from "@/lib/ai/providers";
import { API_SCOPE_CATALOG } from "@/lib/api/registry";
import { createApiKey, revokeApiKey } from "@/lib/services/api-keys";
import { setResourceEnabled } from "@/lib/api/resource-state";
import { UPLOADS_DIR, encodeWebpLikeClient, saveWebpUpload } from "@/lib/media/media";
import { WEBP_PIPELINE, formatBytes } from "@/lib/media/media-rules";
import { formatDate, malaysiaIsoDate } from "@/lib/core/format";
import { DAILY_BONUS_KEY } from "@/lib/payments/credits";
import { AI_INCIDENT_SETTING_KEY } from "@/lib/ai/ai-incident";
import { NEW_MATCH_QUEUE_KEY } from "@/lib/services/new-match-queue";
import type { Prisma } from "@prisma/client";
import { argText, argNumber, argFlag, auditAi, codeLabel, countText, limitArg, preflightPassed, rejectUnknownArgs, whenText } from "./shared";
import type { ExecutorMap, ToolContext, ToolResult } from "./types";

/** Keys the assistant may never write, even with approval */
const AI_WRITE_BLOCKED_SETTING_KEYS = new Set<string>([
  MATRIX_SETTING_KEY, // the AI must not change its own permission rules
  PROVIDER_CONFIG_KEY,
  ...AI_SETTING_KEYS, // aiProvider, aiApiKey, aiBaseUrl, aiModel, aiNetworkAccess, aiModelsCache, aiCustomFlavor
  "api_disabled_resources", // owned by api_resource_toggle (V4) — keeps its own matrix decision meaningful
  DAILY_BONUS_KEY, // owned by daily_bonus_set (Y3), validated per member
  AI_INCIDENT_SETTING_KEY, // the AI-outage record, written by the engine only
  NEW_MATCH_QUEUE_KEY, // listings waiting for new-match notifications, written by the platform only
]);

/** Rows kept by the platform itself (not settings a person edits): hidden from settings_read. */
const PLATFORM_ONLY_SETTING_KEYS = new Set<string>([DAILY_BONUS_KEY, AI_INCIDENT_SETTING_KEY, NEW_MATCH_QUEUE_KEY]);

/** Settings page "General" + "Data & maps" text keys — the O2 site configuration tool. */
const SITE_CONFIG_KEYS = ["siteName", "tagline", "contactEmail", "contactPhone", "officeAddress", "footerNote", "currency", "dataDisclaimer", "heroImage", "heroImageSecondary"];

/** An API key by id, display prefix or exact name (a name shared by several active keys must be told apart by prefix). */
async function findApiKey(ref: string) {
  const select = { id: true, name: true, prefix: true, revokedAt: true, owner: { select: { email: true } } } as const;
  const direct = await db.apiKey.findFirst({ where: { OR: [{ id: ref }, { prefix: ref }, { prefix: ref.replace(/…$/, "") }] }, select });
  if (direct) return direct;
  const named = (await db.apiKey.findMany({ where: { name: ref }, orderBy: { createdAt: "desc" }, select })).sort((a, b) => Number(Boolean(a.revokedAt)) - Number(Boolean(b.revokedAt)));
  const active = named.filter((key) => !key.revokedAt);
  if (active.length > 1) throw new Error(`${active.length} active API keys are named "${ref}" (${active.map((key) => `${key.prefix}… of ${key.owner.email}`).join(", ")}) — say which one by its prefix`);
  if (named[0]) return named[0];
  throw new Error(`No API key with the id, prefix or name "${ref}" — list the keys (API platform) to find it by name or owner`);
}

/** One setting through the same service as PUT /api/admin/settings (known key, validators, audit). */
async function writeOneSetting(key: string, raw: unknown, ctx: ToolContext): Promise<ToolResult> {
  if (typeof raw === "object" && raw !== null) throw new Error("value must be a string, number or boolean");
  if (ctx.dryRun) {
    // the same checks saveSettings runs before it writes
    const stored = await db.setting.findUnique({ where: { key }, select: { value: true } });
    if (!stored) throw new Error(`Unknown setting "${key}"`);
    if (BLOCKED_SETTING_KEYS.has(key)) throw new Error(`"${key}" is managed in ${SETTINGS_SECTIONS.aiProvider}`);
    const violation = validateSettingValue(key, raw === null ? "" : String(raw));
    if (violation) throw new Error(violation);
    return preflightPassed({ target: { label: `Setting ${key}`, href: "/admin/settings" }, before: { key, value: auditSettingValue(key, stored.value) } });
  }
  const { saved, previous } = await saveSettings([{ key, value: raw }], { name: ctx.userName, via: "ai_chat" });
  const shown = auditSettingValue(key, saved[0].value);
  return {
    summary: `Setting "${key}" updated to "${shown.slice(0, 60)}"${isSecretSettingKey(key) ? " (secret — shown masked)" : ""}; previous value "${auditSettingValue(key, previous[key]).slice(0, 40)}".`,
    link: "/admin/settings",
  };
}

const LOG_LEVELS = ["INFO", "WARN", "ERROR", "AUDIT"];

const LOG_CSV_MAX_ROWS = 10_000; // keep in sync with CSV_MAX_ROWS in src/app/api/admin/logs/route.ts

/** Reject non-https, local and IP-literal hosts (basic SSRF guard) */
function assertPublicHttps(u: string): void {
  let parsed: URL;
  try {
    parsed = new URL(u);
  } catch {
    throw new Error("url must be a valid https URL");
  }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:") throw new Error("Only https image URLs are accepted");
  if (host === "localhost" || /\.(localhost|local|internal)$/.test(host) || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.startsWith("[")) {
    throw new Error("Use a public https image URL (local hosts and IP addresses are not allowed)");
  }
}

/** Download an image with a hard byte cap and content-type allowlist */
async function fetchImageCapped(url: string, maxBytes: number): Promise<{ bytes: Buffer; contentType: string }> {
  assertPublicHttps(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(url, { redirect: "follow", signal: controller.signal, headers: { "User-Agent": "PropertyZentra-Media/1.0" } });
    assertPublicHttps(res.url || url);
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!WEBP_PIPELINE.acceptedMimes.includes(contentType)) {
      throw new Error(`Unsupported content type "${contentType || "unknown"}". Accepted: ${WEBP_PIPELINE.acceptedMimes.join(", ")}`);
    }
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error(`Source image is ${formatBytes(declared)} — larger than the ${formatBytes(maxBytes)} input limit`);
    }
    if (!res.body) throw new Error("Download returned no data");
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`Source image exceeds the ${formatBytes(maxBytes)} input limit`);
      }
      chunks.push(value);
    }
    if (total === 0) throw new Error("The downloaded file is empty");
    return { bytes: Buffer.concat(chunks), contentType };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") throw new Error("Download timed out after 20 seconds");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const systemExecutors: ExecutorMap = {
  async logs_read(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const level = argText(args, "level");
    const logs = await db.systemLog.findMany({
      where: level && LOG_LEVELS.includes(level) ? { level } : undefined,
      orderBy: { createdAt: "desc" },
      take: Math.min(20, argNumber(args, "limit") ?? 10),
      select: { level: true, source: true, message: true, createdAt: true },
    });
    return {
      summary: logs.length ? `Last ${logs.length} log entr(ies): ${logs.slice(0, 5).map((l) => `[${l.level}] ${l.source}: ${l.message.slice(0, 80)}`).join(" | ")}.` : "No logs.",
      table: { columns: ["Level", "Source", "Message", "When"], rows: logs.map((l) => [codeLabel(l.level), l.source, l.message.slice(0, 100), whenText(l.createdAt)]) },
      link: "/admin/logs",
    };
  },

  async api_platform_read(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    rejectUnknownArgs(args, ["query", "status", "limit"]);
    const query = argText(args, "query");
    const status = (argText(args, "status") ?? "active").toLowerCase();
    if (!["active", "revoked", "all"].includes(status)) throw new Error("status must be active, revoked or all");
    const keyWhere: Prisma.ApiKeyWhereInput = {
      ...(status === "active" ? { revokedAt: null } : status === "revoked" ? { revokedAt: { not: null } } : {}),
      // by key name, prefix or the owner's name / email
      ...(query ? { OR: [{ name: { contains: query } }, { prefix: { contains: query } }, { owner: { OR: [{ name: { contains: query } }, { email: { contains: query } }] } }] } : {}),
    };
    const [activeKeys, subs, reqs24h, total, keys] = await Promise.all([
      db.apiKey.count({ where: { revokedAt: null } }),
      db.apiSubscription.count({ where: { status: "ACTIVE" } }),
      db.apiRequestLog.count({ where: { createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }),
      db.apiKey.count({ where: keyWhere }),
      db.apiKey.findMany({
        where: keyWhere,
        orderBy: { createdAt: "desc" },
        take: limitArg(args, 15, 50),
        select: { id: true, name: true, prefix: true, ownerType: true, revokedAt: true, lastUsedAt: true, createdAt: true, owner: { select: { name: true, email: true } } },
      }),
    ]);
    const keyStatus = (key: { revokedAt: Date | null }) => (key.revokedAt ? `revoked ${formatDate(key.revokedAt)}` : "active");
    return {
      summary: `API platform: ${activeKeys} active key(s), ${subs} active subscription(s), ${reqs24h} request(s) in the last 24h. Keys (${status}${query ? `, matching "${query}"` : ""}, newest first): ${countText(keys.length, total, "key(s)")}${keys.length ? `.\n${keys.map((k, i) => `${i + 1}. "${k.name}" ${k.prefix}… — owner ${k.owner.name || k.owner.email} <${k.owner.email}> (${k.ownerType}), ${keyStatus(k)}, created ${formatDate(k.createdAt)}, last used ${k.lastUsedAt ? whenText(k.lastUsedAt) : "never"} · id ${k.id}`).join("\n")}` : "."}`,
      table: keys.length ? { columns: ["Name", "Prefix", "Owner", "Status", "Last used"], rows: keys.map((k) => [k.name, k.prefix, k.owner.email, keyStatus(k), k.lastUsedAt ? whenText(k.lastUsedAt) : "never"]) } : undefined,
      link: "/admin/api-keys",
    };
  },

  async settings_read(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const rows = await db.setting.findMany({ orderBy: [{ group: "asc" }, { key: "asc" }], select: { key: true, value: true, group: true } });
    // site configuration first (siteName, tagline, contact …), then every other non-secret key
    const visible = rows.filter((r) => !isSecretSettingKey(r.key) && !/key|secret|token|cache|matrix|manifest/i.test(r.key) && r.key !== DEMO_MANIFEST_SETTING_KEY && r.key !== PROVIDER_CONFIG_KEY && !PLATFORM_ONLY_SETTING_KEYS.has(r.key));
    visible.sort((a, b) => Number(SITE_CONFIG_KEYS.includes(b.key)) - Number(SITE_CONFIG_KEYS.includes(a.key)));
    const hidden = rows.length - visible.length;
    return {
      summary: `${rows.length} setting(s); ${visible.length} non-secret value(s) shown (${hidden} secret or internal hidden). Site configuration and other settings: ${visible.map((r) => `${r.key}=${JSON.stringify(r.value.length > 80 ? `${r.value.slice(0, 79)}…` : r.value)}`).join("; ")}.`,
      table: { columns: ["Setting", "Group", "Value"], rows: visible.map((r) => [r.key, r.group, r.value.slice(0, 60)]) },
      link: "/admin/settings",
    };
  },
  async setting_update(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const key = argText(args, "key");
    if (!key || args.value === undefined) throw new Error("key and value are required");
    // O2 covers the site configuration keys only; every other key is a feature flag / setting (O3, settings_write)
    if (!SITE_CONFIG_KEYS.includes(key)) throw new Error(`Setting "${key}" is not site configuration — editable here: ${SITE_CONFIG_KEYS.join(", ")}. Other settings and feature flags are changed with "Change setting / feature flag".`);
    return writeOneSetting(key, args.value, ctx);
  },

  // ---- Writes: settings / AI provider ----
  async settings_write(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const key = argText(args, "key");
    if (!key) throw new Error("key is required");
    if (args.value === undefined) throw new Error("value is required (use an empty string to clear a setting)");
    if (AI_WRITE_BLOCKED_SETTING_KEYS.has(key)) {
      throw new Error(
        key === MATRIX_SETTING_KEY
          ? `The AI permission matrix can only be changed by an administrator in ${SETTINGS_SECTIONS.aiPermissions}.`
          : key === "api_disabled_resources"
            ? `v1 API resources are switched on and off with "Enable / disable v1 resource" (${pageLabel("/admin/api-keys")}).`
            : key === DAILY_BONUS_KEY
              ? `A member's extra daily AI messages are given with "Give extra daily AI messages" (${pageLabel("/admin/users")}).`
              : key === AI_INCIDENT_SETTING_KEY || key === NEW_MATCH_QUEUE_KEY
                ? `"${key}" is kept by the platform itself and cannot be changed.`
                : `"${key}" is managed in ${SETTINGS_SECTIONS.aiProvider} ("Change AI provider / model / key").`,
      );
    }
    return writeOneSetting(key, args.value, ctx);
  },

  // ---- Files ----
  async media_list(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    type MediaFile = { name: string; size: number; mtime: Date };
    let names: string[] = [];
    try {
      names = await readdir(UPLOADS_DIR);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    const all = (
      await Promise.all(
        names.filter((fileName) => !fileName.startsWith(".")).map(async (fileName): Promise<MediaFile | null> => {
          const fileStat = await stat(path.join(UPLOADS_DIR, fileName));
          return fileStat.isFile() ? { name: fileName, size: fileStat.size, mtime: fileStat.mtime } : null;
        }),
      )
    ).filter((f): f is MediaFile => f !== null);
    all.sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    const files = all.slice(0, 30);
    return {
      summary: files.length
        ? `${all.length} uploaded file(s); newest ${files.length}: ${files.slice(0, 8).map((f) => `/uploads/${f.name} (${formatBytes(f.size)})`).join(", ")}.`
        : "No uploaded media yet.",
      table: files.length
        ? { columns: ["File", "URL", "Size", "Modified"], rows: files.map((f) => [f.name, `/uploads/${f.name}`, formatBytes(f.size), whenText(f.mtime)]) }
        : undefined,
      images: files.filter((f) => /\.(webp|png|jpe?g|gif|avif)$/i.test(f.name)).slice(0, 6).map((f) => ({ url: `/uploads/${f.name}`, alt: f.name })),
    };
  },

  async media_upload(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const url = argText(args, "url");
    if (!url || !url.startsWith("https://")) throw new Error("url (an https:// image URL) is required");
    assertPublicHttps(url);
    if (ctx.dryRun) return preflightPassed({ target: { label: `Image from ${url}`, href: "/admin/settings" } });
    const source = await fetchImageCapped(url, WEBP_PIPELINE.maxInputBytes);
    // same pipeline as the admin hero upload (done in the browser there), here with sharp
    const out = await encodeWebpLikeClient(source.bytes);
    const base = slugify(argText(args, "name") ?? path.basename(new URL(url).pathname).replace(/\.[^.]+$/, "")).slice(0, 40) || "image";
    // same size / WebP checks and storage as the upload routes
    const publicPath = await saveWebpUpload(out.bytes, `ai-${base}-${Date.now()}.webp`, "The converted image");
    await auditAi(ctx, "media_upload", `Image uploaded via AI assistant: ${publicPath}`, {
      url: publicPath,
      bytes: out.bytes.length,
      sourceUrl: url,
      sourceType: source.contentType,
      sourceBytes: source.bytes.length,
      width: out.width,
      height: out.height,
    });
    return {
      summary: `Image saved as ${publicPath} (${out.width}×${out.height} WebP, ${formatBytes(out.bytes.length)}; source ${formatBytes(source.bytes.length)} ${source.contentType}).`,
      data: { kind: "summary", item: { url: publicPath, bytes: out.bytes.length, width: out.width, height: out.height } },
      images: [{ url: publicPath, alt: base }],
    };
  },

  // ---- Logs ----
  async logs_export(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const level = argText(args, "level")?.toUpperCase();
    if (level && !LOG_LEVELS.includes(level)) throw new Error(`level must be one of ${LOG_LEVELS.join(", ")}`);
    const days = Math.min(365, Math.max(1, Math.round(argNumber(args, "days") ?? 7)));
    const count = await db.systemLog.count({ where: { ...(level ? { level } : {}), createdAt: { gte: new Date(Date.now() - days * 86_400_000) } } });
    // date = the Malaysia date of the export: the route names the file system-logs-<date>.csv, like the download chip
    const query = new URLSearchParams({ format: "csv", days: String(days), ...(level ? { level } : {}), date: malaysiaIsoDate(new Date()) });
    const href = `/api/admin/logs?${query.toString()}`;
    return {
      summary: `${count} log row(s) match (${level ?? "all levels"}, last ${days} day(s))${count > LOG_CSV_MAX_ROWS ? ` — the CSV is capped at the newest ${LOG_CSV_MAX_ROWS.toLocaleString("en-MY")}` : ""}. Admin-only CSV download (sign-in required; the download is recorded in the audit log): ${href}`,
      link: href,
    };
  },

  // ---- API platform ----
  async api_key_create(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    // same rules as POST /api/admin/api-keys (src/lib/services/api-keys.ts)
    if (ctx.dryRun) {
      const ownerEmail = argText(args, "ownerEmail")?.toLowerCase();
      const owner = ownerEmail ? await db.user.findUnique({ where: { email: ownerEmail }, select: { role: true } }) : null;
      if (!owner) throw new Error(`No account with the email "${ownerEmail ?? ""}"`);
      return preflightPassed({ target: { label: `API key for ${ownerEmail}`, href: "/admin/api-keys" } });
    }
    const { key, ownerEmail, ownerType, plaintext } = await createApiKey(args, { id: ctx.userId, name: ctx.userName, via: "ai_chat" });
    return {
      // the plaintext never goes into the summary (LLM / logs / notifications) — only into the result card
      summary: `API key "${key.name}" (${key.prefix}…) created for ${ownerEmail} (${ownerType}, scopes ${key.scopes}). The full key is shown ONCE in the result card — copy it now; it is not stored and cannot be retrieved again.`,
      data: { kind: "summary", item: { id: key.id, name: key.name, prefix: key.prefix, scopes: key.scopes, owner: ownerEmail, key: plaintext } },
      secrets: [plaintext],
      link: "/admin/api-keys",
    };
  },

  async api_key_revoke(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const ref = argText(args, "id") ?? argText(args, "name");
    if (!ref) throw new Error("id (key id, prefix or exact key name) is required");
    const target = await findApiKey(ref);
    if (ctx.dryRun) {
      return preflightPassed({ target: { label: `API key "${target.name}" (${target.prefix}…, ${target.owner.email})`, href: "/admin/api-keys" }, before: { revoked: target.revokedAt ? "yes" : "no" } });
    }
    const { key, alreadyRevoked } = await revokeApiKey(target.id, { id: ctx.userId, name: ctx.userName, via: "ai_chat" });
    if (alreadyRevoked) {
      return { summary: `API key "${key.name}" (${key.prefix}) was already revoked on ${formatDate(key.revokedAt)}.`, link: "/admin/api-keys" };
    }
    return { summary: `API key "${key.name}" (${key.prefix}) revoked — it is rejected from the next request.`, link: "/admin/api-keys" };
  },
  async api_resource_toggle(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    const resource = argText(args, "resource") ?? "";
    if (!API_SCOPE_CATALOG.some((r) => r.resource === resource)) {
      throw new Error(`Unknown resource "${resource}". Known: ${API_SCOPE_CATALOG.map((r) => r.resource).join(", ")}.`);
    }
    const enabled = argFlag(args, "enabled");
    if (enabled === undefined) throw new Error("enabled must be a boolean.");
    if (ctx.dryRun) return preflightPassed({ target: { label: `/api/v1/${resource}`, href: "/admin/api-keys" } });
    const disabled = await setResourceEnabled(resource, enabled);
    await auditAi(ctx, "api_resource_toggle", `API resource "${resource}" ${enabled ? "enabled" : "disabled"}`, { resource, enabled, disabledResources: disabled });
    return {
      summary: `/api/v1/${resource} ${enabled ? "enabled" : "disabled"} for all keys (takes effect within 5 s). Disabled now: ${disabled.join(", ") || "none"}.`,
      link: "/admin/api-keys",
    };
  },

  // ---- Data ----
  async db_backup(_args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Admin access required");
    if (ctx.dryRun) return preflightPassed({ target: { label: "Database backup" } });
    const { path: target, bytes: size } = await createDatabaseBackup();
    await auditAi(ctx, "db_backup", `Database backup created: ${path.basename(target)} (${formatBytes(size)})`, { path: target, bytes: size });
    return { summary: `Database backup written to ${target} (${formatBytes(size)}) on the server. It is not web-accessible; copy it off the server to keep it.` };
  },
};
