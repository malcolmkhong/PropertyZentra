import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { PUBLIC_PROPERTY_STATUSES, toPublicProperty, toPublicAgent } from "@/lib/services/public-property";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/properties/[slug] — public property detail (scope: properties:read).
 * Auth/paywall/scopes enforced by the central gate; business logic only here.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;

    const raw = await db.property.findUnique({
      where: { slug, status: { in: [...PUBLIC_PROPERTY_STATUSES] } },
      include: {
        area: true,
        project: true,
        agent: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            avatar: true,
            bio: true,
            agency: true,
            license: true,
          },
        },
      },
    });

    if (!raw) {
      return NextResponse.json(
        { error: { code: "NOT_FOUND", message: "Property not found." } },
        { status: 404 },
      );
    }
    const property = toPublicProperty(raw);
    if (property.agent) property.agent = toPublicAgent(property.agent) as typeof property.agent;

    const psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;
    return NextResponse.json({ data: { ...property, psf } });
  } catch (err) {
    console.error("GET /api/v1/properties/[slug] failed:", err);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Failed to load property." } },
      { status: 500 },
    );
  }
}
