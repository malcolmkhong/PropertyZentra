/**
 * Listing writes — create, update and moderate. They call the same services as the admin
 * and agent listing routes (src/lib/services/listings.ts), so the AI is held to exactly the
 * rules of the forms: required fields, numeric ranges and the allow-lists of every choice
 * field (everyday words such as "condo" are translated). Reads live in property-reads.ts.
 *
 * Preflight (ctx.dryRun): every lookup, ownership and value check below runs before an
 * approval is queued; the service call (the write) is skipped.
 */
import { db } from "@/lib/core/db";
import { AGENT_STATUS_FLOW, adminCreateListing, adminUpdateListing, agentCreateListing, agentUpdateListing, findOwnListing, type ListingActor } from "@/lib/services/listings";
import { formatRM, labelize, parseList } from "@/lib/core/format";
import { fieldLabel } from "@/lib/ai/tools/previews/fields";
import { LISTING_CHOICES, listingChoice, textOrNull, validateListingPayload, type ListingChoiceField } from "@/lib/property/server/listing-fields";
import { toStringList } from "@/lib/services/service-utils";
import { argText, has, toFlag, areaArg, resolveProject, resolveUser, assertActiveAgent, assertStatusMove, rejectUnknownArgs, preflightPassed } from "./shared";
import type { ExecutorMap, ToolArgs, ToolContext } from "./types";

/** Fields both portals edit. */
const CONTENT_FIELDS = [
  "title", "description", "listingType", "propertyType", "price", "address", "postcode", "city", "state",
  "bedrooms", "bathrooms", "carParks", "builtUp", "landArea", "floor", "totalFloors", "tenure", "furnish",
  "condition", "occupancy", "facing", "maintenanceFee", "facilities", "images", "area", "areaId", "project", "projectId",
];
/** Extra fields of the admin listing form. */
const ADMIN_FIELDS = ["originalPrice", "latitude", "longitude", "featured", "agent", "agentId"];
/** Extra fields of the agent listing form (contact shown on the listing). */
const AGENT_FIELDS = ["agentPhone", "agentWhatsapp", "agentEmail"];
/** Required by the admin listing form (POST /api/admin/properties). */
const ADMIN_REQUIRED = ["title", "description", "price", "bedrooms", "bathrooms", "carParks", "builtUp", "address"];

/** Changed fields as people name them ("Price, Built-up"); bookkeeping columns (price history, ids) are left out. */
function changedFieldsText(fields: string[]): string {
  return fields.filter((field) => field !== "priceHistory" && !/Id$/.test(field)).map(fieldLabel).join(", ") || "no visible fields";
}

const LISTING_MODERATION: Record<string, { status?: string; verification?: string }> = {
  publish: { status: "ACTIVE" },
  unpublish: { status: "INACTIVE" },
  reject: { status: "REJECTED" },
  verify: { verification: "VERIFIED" },
  unverify: { verification: "UNVERIFIED" },
};

const actorOf = (ctx: ToolContext): ListingActor => ({ id: ctx.userId, name: ctx.userName, via: "ai_chat" });

/** Translate tool args into the route body: names → ids, comma lists → arrays; only passed keys. */
async function listingBody(args: ToolArgs, ctx: ToolContext, extraAllowed: string[]): Promise<Record<string, unknown>> {
  const roleFields = ctx.role === "ADMIN" ? ADMIN_FIELDS : AGENT_FIELDS;
  rejectUnknownArgs(args, [...CONTENT_FIELDS, ...roleFields, ...extraAllowed]);
  const body: Record<string, unknown> = {};
  for (const k of [...CONTENT_FIELDS, ...roleFields]) {
    if (!has(args, k) || ["area", "areaId", "project", "projectId", "agent", "agentId", "facilities", "images", "featured"].includes(k)) continue;
    body[k] = args[k];
  }
  const areaId = await areaArg(args);
  if (areaId !== undefined) body.areaId = areaId;
  const projectKey = has(args, "projectId") ? "projectId" : has(args, "project") ? "project" : null;
  if (projectKey) {
    const ref = textOrNull(args[projectKey]);
    const project = ref ? await resolveProject(ref) : null;
    if (ref && !project) throw new Error(`Project "${ref}" not found — pass a project id, slug or exact name`);
    body.projectId = project?.id ?? null;
  }
  const agentKey = ctx.role === "ADMIN" ? (has(args, "agentId") ? "agentId" : has(args, "agent") ? "agent" : null) : null;
  if (agentKey) {
    const ref = textOrNull(args[agentKey]);
    const agent = ref ? await resolveUser(ref) : null;
    if (agent && agent.role !== "AGENT") throw new Error(`${agent.name} is not an agent account`);
    body.agentId = agent?.id ?? null;
  }
  for (const k of ["facilities", "images"]) if (has(args, k)) body[k] = toStringList(args[k]);
  if (ctx.role === "ADMIN" && has(args, "featured")) body.featured = toFlag(args.featured);
  return body;
}

