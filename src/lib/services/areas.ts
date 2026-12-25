/**
 * [INPUT]: depends on Prisma Area, audit logging and public cache invalidation
 * [OUTPUT]: area validation, create and update services
 * [POS]: area write service; invalidates the public areas cache after mutations
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * Coverage areas — create / update rules shared by POST /api/admin/areas, PATCH
 * /api/admin/areas/[id] and the AI area tools. Name, state, city, description and the
 * coordinates are required and cannot be blanked; a second area with the same name in the
 * same state (ignoring case) is refused; optional fields and amenity lists clear with null / "".
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { amenityColumns, intOrNull, numberOrNull, slugify, textOrNull, uniqueAreaSlug } from "@/lib/property/server/listing-fields";
import { ServiceError } from "./service-utils";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class AreaError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:listings" }); }
}

export type AreaActor = { id?: string; name: string; via?: "ai_chat" };

/** Fields an area create / edit accepts (amenity lists replace the whole list). */
export const AREA_FIELDS = [
  "name", "slug", "state", "city", "district", "postcode", "description", "latitude", "longitude", "image",
  "medianPrice", "medianPsf", "avgRentPsf", "rentalYield", "yoyGrowth", "volume12m",
  "transit", "education", "shopping", "healthcare", "groceries", "parks",
] as const;

type Body = Record<string, unknown>;

const has = (body: Body, key: string) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
const actorMeta = (actor: AreaActor) => ({ ...(actor.id ? { adminId: actor.id } : {}), by: actor.name, ...(actor.via ? { via: actor.via } : {}) });
const label = (k: string) => `${k[0].toUpperCase()}${k.slice(1)}`;

/** Refuse a second area with the same name in the same state (case-insensitive). */
async function assertNoDuplicate(name: string, state: string, exceptId?: string): Promise<void> {
  const areas = await db.area.findMany({ select: { id: true, name: true, state: true, slug: true } });
  const dup = areas.find((a) => a.id !== exceptId && a.name.trim().toLowerCase() === name.toLowerCase() && a.state.trim().toLowerCase() === state.toLowerCase());
  if (dup) throw new AreaError(`Area "${dup.name}" (${dup.state}) already exists (slug ${dup.slug}) — edit that area instead`, 409);
}

type OptionalAreaFields = {
  medianPrice?: number | null; medianPsf?: number | null; avgRentPsf?: number | null; rentalYield?: number | null; yoyGrowth?: number | null;
  volume12m?: number | null; district?: string | null; postcode?: string | null; image?: string | null;
};

/** Optional columns (all of them on create, the passed ones on update): null / "" clears. */
function optionalFields(body: Body, mode: "create" | "update"): OptionalAreaFields {
  const data: OptionalAreaFields = {};
  const wanted = (k: string) => mode === "create" || has(body, k);
  for (const k of ["medianPrice", "medianPsf", "avgRentPsf", "rentalYield", "yoyGrowth"] as const) if (wanted(k)) data[k] = numberOrNull(body[k]);
  if (wanted("volume12m")) data.volume12m = intOrNull(body.volume12m);
  for (const k of ["district", "postcode", "image"] as const) if (wanted(k)) data[k] = textOrNull(body[k]);
  return data;
}

/** POST rules, checked without writing (also the AI preflight). */
export async function checkAreaInput(body: Body) {
  const name = textOrNull(body.name);
  const state = textOrNull(body.state);
  const city = textOrNull(body.city);
  const description = textOrNull(body.description);
  const latitude = numberOrNull(body.latitude);
  const longitude = numberOrNull(body.longitude);
  const missing = [
    !name && "name", !state && "state", !city && "city", !description && "description",
    latitude === null && "latitude", longitude === null && "longitude",
  ].filter(Boolean) as string[];
  if (missing.length > 0) throw new AreaError(`Missing required fields: ${missing.join(", ")}`);
  await assertNoDuplicate(name!, state!);
  return { name: name!, state: state!, city: city!, description: description!, latitude: latitude!, longitude: longitude! };
}

export async function createArea(body: Body, actor: AreaActor) {
  const required = await checkAreaInput(body);
  const created = await db.area.create({
    data: {
      ...required,
      ...optionalFields(body, "create"),
      slug: await uniqueAreaSlug(textOrNull(body.slug) ?? required.name),
      ...amenityColumns(body, "create"),
    },
  });
  await auditLog({ source: "admin", action: "create", message: `Area created by ${actor.name}`, meta: { id: created.id, name: created.name, slug: created.slug, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.areas);
  return created;
}

/** The validated changes of an area edit; nothing is written. */
async function areaChanges(area: { id: string; name: string; state: string }, body: Body): Promise<Prisma.AreaUpdateInput> {
  const data: Prisma.AreaUpdateInput = {};
  for (const k of ["name", "state", "city", "description"] as const) {
    if (has(body, k)) {
      const v = textOrNull(body[k]);
      if (!v) throw new AreaError(`${label(k)} cannot be empty`);
      data[k] = v;
    }
  }
  if (has(body, "slug")) {
    const v = textOrNull(body.slug);
    if (!v) throw new AreaError("Slug cannot be empty");
    const slug = slugify(v);
    if (!slug) throw new AreaError("Slug must contain letters or numbers");
    const taken = await db.area.findUnique({ where: { slug }, select: { id: true } });
    if (taken && taken.id !== area.id) throw new AreaError("A different area already uses this slug", 409);
    data.slug = slug;
  }
  for (const k of ["latitude", "longitude"] as const) {
    if (has(body, k)) {
      const v = numberOrNull(body[k]);
      if (v === null) throw new AreaError(`${label(k)} must be a number`);
      data[k] = v;
    }
  }
  Object.assign(data, optionalFields(body, "update"), amenityColumns(body, "update"));
  if (Object.keys(data).length === 0) throw new AreaError("No fields to update");
  if (data.name !== undefined || data.state !== undefined) {
    await assertNoDuplicate(String(data.name ?? area.name), String(data.state ?? area.state), area.id);
  }
  return data;
}

async function findArea(id: string) {
  const area = await db.area.findUnique({ where: { id } });
  if (!area) throw new AreaError("Area not found", 404);
  return area;
}

/** Check an area edit without writing (AI preflight). Returns the area as stored. */
export async function checkAreaUpdate(id: string, body: Body) {
  const area = await findArea(id);
  await areaChanges(area, body);
  return area;
}

export async function updateArea(id: string, body: Body, actor: AreaActor) {
  const area = await findArea(id);
  const data = await areaChanges(area, body);
  const updated = await db.area.update({ where: { id }, data });
  await auditLog({ source: "admin", action: "update", message: `Area updated by ${actor.name}`, meta: { id, name: updated.name, fields: Object.keys(data), ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.areas);
  return { item: updated, fields: Object.keys(data) };
}
