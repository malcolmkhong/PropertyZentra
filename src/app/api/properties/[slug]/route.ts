import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { recordPropertyView } from "@/lib/services/view-counter";
import { PUBLIC_PROPERTY_STATUSES, toPublicProperty, toPublicAgent } from "@/lib/services/public-property";

export const dynamic = "force-dynamic";

/**
 * GET /api/properties/[slug]
 * Single property with area, project (facilities/floors included) and agent info.
 * Increments viewCount (fire-and-forget). 404 when the slug is unknown.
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
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }
    const property = toPublicProperty(raw);
    if (property.agent) property.agent = toPublicAgent(property.agent) as typeof property.agent;

    // Fire-and-forget view counter — never blocks or fails the response.
    void recordPropertyView(property.id);

    const psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;
    return NextResponse.json({ ...property, psf });
  } catch (err) {
    console.error("GET /api/properties/[slug] failed:", err);
    return NextResponse.json({ error: "Failed to load property" }, { status: 500 });
  }
}
