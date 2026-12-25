/**
 * [INPUT]: depends on agent auth, listing service and public cache invalidation
 * [OUTPUT]: GET, PATCH and DELETE agent listing handlers
 * [POS]: agent listing route; invalidates the public properties cache after deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAgent, requireVerifiedAgent } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { ListingError, agentUpdateListing, findOwnListing } from "@/lib/services/listings";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

function listingErrorResponse(err: unknown, fallback: string, label: string) {
  const refused = serviceErrorBody(err);
  if (refused) return NextResponse.json(refused.body, { status: refused.status });
  console.error(`${label} failed:`, err);
  return NextResponse.json({ error: fallback }, { status: 500 });
}

/** GET — own listing detail (for the edit form). */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    await findOwnListing(id, user.id);
  } catch (err) {
    return listingErrorResponse(err, "Failed to load the listing.", "GET /api/agent/listings/[id]");
  }

  const full = await db.property.findUnique({
    where: { id },
    select: {
      id: true, slug: true, title: true, description: true, listingType: true, propertyType: true,
      price: true, areaId: true, projectId: true, address: true, postcode: true, city: true, state: true,
      bedrooms: true, bathrooms: true, carParks: true, builtUp: true, landArea: true, floor: true,
      totalFloors: true, tenure: true, furnish: true, condition: true, occupancy: true, facing: true,
      maintenanceFee: true, facilities: true, images: true, status: true, verification: true, reviewNote: true,
      viewCount: true, postedAt: true, agentPhone: true, agentWhatsapp: true, agentEmail: true,
      area: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
    },
  });
  return NextResponse.json({ listing: full });
}

/**
 * PATCH — update own listing: content edits and the agent's status moves
 * (rules in src/lib/services/listings.ts → agentUpdateListing).
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    const updated = await agentUpdateListing(id, body, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true, status: updated.status, resubmitted: updated.resubmitted });
  } catch (err) {
    return listingErrorResponse(err, "Failed to update the listing. Please try again.", "PATCH /api/agent/listings/[id]");
  }
}

/**
 * DELETE — remove own listing. Allowed only for listings that have never
 * been published or have no customer records attached (enquiries), so the
 * communication history of real customers is never destroyed.
 */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;
  const { id } = await ctx.params;

  let listing: Awaited<ReturnType<typeof findOwnListing>>;
  try {
    listing = await findOwnListing(id, user.id);
  } catch (err) {
    return listingErrorResponse(err, "Failed to delete the listing.", "DELETE /api/agent/listings/[id]");
  }

  if (listing._count.inquiries > 0) {
    return NextResponse.json(
      { error: "This listing has customer enquiries attached. Deactivate it instead to keep the communication history." },
      { status: 400 }
    );
  }
  if (["ACTIVE", "SOLD", "RENTED"].includes(listing.status)) {
    return NextResponse.json(
      { error: "Only pending, rejected or inactive listings can be deleted." },
      { status: 400 }
    );
  }

  await db.property.delete({ where: { id } });

  await auditLog({
    source: "agent",
    action: "listing_delete",
    message: `Listing "${listing.title}" deleted by agent`,
    meta: { agentId: user.id, propertyId: id },
  });
  invalidatePublicCache(PUBLIC_CACHE_TAGS.properties);

  return NextResponse.json({ ok: true });
}
