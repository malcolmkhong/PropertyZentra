import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";
import { validateListingPayload } from "@/lib/listing-fields";
import { auditLog } from "@/lib/audit";
import { notifyUser } from "@/lib/notify";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Ownership helper — the listing must belong to the session agent.
 * Returns the listing (with full content for edit-merge) or null (responds 404/403).
 */
async function getOwnListing(id: string, agentId: string) {
  const listing = await db.property.findUnique({
    where: { id },
    select: {
      id: true, agentId: true, status: true, verification: true, slug: true, title: true,
      description: true, listingType: true, propertyType: true, price: true, areaId: true,
      projectId: true, address: true, postcode: true, city: true, state: true, bedrooms: true,
      bathrooms: true, carParks: true, builtUp: true, landArea: true, floor: true, totalFloors: true,
      tenure: true, furnish: true, condition: true, occupancy: true, facing: true,
      maintenanceFee: true, facilities: true, images: true, agentPhone: true, agentWhatsapp: true,
      agentEmail: true,
      _count: { select: { inquiries: true } },
    },
  });
  if (!listing) return { listing: null, response: NextResponse.json({ error: "Listing not found." }, { status: 404 }) };
  if (listing.agentId !== agentId) {
    return { listing: null, response: NextResponse.json({ error: "You can only access your own listings." }, { status: 403 }) };
  }
  return { listing, response: null };
}

