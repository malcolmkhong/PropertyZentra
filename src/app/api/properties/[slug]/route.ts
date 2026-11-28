import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/properties/[slug]
 * Single property with area, project (facilities/floors included) and agent info.
 * Increments viewCount (fire-and-forget). 404 when the slug is unknown.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;

    const property = await db.property.findUnique({
      where: { slug },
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

    if (!property) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }

    // Fire-and-forget view counter — never blocks or fails the response.
    db.property
      .update({ where: { id: property.id }, data: { viewCount: { increment: 1 } } })
      .catch(() => undefined);

    const psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;
    return NextResponse.json({ ...property, psf });
  } catch (err) {
    console.error("GET /api/properties/[slug] failed:", err);
    return NextResponse.json({ error: "Failed to load property" }, { status: 500 });
  }
}
