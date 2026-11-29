import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";
import { validateListingPayload, uniquePropertySlug } from "@/lib/listing-fields";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent/listings — the agent's OWN listings (all statuses).
 * Ownership boundary: where agentId = session user.
 */
export async function GET(req: NextRequest) {
  const { user, error } = await requireAgent();
  if (error) return error;

  try {
    const status = req.nextUrl.searchParams.get("status");
    const where: Prisma.PropertyWhereInput = { agentId: user.id };
    if (status && ["ACTIVE", "PENDING", "SOLD", "RENTED", "INACTIVE", "REJECTED"].includes(status)) {
      where.status = status;
    }

    const listings = await db.property.findMany({
      where,
      orderBy: { postedAt: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        price: true,
        listingType: true,
        propertyType: true,
        status: true,
        verification: true,
        reviewNote: true,
        viewCount: true,
        postedAt: true,
        updatedAt: true,
        images: true,
        area: { select: { name: true } },
        _count: { select: { inquiries: true, appointments: true } },
      },
    });

    return NextResponse.json({ listings });
  } catch (err) {
    console.error("GET /api/agent/listings failed:", err);
    return NextResponse.json({ error: "Failed to load your listings." }, { status: 500 });
  }
}

/**
 * POST /api/agent/listings — create a new listing.
 * New agent listings always enter the moderation queue:
 *   status = PENDING, verification = AGENT_SUBMITTED, source = AGENT_SUBMIT.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireAgent();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    const profile = await db.user.findUnique({
      where: { id: user.id },
      select: { phone: true, email: true, agency: true },
    });

    const result = validateListingPayload(body, { phone: profile?.phone, email: profile?.email });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    const data = result.data;

    // Referential checks
    if (data.areaId) {
      const area = await db.area.findUnique({ where: { id: data.areaId }, select: { id: true } });
      if (!area) return NextResponse.json({ error: "Selected area was not found." }, { status: 400 });
    }
    if (data.projectId) {
      const project = await db.project.findUnique({ where: { id: data.projectId }, select: { id: true } });
      if (!project) return NextResponse.json({ error: "Selected project was not found." }, { status: 400 });
    }

    const slug = await uniquePropertySlug(data.title);

    const listing = await db.property.create({
      data: {
        slug,
        title: data.title,
        description: data.description,
        listingType: data.listingType,
        propertyType: data.propertyType,
        price: data.price,
        areaId: data.areaId,
        projectId: data.projectId,
        address: data.address,
        postcode: data.postcode,
        city: data.city,
        state: data.state,
        bedrooms: data.bedrooms,
        bathrooms: data.bathrooms,
        carParks: data.carParks,
        builtUp: data.builtUp,
        landArea: data.landArea,
        floor: data.floor,
        totalFloors: data.totalFloors,
        tenure: data.tenure,
        furnish: data.furnish,
        condition: data.condition,
        occupancy: data.occupancy,
        facing: data.facing,
        maintenanceFee: data.maintenanceFee,
        facilities: JSON.stringify(data.facilities),
        images: JSON.stringify(data.images),
        agentId: user.id,
        agentName: user.name,
        agentPhone: data.agentPhone,
        agentWhatsapp: data.agentWhatsapp,
        agentEmail: data.agentEmail,
        agency: profile?.agency ?? null,
        status: "PENDING",
        verification: "AGENT_SUBMITTED",
        source: "AGENT_SUBMIT",
      },
      select: { id: true, slug: true, status: true },
    });

    await auditLog({
      source: "agent",
      action: "listing_create",
      message: `Listing "${data.title}" submitted for review`,
      meta: { agentId: user.id, propertyId: listing.id, status: listing.status },
    });

    return NextResponse.json({ id: listing.id, slug: listing.slug, status: listing.status }, { status: 201 });
  } catch (err) {
    console.error("POST /api/agent/listings failed:", err);
    return NextResponse.json({ error: "Failed to create the listing. Please try again." }, { status: 500 });
  }
}
