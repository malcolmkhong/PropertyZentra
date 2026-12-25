/**
 * [INPUT]: depends on Prisma Property, audit logging, notifications and public cache invalidation
 * [OUTPUT]: admin and agent listing create/update services
 * [POS]: listing write service; invalidates the public properties cache after mutations
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
/**
 * Listing writes — the single place for the create / update rules of property listings.
 * Used by /api/admin/properties(/[id]), /api/agent/listings(/[id]) and the AI listing tools,
 * so a listing is validated the same way whoever creates or edits it.
 *
 * Choice fields (listing type, property type, tenure, furnishing, condition, occupancy,
 * status, verification) accept the stored code or an everyday word ("Condo", "semi-d")
 * and are rejected with the list of valid codes otherwise (see listing-fields.ts).
 */
import { ServiceError } from "./service-utils";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { notifyUser } from "@/lib/notifications/notify";
import { queueNewMatches } from "./new-match-queue";
import { intOrNull, listingChoice, numberOrNull, textOrNull, uniquePropertySlug, validateListingPayload, type ListingChoiceField } from "@/lib/property/server/listing-fields";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";

/** A refused write; message is safe to show, status is the HTTP status the routes answer with. */
export class ListingError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:listings" }); }
}

/** Who writes — recorded in the audit row ("ai_chat" when the AI assistant acted). */
export type ListingActor = { id: string; name: string; via?: "ai_chat" };

export const PROPERTY_INCLUDE = {
  area: { select: { name: true, slug: true } },
  project: { select: { name: true, slug: true } },
} as const;

type Body = Record<string, unknown>;

const via = (actor: ListingActor) => (actor.via ? { via: actor.via } : {});

/** Normalised choice; null when empty. Throws on an unknown value. */
function choice(field: ListingChoiceField, raw: unknown): string | null {
  const parsed = listingChoice(field, raw);
  if ("error" in parsed) throw new ListingError(parsed.error);
  return parsed.value;
}

function list(v: unknown): string[] {
  return Array.isArray(v) ? v.map((s) => String(s).trim()).filter(Boolean) : [];
}

function flag(v: unknown): boolean {
  return v === true || v === 1 || v === "true" || v === "1";
}

/** Price history shown on the listing page: the replaced price goes first, newest 10 kept. */
function withPriceHistory(oldPrice: number, raw: string | null): string {
  let history: unknown = [];
  try {
    history = JSON.parse(raw ?? "[]");
  } catch {
    // corrupt history starts over
  }
  return JSON.stringify([{ price: oldPrice, date: new Date().toISOString() }, ...(Array.isArray(history) ? history : []).slice(0, 9)]);
}

async function assertActiveVerifiedAgent(agentId: string): Promise<void> {
  const agent = await db.user.findUnique({
    where: { id: agentId },
    select: { role: true, status: true, agentStatus: true, licenseVerificationStatus: true, licenseVerificationExpiresAt: true },
  });
  if (!agent || agent.role !== "AGENT" || agent.status !== "ACTIVE" || agent.agentStatus !== "APPROVED") {
    throw new ListingError("Listings can only go live under an active approved agent.");
  }
  if (!isLicenseVerificationActive(agent)) {
    throw new ListingError("This agent's LPEPH verification is not active. The listing cannot go live until verification is current.");
  }
}

async function assertExists(kind: "area" | "project" | "agent", id: string | null): Promise<void> {
  if (!id) return;
  const found =
    kind === "area" ? await db.area.findUnique({ where: { id }, select: { id: true } })
    : kind === "project" ? await db.project.findUnique({ where: { id }, select: { id: true } })
    : await db.user.findUnique({ where: { id }, select: { id: true } });
  if (!found) throw new ListingError(`${kind === "area" ? "Area" : kind === "project" ? "Project" : "Agent"} not found`);
}

// ---------------------------------------------------------------- admin

