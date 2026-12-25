import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { requireAgent, requireVerifiedAgent } from "@/lib/auth/server/session";
import { ListingError, agentCreateListing } from "@/lib/services/listings";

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
 * POST /api/agent/listings — create a new listing. New agent listings always enter the
 * moderation queue (PENDING / AGENT_SUBMITTED); rules in src/lib/services/listings.ts.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireVerifiedAgent();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    const listing = await agentCreateListing(body, { id: user.id, name: user.name });
    return NextResponse.json({ id: listing.id, slug: listing.slug, status: listing.status }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/agent/listings failed:", err);
    return NextResponse.json({ error: "Failed to create the listing. Please try again." }, { status: 500 });
  }
}
