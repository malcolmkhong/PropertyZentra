/**
 * [INPUT]: depends on cached public property read, public-cache invalidation tags, view-counter after() and public property serializers
 * [OUTPUT]: GET /api/properties/[slug] returning one cached public property with a deferred view count
 * [POS]: public property API boundary; DB reads are shared through the properties cache and view counting runs after the response
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse, after } from "next/server";
import { db } from "@/lib/core/db";
import { recordPropertyView } from "@/lib/services/view-counter";
import { PUBLIC_PROPERTY_STATUSES, toPublicProperty, toPublicAgent } from "@/lib/services/public-property";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

export const dynamic = "force-dynamic";

const getPublicProperty = cachedPublicQuery(
  async (slug: string) => {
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
    if (!raw) return null;
    const property = toPublicProperty(raw);
    if (property.agent) property.agent = toPublicAgent(property.agent) as typeof property.agent;
    return property;
  },
  ["public-property-api"],
  { revalidate: 60, tags: [PUBLIC_CACHE_TAGS.properties] },
);

/**
 * GET /api/properties/[slug]
 * Single property with area, project (facilities/floors included) and agent info.
 * Increments viewCount after the response. 404 when the slug is unknown.
 */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await ctx.params;
    const property = await getPublicProperty(slug);
    if (!property) {
      return NextResponse.json({ error: "Property not found" }, { status: 404 });
    }

    // Fire-and-forget view counter — never blocks or fails the response.
    after(() => recordPropertyView(property.id));

    const psf = property.builtUp > 0 ? Math.round(property.price / property.builtUp) : null;
    return NextResponse.json({ ...property, psf });
  } catch (err) {
    console.error("GET /api/properties/[slug] failed:", err);
    return NextResponse.json({ error: "Failed to load property" }, { status: 500 });
  }
}