/** Every choice field present must be a valid code or everyday word (same check as the service). */
function assertListingChoices(body: Record<string, unknown>): void {
  for (const field of Object.keys(LISTING_CHOICES) as ListingChoiceField[]) {
    if (body[field] === undefined) continue;
    const parsed = listingChoice(field, body[field]);
    if ("error" in parsed) throw new Error(parsed.error);
  }
}

/** Preflight of an agent's listing content: the agent form's validation on the merged values. */
async function assertAgentContent(merged: Record<string, unknown>, agentId: string): Promise<void> {
  const profile = await db.user.findUnique({ where: { id: agentId }, select: { phone: true, email: true } });
  const result = validateListingPayload(merged, { phone: profile?.phone, email: profile?.email });
  if (!result.ok) throw new Error(result.error);
}

const listingTarget = (listing: { title: string; slug: string }, before: Record<string, unknown> | null) => ({ target: { label: listing.title, href: `/property/${listing.slug}` }, before: before ?? undefined });
const newListingTarget = (body: Record<string, unknown>) => ({ target: { label: `New listing "${String(body.title ?? "")}"` } });

async function findListing(ref: string | undefined) {
  if (!ref) throw new Error("id or slug is required");
  const listing = await db.property.findFirst({ where: { OR: [{ id: ref }, { slug: ref }] }, select: { id: true, title: true, slug: true, agentId: true, status: true, verification: true } });
  if (!listing) throw new Error(`Listing "${ref}" not found — search for it first and use the id or slug from the results`);
  return listing;
}