/** POST /api/admin/properties rules. Returns the created listing (with area / project names). */
export async function adminCreateListing(body: Body, actor: ListingActor) {
  const title = textOrNull(body.title);
  const description = textOrNull(body.description);
  const address = textOrNull(body.address);
  const price = numberOrNull(body.price);
  const bedrooms = intOrNull(body.bedrooms);
  const bathrooms = intOrNull(body.bathrooms);
  const carParks = intOrNull(body.carParks);
  const builtUp = numberOrNull(body.builtUp);
  const missing = [
    !title && "title", !description && "description", price === null && "price", bedrooms === null && "bedrooms",
    bathrooms === null && "bathrooms", carParks === null && "carParks", builtUp === null && "builtUp", !address && "address",
  ].filter(Boolean) as string[];
  if (missing.length > 0) throw new ListingError(`Missing required fields: ${missing.join(", ")}`);
  if (price! < 0 || builtUp! <= 0) throw new ListingError("Price must be non-negative and built-up size must be positive");
  if (bedrooms! < 0 || bathrooms! < 0 || carParks! < 0) throw new ListingError("Bedrooms, bathrooms and car parks cannot be negative");

  const status = choice("status", body.status) ?? "ACTIVE";
  if (status === "REJECTED") throw new ListingError("A new listing cannot start as REJECTED");
  const areaId = textOrNull(body.areaId);
  const projectId = textOrNull(body.projectId);
  const agentId = textOrNull(body.agentId);
  await assertExists("area", areaId);
  await assertExists("project", projectId);
  await assertExists("agent", agentId);
  if (status === "ACTIVE" && agentId) await assertActiveVerifiedAgent(agentId);

  const created = await db.property.create({
    data: {
      slug: await uniquePropertySlug(title!),
      title: title!,
      description: description!,
      listingType: choice("listingType", body.listingType) ?? "SALE",
      propertyType: choice("propertyType", body.propertyType) ?? "CONDOMINIUM",
      price: price!,
      originalPrice: numberOrNull(body.originalPrice),
      areaId,
      projectId,
      address: address!,
      postcode: textOrNull(body.postcode),
      city: textOrNull(body.city),
      state: textOrNull(body.state),
      latitude: numberOrNull(body.latitude),
      longitude: numberOrNull(body.longitude),
      bedrooms: bedrooms!,
      bathrooms: bathrooms!,
      carParks: carParks!,
      builtUp: builtUp!,
      landArea: numberOrNull(body.landArea),
      floor: intOrNull(body.floor),
      totalFloors: intOrNull(body.totalFloors),
      tenure: choice("tenure", body.tenure) ?? "FREEHOLD",
      furnish: choice("furnish", body.furnish),
      condition: choice("condition", body.condition),
      occupancy: choice("occupancy", body.occupancy),
      facing: textOrNull(body.facing),
      maintenanceFee: numberOrNull(body.maintenanceFee),
      facilities: JSON.stringify(list(body.facilities)),
      images: JSON.stringify(list(body.images)),
      agentId,
      status,
      verification: choice("verification", body.verification) ?? "UNVERIFIED",
      featured: flag(body.featured),
      source: "ADMIN",
    },
    include: PROPERTY_INCLUDE,
  });
  await auditLog({ source: "admin", action: "create", message: `Property created by ${actor.name}`, meta: { id: created.id, title: created.title, slug: created.slug, ...via(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);
  if (created.status === "ACTIVE") await queueNewMatches([created.id]); // notified by the scheduler tick
  return created;
}

/** PATCH /api/admin/properties/[id] rules: partial update + moderation (only keys present in body change). */
export async function adminUpdateListing(id: string, body: Body, actor: ListingActor) {
  const existing = await db.property.findUnique({ where: { id }, select: { id: true, status: true, agentId: true, title: true, verification: true, price: true, priceHistory: true } });
  if (!existing) throw new ListingError("Property not found", 404);
  const has = (k: string) => k in body && body[k] !== undefined;
  const data: Prisma.PropertyUpdateInput = {};

  for (const k of ["title", "description", "address"] as const) {
    if (has(k)) {
      const v = textOrNull(body[k]);
      if (!v) throw new ListingError(`${k[0].toUpperCase()}${k.slice(1)} cannot be empty`);
      data[k] = v;
    }
  }
  for (const k of ["listingType", "propertyType", "tenure"] as const) {
    if (has(k)) {
      const v = choice(k, body[k]);
      if (!v) throw new ListingError(`${k} cannot be empty`);
      data[k] = v;
    }
  }
  for (const k of ["furnish", "condition", "occupancy"] as const) if (has(k)) data[k] = choice(k, body[k]);
  if (has("reviewNote")) data.reviewNote = textOrNull(body.reviewNote);
  if (has("status")) {
    const v = choice("status", body.status);
    if (!v) throw new ListingError("status cannot be empty");
    // Moderation rules: rejecting requires a reason; approving an agent submission marks it VERIFIED.
    if (v === "REJECTED" && !textOrNull(body.reviewNote)) throw new ListingError("A review note (rejection reason) is required.");
    data.status = v;
    if (v === "ACTIVE" && existing.verification === "AGENT_SUBMITTED") data.verification = "VERIFIED";
  }
  if (has("verification")) {
    const v = choice("verification", body.verification);
    if (!v) throw new ListingError("verification cannot be empty");
    data.verification = v;
  }
  if (has("price")) {
    const v = numberOrNull(body.price);
    if (v === null || v < 0) throw new ListingError("Price must be a non-negative number");
    data.price = v;
    if (v !== existing.price) data.priceHistory = withPriceHistory(existing.price, existing.priceHistory);
  }
  for (const k of ["bedrooms", "bathrooms", "carParks"] as const) {
    if (has(k)) {
      const v = intOrNull(body[k]);
      if (v === null || v < 0) throw new ListingError(`${k === "carParks" ? "Car parks" : `${k[0].toUpperCase()}${k.slice(1)}`} must be a non-negative integer`);
      data[k] = v;
    }
  }
  if (has("builtUp")) {
    const v = numberOrNull(body.builtUp);
    if (v === null || v <= 0) throw new ListingError("Built-up size must be positive");
    data.builtUp = v;
  }
  for (const k of ["originalPrice", "landArea", "maintenanceFee", "latitude", "longitude"] as const) if (has(k)) data[k] = numberOrNull(body[k]);
  for (const k of ["floor", "totalFloors"] as const) if (has(k)) data[k] = intOrNull(body[k]);
  for (const k of ["facing", "postcode", "city", "state"] as const) if (has(k)) data[k] = textOrNull(body[k]);
  if (has("featured")) data.featured = flag(body.featured);
  if (has("areaId")) { const v = textOrNull(body.areaId); await assertExists("area", v); data.area = v ? { connect: { id: v } } : { disconnect: true }; }
  if (has("projectId")) { const v = textOrNull(body.projectId); await assertExists("project", v); data.project = v ? { connect: { id: v } } : { disconnect: true }; }
  if (has("agentId")) { const v = textOrNull(body.agentId); await assertExists("agent", v); data.agent = v ? { connect: { id: v } } : { disconnect: true }; }
  const nextAgentId = has("agentId") ? textOrNull(body.agentId) : existing.agentId;
  const activating = data.status === "ACTIVE" && existing.status !== "ACTIVE";
  const agentChanging = has("agentId") && nextAgentId !== existing.agentId;
  if (nextAgentId && (activating || agentChanging)) await assertActiveVerifiedAgent(nextAgentId);
  if (has("images")) data.images = JSON.stringify(list(body.images));
  if (has("facilities")) data.facilities = JSON.stringify(list(body.facilities));
  if (Object.keys(data).length === 0) throw new ListingError("No fields to update");

  const updated = await db.property.update({ where: { id }, data, include: PROPERTY_INCLUDE });

  // Closed-loop moderation: the listing agent hears about approval / rejection / takedown.
  const next = data.status as string | undefined;
  if (next && next !== existing.status && existing.agentId) {
    if (next === "ACTIVE") await notifyUser(existing.agentId, "Listing approved", `"${existing.title}" is now live on the platform.`, "/agent/listings", "LISTING");
    else if (next === "REJECTED") await notifyUser(existing.agentId, "Listing rejected", `"${existing.title}" was not approved. ${String(data.reviewNote ?? "")}`.trim(), "/agent/listings", "LISTING");
    else if (next === "INACTIVE") await notifyUser(existing.agentId, "Listing deactivated", `"${existing.title}" was deactivated by an administrator.`, "/agent/listings", "LISTING");
  }
  await auditLog({ source: "admin", action: "update", message: `Property updated by ${actor.name}`, meta: { id, title: updated.title, status: updated.status, ...via(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);
  if (next === "ACTIVE" && existing.status !== "ACTIVE") await queueNewMatches([id]);
  return { item: updated, fields: Object.keys(data), previous: existing, agentNotified: !!(next && next !== existing.status && existing.agentId) };
}

// ---------------------------------------------------------------- agent

const OWN_LISTING_SELECT = {
  id: true, agentId: true, status: true, verification: true, slug: true, title: true,
  description: true, listingType: true, propertyType: true, price: true, areaId: true,
  projectId: true, address: true, postcode: true, city: true, state: true, bedrooms: true,
  bathrooms: true, carParks: true, builtUp: true, landArea: true, floor: true, totalFloors: true,
  tenure: true, furnish: true, condition: true, occupancy: true, facing: true,
  maintenanceFee: true, facilities: true, images: true, agentPhone: true, agentWhatsapp: true,
  agentEmail: true, priceHistory: true, _count: { select: { inquiries: true } },
} as const;

/** Ownership boundary — the listing must belong to the agent (404 / 403 otherwise). */
export async function findOwnListing(id: string, agentId: string) {
  const listing = await db.property.findUnique({ where: { id }, select: OWN_LISTING_SELECT });
  if (!listing) throw new ListingError("Listing not found.", 404);
  if (listing.agentId !== agentId) throw new ListingError("You can only access your own listings.", 403);
  return listing;
}

/** Content fields an agent edits; any of them present triggers a full re-validation of the merged listing. */
const AGENT_CONTENT_FIELDS = [
  "title", "description", "listingType", "propertyType", "price", "areaId", "projectId", "address", "postcode", "city", "state",
  "bedrooms", "bathrooms", "carParks", "builtUp", "landArea", "floor", "totalFloors", "tenure", "furnish", "condition",
  "occupancy", "facing", "maintenanceFee", "facilities", "images", "agentPhone", "agentWhatsapp", "agentEmail",
] as const;

/**
 * Agent status moves: ACTIVE ↔ INACTIVE, either → SOLD / RENTED, PENDING → INACTIVE (withdraw).
 * Exported so the AI preflight refuses a move before an approval is queued.
 */
export const AGENT_STATUS_FLOW: Readonly<Record<string, readonly string[]>> = {
  ACTIVE: ["INACTIVE", "SOLD", "RENTED"],
  INACTIVE: ["ACTIVE", "SOLD", "RENTED"],
  SOLD: ["ACTIVE"],
  RENTED: ["ACTIVE"],
  PENDING: ["INACTIVE"],
  REJECTED: ["INACTIVE"],
};

async function validatedAgentContent(merged: Body, agentId: string) {
  const profile = await db.user.findUnique({ where: { id: agentId }, select: { phone: true, email: true, agency: true } });
  const result = validateListingPayload(merged, { phone: profile?.phone, email: profile?.email });
  if (!result.ok) throw new ListingError(result.error);
  const listingData = result.data;
  if (listingData.areaId && !(await db.area.findUnique({ where: { id: listingData.areaId }, select: { id: true } }))) throw new ListingError("Selected area was not found.");
  if (listingData.projectId && !(await db.project.findUnique({ where: { id: listingData.projectId }, select: { id: true } }))) throw new ListingError("Selected project was not found.");
  const { facilities, images, ...rest } = listingData;
  return { data: { ...rest, facilities: JSON.stringify(facilities), images: JSON.stringify(images) }, agency: profile?.agency ?? null };
}

/** POST /api/agent/listings — new agent listings always enter the moderation queue (PENDING, AGENT_SUBMITTED). */
export async function agentCreateListing(body: Body, actor: ListingActor) {
  const { data, agency } = await validatedAgentContent(body, actor.id);
  const listing = await db.property.create({
    data: {
      ...data,
      slug: await uniquePropertySlug(data.title),
      agentId: actor.id,
      agentName: actor.name,
      agency,
      status: "PENDING",
      verification: "AGENT_SUBMITTED",
      source: "AGENT_SUBMIT",
    },
    select: { id: true, slug: true, status: true, title: true },
  });
  await auditLog({ source: "agent", action: "listing_create", message: `Listing "${data.title}" submitted for review`, meta: { agentId: actor.id, propertyId: listing.id, status: listing.status, ...via(actor) } });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);
  return listing;
}

/**
 * PATCH /api/agent/listings/[id] — own listing only.
 * Content edits: not while SOLD / RENTED. REJECTED + edit → back to PENDING (note cleared);
 * ACTIVE / INACTIVE edits drop verification to AGENT_SUBMITTED. Status: AGENT_STATUS_FLOW,
 * and back to ACTIVE only after an admin approved it (VERIFIED).
 */
export async function agentUpdateListing(id: string, body: Body, actor: ListingActor) {
  const listing = await findOwnListing(id, actor.id);
  if (listing.status === "SOLD" || listing.status === "RENTED") {
    throw new ListingError(`This listing is marked ${listing.status}. Change it back to Active first if it is available again.`);
  }
  const data: Record<string, unknown> = {};
  let backToReview = false;

  if (AGENT_CONTENT_FIELDS.some((k) => body[k] !== undefined)) {
    const parseJsonList = (v: string | null): string[] => {
      try {
        const parsed = JSON.parse(v || "[]") as unknown;
        return Array.isArray(parsed) ? (parsed as string[]) : [];
      } catch {
        return [];
      }
    };
    const stored: Body = { ...listing, facilities: parseJsonList(listing.facilities), images: parseJsonList(listing.images) };
    const merged = Object.fromEntries(AGENT_CONTENT_FIELDS.map((k) => [k, body[k] !== undefined ? body[k] : stored[k]]));
    Object.assign(data, (await validatedAgentContent(merged, actor.id)).data);
    if (data.price !== listing.price) data.priceHistory = withPriceHistory(listing.price, listing.priceHistory);
    if (listing.status === "REJECTED") backToReview = true;
    else if (listing.status === "ACTIVE" || listing.status === "INACTIVE") data.verification = "AGENT_SUBMITTED";
  }

  if (body.status !== undefined) {
    const requested = choice("status", body.status) ?? "";
    if (requested !== listing.status) {
      if (!(AGENT_STATUS_FLOW[listing.status] ?? []).includes(requested)) throw new ListingError(`Cannot change status from ${listing.status} to ${requested || String(body.status)}.`);
      if (requested === "ACTIVE" && listing.verification !== "VERIFIED") {
        // Edited or previously inactive content needs a fresh moderation pass; queue it instead of blocking forever.
        data.status = "PENDING";
        data.verification = "AGENT_SUBMITTED";
        data.reviewNote = null;
        backToReview = true;
      } else {
        data.status = requested;
      }
    }
  }
  if (Object.keys(data).length === 0) throw new ListingError("Nothing to update.");
  if (backToReview) {
    data.status = "PENDING";
    data.reviewNote = null;
  }

  const updated = await db.property.update({ where: { id }, data, select: { id: true, status: true, slug: true, title: true } });
  await auditLog({
    source: "agent",
    action: "listing_update",
    message: backToReview ? `Listing "${updated.title}" edited and resubmitted for review` : `Listing "${updated.title}" updated (status: ${updated.status})`,
    meta: { agentId: actor.id, propertyId: id, status: updated.status, resubmitted: backToReview, ...via(actor) },
  });
  if (updated.status === "ACTIVE" && listing.status !== "ACTIVE") await queueNewMatches([id]);
  invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);
  return { ...updated, resubmitted: backToReview, fields: Object.keys(data) };
}
