/**
 * Research source writes — the single place for the create / update rules of research sources.
 * Used by /api/admin/sources (POST), /api/admin/sources/[id] (PATCH) and the AI assistant's
 * source_write tool. Deleting stays a human-only action in the route.
 *
 *   name         unique (renaming checks for a clash)
 *   url          https:// · feedUrl "" or https://
 *   type         GOVERNMENT | PORTAL | BANK | NEWS
 *   method       RSS | API | CRAWL | MANUAL
 *   accessLevel  PUBLIC | LICENSED | RESTRICTED
 *   status       ACTIVE | INACTIVE | BLOCKED
 *   reliability  0–100 (default 95)
 */
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { ServiceError, actorMeta, parseChoice, parseNumberInRange, type ServiceActor } from "./service-utils";
import { textOrNull } from "@/lib/property/server/listing-fields";

export const SOURCE_TYPES = ["GOVERNMENT", "PORTAL", "BANK", "NEWS"] as const;
export const SOURCE_METHODS = ["RSS", "API", "CRAWL", "MANUAL"] as const;
export const SOURCE_ACCESS_LEVELS = ["PUBLIC", "LICENSED", "RESTRICTED"] as const;
export const SOURCE_STATUSES = ["ACTIVE", "INACTIVE", "BLOCKED"] as const;
const DEFAULT_RELIABILITY = 95;

const SYNONYMS = {
  type: { GOV: "GOVERNMENT", AGENCY: "GOVERNMENT", PROPERTY_PORTAL: "PORTAL", BANKING: "BANK", MEDIA: "NEWS", NEWSPAPER: "NEWS" },
  method: { FEED: "RSS", ATOM: "RSS", SCRAPE: "CRAWL", SCRAPER: "CRAWL", SCRAPING: "CRAWL", CRAWLER: "CRAWL", HAND: "MANUAL" },
  accessLevel: { OPEN: "PUBLIC", FREE: "PUBLIC", PAID: "LICENSED", SUBSCRIPTION: "LICENSED", PRIVATE: "RESTRICTED" },
  status: { ENABLED: "ACTIVE", ON: "ACTIVE", DISABLED: "INACTIVE", OFF: "INACTIVE", PAUSED: "INACTIVE", BANNED: "BLOCKED" },
};

type Body = Record<string, unknown>;

const type = (raw: unknown) => parseChoice(raw, SOURCE_TYPES, "source type", SYNONYMS.type);
const method = (raw: unknown) => parseChoice(raw, SOURCE_METHODS, "collection method", SYNONYMS.method);
const accessLevel = (raw: unknown) => parseChoice(raw, SOURCE_ACCESS_LEVELS, "access level", SYNONYMS.accessLevel);
const status = (raw: unknown) => parseChoice(raw, SOURCE_STATUSES, "source status", SYNONYMS.status);
const reliability = (raw: unknown) => parseNumberInRange(raw, 0, 100, "reliability");

function httpsUrl(raw: unknown): string {
  const url = String(raw ?? "").trim();
  if (!url.startsWith("https://")) throw new ServiceError("URL must be a secure https URL");
  return url;
}

function feedUrl(raw: unknown): string | null {
  const url = String(raw ?? "").trim();
  if (url && !url.startsWith("https://")) throw new ServiceError("Feed URL must be empty or a secure https URL");
  return url || null;
}

async function assertNameFree(name: string): Promise<void> {
  const clash = await db.researchSource.findUnique({ where: { name }, select: { name: true } });
  if (clash) throw new ServiceError("A source with this name already exists");
}

/** POST /api/admin/sources rules. Returns the created source. */
export async function createSource(body: Body, actor: ServiceActor) {
  const name = textOrNull(body.name);
  if (!name) throw new ServiceError("Name is required");
  const url = httpsUrl(body.url);
  await assertNameFree(name);

  const source = await db.researchSource.create({
    data: {
      name,
      url,
      feedUrl: feedUrl(body.feedUrl),
      type: type(body.type) ?? "NEWS",
      method: method(body.method) ?? "RSS",
      accessLevel: accessLevel(body.accessLevel) ?? "PUBLIC",
      status: status(body.status) ?? "ACTIVE",
      notes: textOrNull(body.notes),
      reliability: reliability(body.reliability) ?? DEFAULT_RELIABILITY,
    },
  });

  await auditLog({
    source: "admin",
    action: "source_create",
    message: `Research source created: ${source.name} (${source.type}/${source.method}, ${source.accessLevel})`,
    meta: actorMeta(actor, { name: source.name }),
  });
  return source;
}

/**
 * PATCH /api/admin/sources/[name] rules — only the fields present in body change;
 * body.name different from the current name renames the source.
 */
export async function updateSource(currentName: string, body: Body, actor: ServiceActor) {
  const existing = await db.researchSource.findUnique({ where: { name: currentName } });
  if (!existing) throw new ServiceError("Source not found", 404);
  const data: { name?: string; url?: string; feedUrl?: string | null; type?: string; method?: string; accessLevel?: string; status?: string; notes?: string | null; reliability?: number } = {};

  const newName = "name" in body ? textOrNull(body.name) : null;
  if ("name" in body && !newName) throw new ServiceError("Name cannot be empty");
  if (newName && newName !== existing.name) {
    await assertNameFree(newName);
    data.name = newName;
  }
  if ("url" in body) data.url = httpsUrl(body.url);
  if ("feedUrl" in body) data.feedUrl = feedUrl(body.feedUrl);
  const choices = { type: type(body.type), method: method(body.method), accessLevel: accessLevel(body.accessLevel), status: status(body.status) };
  for (const [field, value] of Object.entries(choices)) if (value) data[field as keyof typeof choices] = value;
  if ("notes" in body) data.notes = textOrNull(body.notes);
  if ("reliability" in body) {
    const rel = reliability(body.reliability);
    if (rel === null) throw new ServiceError("reliability must be a number between 0 and 100");
    data.reliability = rel;
  }

  if (Object.keys(data).length === 0) throw new ServiceError("No supported fields to update");

  const updated = await db.researchSource.update({ where: { name: existing.name }, data });

  if (data.name) {
    await auditLog({
      source: "admin",
      action: "source_rename",
      message: `Research source renamed: ${existing.name} -> ${updated.name}`,
      meta: actorMeta(actor, { from: existing.name, to: updated.name }),
    });
  }
  if (data.status && data.status !== existing.status) {
    await auditLog({
      source: "admin",
      action: "source_status",
      message: `Research source "${updated.name}" status: ${existing.status} -> ${data.status}`,
      meta: actorMeta(actor, { name: updated.name }),
    });
  }
  const fields = Object.keys(data);
  if (fields.some((k) => k !== "status" && k !== "name")) {
    await auditLog({
      source: "admin",
      action: "source_edit",
      message: `Research source "${updated.name}" configuration updated`,
      meta: actorMeta(actor, { name: updated.name, fields }),
    });
  }
  return { item: updated, fields, renamedFrom: data.name ? existing.name : null };
}
