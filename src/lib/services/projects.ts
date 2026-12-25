/**
 * [INPUT]: depends on Prisma Project, audit logging and public cache invalidation
 * [OUTPUT]: project validation, create, update and moderation services
 * [POS]: project write service; invalidates the public projects cache after mutations
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * New-development projects — create, edit details and moderate (status / verified), shared by
 * /api/admin/projects(/[id]) and the AI project tools.
 *
 * - type, tenure and status take the stored code or an everyday word ("condo", "freehold") and
 *   are refused with the valid list otherwise; verified "false" means false.
 * - A second project with the same name by the same developer (ignoring case) is refused.
 * - Optional fields clear with null / "". Status and verification are a separate function
 *   (moderateProject) so publishing keeps its own permission for the AI; the admin PATCH
 *   calls both.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { ALLOWED_PROJECT_STATUS, ALLOWED_PROJECT_TYPES, ALLOWED_TENURE, CHOICE_SYNONYMS, intOrNull, numberOrNull, textOrNull, uniqueProjectSlug } from "@/lib/property/server/listing-fields";
import { ServiceError, parseChoice, parseFlag, toStringList } from "./service-utils";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class ProjectError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:listings" }); }
}

export type ProjectActor = { id?: string; name: string; via?: "ai_chat" };

/** Detail fields (create + edit); status and verified are moderation (moderateProject). */
export const PROJECT_DETAIL_FIELDS = [
  "name", "developer", "description", "type", "tenure", "areaId", "address", "completionYear", "totalUnits", "blocks", "floors",
  "maintenanceFee", "priceFrom", "medianPsf", "latitude", "longitude", "facilities", "images", "image",
] as const;
export const PROJECT_MODERATION_FIELDS = ["status", "verified"] as const;

export const PROJECT_INCLUDE = { area: { select: { name: true, slug: true } } } as const;

type Body = Record<string, unknown>;

const has = (body: Body, key: string) => Object.prototype.hasOwnProperty.call(body, key) && body[key] !== undefined;
const actorMeta = (actor: ProjectActor) => ({ ...(actor.id ? { adminId: actor.id } : {}), by: actor.name, ...(actor.via ? { via: actor.via } : {}) });

/** Run a shared parser and report its refusal as a ProjectError. */
function checked<T>(parse: () => T): T {
  try {
    return parse();
  } catch (e) {
    throw new ProjectError(e instanceof Error ? e.message : "Invalid value");
  }
}

const projectType = (v: unknown) => checked(() => parseChoice(v, ALLOWED_PROJECT_TYPES, "project type", CHOICE_SYNONYMS.propertyType));
const tenureOf = (v: unknown) => checked(() => parseChoice(v, ALLOWED_TENURE, "tenure", CHOICE_SYNONYMS.tenure));
const statusOf = (v: unknown) => checked(() => parseChoice(v, ALLOWED_PROJECT_STATUS, "status", { PUBLISHED: "ACTIVE", LIVE: "ACTIVE", UNPUBLISHED: "INACTIVE", DRAFT: "PENDING" }));
const verifiedOf = (v: unknown) => checked(() => parseFlag(v, "verified"));

/** Refuse a second project with the same name by the same developer (case-insensitive). */
async function assertNoDuplicate(name: string, developer: string, exceptId?: string): Promise<void> {
  const projects = await db.project.findMany({ select: { id: true, name: true, developer: true, slug: true } });
  const dup = projects.find((p) => p.id !== exceptId && p.name.trim().toLowerCase() === name.toLowerCase() && p.developer.trim().toLowerCase() === developer.toLowerCase());
  if (dup) throw new ProjectError(`Project "${dup.name}" by ${dup.developer} already exists (slug ${dup.slug}) — edit that project instead`, 409);
}

async function assertArea(areaId: string | null): Promise<void> {
  if (areaId && !(await db.area.findUnique({ where: { id: areaId }, select: { id: true } }))) throw new ProjectError("Area not found");
}

/** Optional detail columns (the passed ones): null / "" clears. */
function optionalDetails(body: Body): Prisma.ProjectUncheckedUpdateInput {
  const data: Prisma.ProjectUncheckedUpdateInput = {};
  for (const k of ["address", "image"] as const) if (has(body, k)) data[k] = textOrNull(body[k]);
  for (const k of ["completionYear", "totalUnits", "blocks", "floors"] as const) if (has(body, k)) data[k] = intOrNull(body[k]);
  for (const k of ["maintenanceFee", "latitude", "longitude", "medianPsf", "priceFrom"] as const) if (has(body, k)) data[k] = numberOrNull(body[k]);
  if (has(body, "facilities")) data.facilities = JSON.stringify(toStringList(body.facilities));
  if (has(body, "images")) data.images = JSON.stringify(toStringList(body.images));
  return data;
}

/** POST rules, checked without writing (also the AI preflight). */
export async function checkProjectInput(body: Body) {
  const name = textOrNull(body.name);
  const developer = textOrNull(body.developer);
  const description = textOrNull(body.description);
  const missing = [!name && "name", !developer && "developer", !description && "description"].filter(Boolean) as string[];
  if (missing.length > 0) throw new ProjectError(`Missing required fields: ${missing.join(", ")}`);
  const values = {
    name: name!, developer: developer!, description: description!,
    type: projectType(body.type) ?? "CONDOMINIUM",
    tenure: tenureOf(body.tenure) ?? "FREEHOLD",
    status: statusOf(body.status) ?? "ACTIVE",
    verified: verifiedOf(body.verified) ?? false,
    areaId: textOrNull(body.areaId),
  };
  await assertArea(values.areaId);
  await assertNoDuplicate(values.name, values.developer);
  return values;
}