/** GET — own listing detail (for the edit form). */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  const { listing, response } = await getOwnListing(id, user.id);
  if (!listing) return response;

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
 * PATCH — update own listing.
 *
 * Content edits: allowed in any status except SOLD/RENTED.
 *   - PENDING: stays PENDING (still in queue).
 *   - REJECTED + edit: returns to PENDING for re-review (rejection cleared).
 *   - ACTIVE/INACTIVE: content updated in place; verification drops to
 *     AGENT_SUBMITTED so admins can see the latest submission state.
 *
 * Status transitions the agent may perform:
 *   ACTIVE -> INACTIVE | SOLD | RENTED
 *   INACTIVE -> ACTIVE | SOLD | RENTED
 *   REJECTED -> PENDING (via edit)
 */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  const { listing, response } = await getOwnListing(id, user.id);
  if (!listing) return response;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    if (listing.status === "SOLD" || listing.status === "RENTED") {
      return NextResponse.json(
        { error: `This listing is marked ${listing.status}. Change it back to Active first if it is available again.` },
        { status: 400 }
      );
    }

    const data: Record<string, unknown> = {};
    let backToReview = false;

    // ----- content edit -----
    // Merge: only fields present in the body are validated/changed; everything
    // else is taken from the stored listing so partial updates stay valid.
    if (body.title !== undefined || body.description !== undefined || body.price !== undefined || body.propertyType !== undefined) {
      const profile = await db.user.findUnique({ where: { id: user.id }, select: { phone: true, email: true, agency: true } });
      const parseJsonList = (v: string | null): string[] => {
        try {
          return JSON.parse(v || "[]");
        } catch {
          return [];
        }
      };
      const merged = {
        title: body.title ?? listing.title,
        description: body.description ?? listing.description,
        listingType: body.listingType ?? listing.listingType,
        propertyType: body.propertyType ?? listing.propertyType,
        price: body.price ?? listing.price,
        areaId: body.areaId !== undefined ? body.areaId : listing.areaId,
        projectId: body.projectId !== undefined ? body.projectId : listing.projectId,
        address: body.address ?? listing.address,
        postcode: body.postcode !== undefined ? body.postcode : listing.postcode,
        city: body.city !== undefined ? body.city : listing.city,
        state: body.state !== undefined ? body.state : listing.state,
        bedrooms: body.bedrooms ?? listing.bedrooms,
        bathrooms: body.bathrooms ?? listing.bathrooms,
        carParks: body.carParks ?? listing.carParks,
        builtUp: body.builtUp ?? listing.builtUp,
        landArea: body.landArea !== undefined ? body.landArea : listing.landArea,
        floor: body.floor !== undefined ? body.floor : listing.floor,
        totalFloors: body.totalFloors !== undefined ? body.totalFloors : listing.totalFloors,
        tenure: body.tenure ?? listing.tenure,
        furnish: body.furnish !== undefined ? body.furnish : listing.furnish,
        condition: body.condition !== undefined ? body.condition : listing.condition,
        occupancy: body.occupancy !== undefined ? body.occupancy : listing.occupancy,
        facing: body.facing !== undefined ? body.facing : listing.facing,
        maintenanceFee: body.maintenanceFee !== undefined ? body.maintenanceFee : listing.maintenanceFee,
        facilities: body.facilities !== undefined ? body.facilities : parseJsonList(listing.facilities),
        images: body.images !== undefined ? body.images : parseJsonList(listing.images),
        agentPhone: body.agentPhone !== undefined ? body.agentPhone : listing.agentPhone,
        agentWhatsapp: body.agentWhatsapp !== undefined ? body.agentWhatsapp : listing.agentWhatsapp,
        agentEmail: body.agentEmail !== undefined ? body.agentEmail : listing.agentEmail,
      };
      const result = validateListingPayload(merged, { phone: profile?.phone, email: profile?.email });
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      const d = result.data;

      if (d.areaId) {
        const area = await db.area.findUnique({ where: { id: d.areaId }, select: { id: true } });
        if (!area) return NextResponse.json({ error: "Selected area was not found." }, { status: 400 });
      }
      if (d.projectId) {
        const project = await db.project.findUnique({ where: { id: d.projectId }, select: { id: true } });
        if (!project) return NextResponse.json({ error: "Selected project was not found." }, { status: 400 });
      }

      Object.assign(data, {
        title: d.title,
        description: d.description,
        listingType: d.listingType,
        propertyType: d.propertyType,
        price: d.price,
        areaId: d.areaId,
        projectId: d.projectId,
        address: d.address,
        postcode: d.postcode,
        city: d.city,
        state: d.state,
        bedrooms: d.bedrooms,
        bathrooms: d.bathrooms,
        carParks: d.carParks,
        builtUp: d.builtUp,
        landArea: d.landArea,
        floor: d.floor,
        totalFloors: d.totalFloors,
        tenure: d.tenure,
        furnish: d.furnish,
        condition: d.condition,
        occupancy: d.occupancy,
        facing: d.facing,
        maintenanceFee: d.maintenanceFee,
        facilities: JSON.stringify(d.facilities),
        images: JSON.stringify(d.images),
        agentPhone: d.agentPhone,
        agentWhatsapp: d.agentWhatsapp,
        agentEmail: d.agentEmail,
      });

      if (listing.status === "REJECTED") {
        backToReview = true;
      } else if (listing.status === "ACTIVE" || listing.status === "INACTIVE") {
        data.verification = "AGENT_SUBMITTED";
      }
    }

    // ----- status transition -----
    if (body.status !== undefined && body.status !== listing.status) {
      const requested = String(body.status);
      const allowed: Record<string, string[]> = {
        ACTIVE: ["INACTIVE", "SOLD", "RENTED"],
        INACTIVE: ["ACTIVE", "SOLD", "RENTED"],
        PENDING: ["INACTIVE"], // withdraw from review
      };
      const okNext = allowed[listing.status] ?? [];
      if (!okNext.includes(requested)) {
        return NextResponse.json(
          { error: `Cannot change status from ${listing.status} to ${requested}.` },
          { status: 400 }
        );
      }
      // going back ACTIVE requires previous admin approval (verification VERIFIED)
      if (requested === "ACTIVE" && listing.verification !== "VERIFIED") {
        return NextResponse.json(
          { error: "This listing has not been approved by an administrator yet." },
          { status: 400 }
        );
      }
      data.status = requested;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }

    if (backToReview) {
      data.status = "PENDING";
      data.reviewNote = null;
    }

    const updated = await db.property.update({
      where: { id },
      data,
      select: { id: true, status: true, slug: true, title: true },
    });

    await auditLog({
      source: "agent",
      action: "listing_update",
      message: backToReview
        ? `Listing "${updated.title}" edited and resubmitted for review`
        : `Listing "${updated.title}" updated (status: ${updated.status})`,
      meta: { agentId: user.id, propertyId: id, status: updated.status, resubmitted: backToReview },
    });

    return NextResponse.json({ ok: true, status: updated.status, resubmitted: backToReview });
  } catch (err) {
    console.error("PATCH /api/agent/listings/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update the listing. Please try again." }, { status: 500 });
  }
}

/**
 * DELETE — remove own listing. Allowed only for listings that have never
 * been published or have no customer records attached (enquiries), so the
 * communication history of real customers is never destroyed.
 */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const { user, error } = await requireAgent();
  if (error) return error;
  const { id } = await ctx.params;

  const { listing, response } = await getOwnListing(id, user.id);
  if (!listing) return response;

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

  return NextResponse.json({ ok: true });
}