export const listingPropertyExecutors: ExecutorMap = {
  async property_create_draft(args, ctx) {
    if (ctx.role === "USER") throw new Error("Only agents and admins can create listings");
    if (has(args, "status") || has(args, "verification")) throw new Error("A new listing always starts as a pending draft — it is published or verified afterwards (Admin → Properties)");
    const body = await listingBody(args, ctx, []);
    if (ctx.role === "AGENT") {
      await assertActiveAgent(ctx.userId);
      if (ctx.dryRun) { await assertAgentContent(body, ctx.userId); return preflightPassed(newListingTarget(body)); }
      const created = await agentCreateListing(body, actorOf(ctx));
      return {
        summary: `Created listing "${created.title}" (id ${created.id}, slug ${created.slug}, status PENDING) — it is in the admin review queue and goes live after approval.`,
        data: { kind: "summary", item: { id: created.id, slug: created.slug, title: created.title, status: created.status } },
        link: "/agent/listings",
      };
    }
    if (ctx.dryRun) {
      const missing = ADMIN_REQUIRED.filter((k) => body[k] === undefined || body[k] === null || String(body[k]).trim() === "");
      if (missing.length > 0) throw new Error(`Missing required fields: ${missing.join(", ")}`);
      assertListingChoices(body);
      return preflightPassed(newListingTarget(body));
    }
    const created = await adminCreateListing({ ...body, status: "PENDING" }, actorOf(ctx));
    return {
      summary: `Created listing draft "${created.title}" (${formatRM(created.price)}, ${created.propertyType}, ${created.tenure}; id ${created.id}, slug ${created.slug}) with status PENDING — it goes live once it is published.`,
      data: { kind: "summary", item: { id: created.id, slug: created.slug, title: created.title, price: formatRM(created.price), status: created.status } },
      link: "/admin/properties",
    };
  },

  async property_update(args, ctx) {
    if (ctx.role === "USER") throw new Error("Only agents and admins can edit listings");
    const statusArg = args.status;
    const fields = Object.fromEntries(Object.entries(args).filter(([k]) => !["id", "slug", "status"].includes(k)));
    const listing = await findListing(argText(args, "id") ?? argText(args, "slug"));
    const body = await listingBody(fields, ctx, []);
    if (ctx.role === "AGENT") {
      await assertActiveAgent(ctx.userId);
      if (statusArg !== undefined) body.status = statusArg;
      if (ctx.dryRun) {
        const own = await findOwnListing(listing.id, ctx.userId); // ownership: "You can only access your own listings."
        if (own.status === "SOLD" || own.status === "RENTED") throw new Error(`This listing is marked ${own.status}. Change it back to Active first if it is available again.`);
        assertListingChoices(body);
        const requested = statusArg === undefined ? null : listingChoice("status", statusArg);
        if (requested && "value" in requested && requested.value && requested.value !== own.status) {
          // same status rules as agentUpdateListing
          assertStatusMove(AGENT_STATUS_FLOW, own.status, requested.value, "listing");
          if (requested.value === "ACTIVE" && own.verification !== "VERIFIED") throw new Error("This listing has not been approved by an administrator yet.");
        }
        if (Object.keys(fields).length > 0) {
          const stored = { ...own, facilities: parseList(own.facilities), images: parseList(own.images) };
          await assertAgentContent({ ...stored, ...body }, ctx.userId);
        }
        return preflightPassed(listingTarget(listing, own));
      }
      const updated = await agentUpdateListing(listing.id, body, actorOf(ctx));
      return {
        summary: `Updated listing "${updated.title}" (id ${updated.id}, slug ${updated.slug}): ${changedFieldsText(updated.fields)}. Status ${labelize(updated.status)}${updated.resubmitted ? " (edited after rejection — resubmitted for review)" : ""}.`,
        data: { kind: "summary", item: { id: updated.id, title: updated.title, status: updated.status, updated: updated.fields } },
        link: "/agent/listings",
      };
    }
    // Publishing / unpublishing / rejecting is its own permission (Moderate listing)
    if (statusArg !== undefined) {
      const status = String(statusArg).trim().toUpperCase();
      if (!["PENDING", "SOLD", "RENTED"].includes(status)) throw new Error("Here the status may only be set to PENDING, SOLD or RENTED — publishing, unpublishing and rejecting are a separate step (\"Moderate listing\")");
      body.status = status;
    }
    if (ctx.dryRun) {
      if (Object.keys(body).length === 0) throw new Error("No fields to update");
      assertListingChoices(body);
      return preflightPassed(listingTarget(listing, await db.property.findUnique({ where: { id: listing.id } })));
    }
    const { item, fields: changed } = await adminUpdateListing(listing.id, body, actorOf(ctx));
    return {
      summary: `Updated listing "${item.title}" (id ${item.id}, slug ${item.slug}): ${changedFieldsText(changed)}. Status ${labelize(item.status)}.`,
      data: { kind: "summary", item: { id: item.id, title: item.title, status: item.status, updated: changed } },
      link: "/admin/properties",
    };
  },

  async property_moderate(args, ctx) {
    if (ctx.role !== "ADMIN") throw new Error("Only admins can publish, reject or verify listings");
    const action = argText(args, "action")?.toLowerCase();
    if (!action) throw new Error("action is required");
    const move = LISTING_MODERATION[action];
    if (!move) throw new Error(`action must be one of: ${Object.keys(LISTING_MODERATION).join(", ")}`);
    const listing = await findListing(argText(args, "id") ?? argText(args, "slug"));
    const note = argText(args, "reason") ?? argText(args, "reviewNote");
    if (move.status === "REJECTED" && !note) throw new Error("A rejection reason is required to reject a listing — pass reason");
    if (ctx.dryRun) return preflightPassed(listingTarget(listing, { status: listing.status, verification: listing.verification }));
    const body: Record<string, unknown> = { ...move, ...(note ? { reviewNote: note } : {}) };
    const { item, previous, agentNotified } = await adminUpdateListing(listing.id, body, actorOf(ctx));
    return {
      summary: `Listing "${listing.title}" (id ${listing.id}, slug ${listing.slug}) — status ${previous.status} → ${item.status}, verification ${previous.verification} → ${item.verification}${note ? ` (review note: ${note})` : ""}${agentNotified ? "; the listing agent was notified" : ""}.`,
      data: { kind: "summary", item: { id: listing.id, slug: listing.slug, title: listing.title, status: item.status, verification: item.verification } },
      link: "/admin/properties",
    };
  },
};