export async function createProject(body: Body, actor: ProjectActor) {
  const values = await checkProjectInput(body);
  const images = toStringList(body.images);
  const created = await db.project.create({
    data: {
      ...values,
      slug: await uniqueProjectSlug(values.name),
      address: textOrNull(body.address),
      completionYear: intOrNull(body.completionYear),
      totalUnits: intOrNull(body.totalUnits),
      blocks: intOrNull(body.blocks),
      floors: intOrNull(body.floors),
      maintenanceFee: numberOrNull(body.maintenanceFee),
      facilities: JSON.stringify(toStringList(body.facilities)),
      image: textOrNull(body.image) ?? images[0] ?? null,
      images: JSON.stringify(images),
      latitude: numberOrNull(body.latitude),
      longitude: numberOrNull(body.longitude),
      medianPsf: numberOrNull(body.medianPsf),
      priceFrom: numberOrNull(body.priceFrom),
      source: "ADMIN",
    },
    include: PROJECT_INCLUDE,
  });
  await auditLog({ source: "admin", action: "create", message: `Project created by ${actor.name}`, meta: { id: created.id, name: created.name, slug: created.slug, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.projects);
  return created;
}

async function findProject(id: string) {
  const project = await db.project.findUnique({ where: { id } });
  if (!project) throw new ProjectError("Project not found", 404);
  return project;
}

/** The validated detail changes; nothing is written. */
async function detailChanges(project: { id: string; name: string; developer: string }, body: Body): Promise<Prisma.ProjectUncheckedUpdateInput> {
  if (PROJECT_MODERATION_FIELDS.some((k) => has(body, k))) throw new ProjectError("Status and verification are changed separately (publish / unpublish / verify)");
  const data: Prisma.ProjectUncheckedUpdateInput = {};
  for (const k of ["name", "developer", "description"] as const) {
    if (has(body, k)) {
      const v = textOrNull(body[k]);
      if (!v) throw new ProjectError(`${k[0].toUpperCase()}${k.slice(1)} cannot be empty`);
      data[k] = v;
    }
  }
  if (has(body, "type")) { const v = projectType(body.type); if (!v) throw new ProjectError("Project type cannot be empty"); data.type = v; }
  if (has(body, "tenure")) { const v = tenureOf(body.tenure); if (!v) throw new ProjectError("Tenure cannot be empty"); data.tenure = v; }
  if (has(body, "areaId")) { const v = textOrNull(body.areaId); await assertArea(v); data.areaId = v; }
  Object.assign(data, optionalDetails(body));
  if (Object.keys(data).length === 0) throw new ProjectError("No fields to update");
  if (data.name !== undefined || data.developer !== undefined) {
    await assertNoDuplicate(String(data.name ?? project.name), String(data.developer ?? project.developer), project.id);
  }
  return data;
}

/** Check a details edit without writing (AI preflight). Returns the project as stored. */
export async function checkProjectUpdate(id: string, body: Body) {
  const project = await findProject(id);
  await detailChanges(project, body);
  return project;
}

/** Edit a project's details (never its status or verification). */
export async function updateProjectDetails(id: string, body: Body, actor: ProjectActor) {
  const project = await findProject(id);
  const data = await detailChanges(project, body);
  const updated = await db.project.update({ where: { id }, data, include: PROJECT_INCLUDE });
  await auditLog({ source: "admin", action: "update", message: `Project updated by ${actor.name}`, meta: { id, name: updated.name, fields: Object.keys(data), ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.projects);
  return { item: updated, fields: Object.keys(data) };
}

export type ProjectModeration = { status?: unknown; verified?: unknown };

/** Check a moderation change without writing. */
export async function checkProjectModeration(id: string, input: ProjectModeration) {
  const project = await findProject(id);
  const data: { status?: string; verified?: boolean } = {};
  if (input.status !== undefined) { const v = statusOf(input.status); if (!v) throw new ProjectError(`status cannot be empty — use one of: ${ALLOWED_PROJECT_STATUS.join(", ")}`); data.status = v; }
  if (input.verified !== undefined) { const v = verifiedOf(input.verified); if (v === null) throw new ProjectError("verified must be true or false"); data.verified = v; }
  if (Object.keys(data).length === 0) throw new ProjectError("Pass status and/or verified");
  return { project, data };
}

/** Publish (ACTIVE), unpublish (INACTIVE), set PENDING, verify or unverify. */
export async function moderateProject(id: string, input: ProjectModeration, actor: ProjectActor) {
  const { project, data } = await checkProjectModeration(id, input);
  const updated = await db.project.update({ where: { id }, data, include: PROJECT_INCLUDE });
  await auditLog({ source: "admin", action: "update", message: `Project moderated by ${actor.name}`, meta: { id, name: updated.name, status: updated.status, verified: updated.verified, ...actorMeta(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.projects);
  return { item: updated, previous: { status: project.status, verified: project.verified } };
}
