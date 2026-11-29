import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAgent } from "@/lib/session";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent/profile — the agent's own business profile.
 */
export async function GET() {
  const { user, error } = await requireAgent();
  if (error) return error;

  const profile = await db.user.findUnique({
    where: { id: user.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      bio: true,
      agency: true,
      license: true,
      avatar: true,
      agentStatus: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ profile });
}

/**
 * PUT /api/agent/profile — update business information (name, phone, agency,
 * license, bio, avatar). Feeds the public agents directory.
 */
export async function PUT(req: NextRequest) {
  const { user, error } = await requireAgent();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as {
      name?: string;
      phone?: string;
      bio?: string;
      agency?: string;
      license?: string;
      avatar?: string;
    } | null;

    if (!body) return NextResponse.json({ error: "Invalid request body." }, { status: 400 });

    const name = (body.name || "").trim();
    if (name.length < 2 || name.length > 80) {
      return NextResponse.json({ error: "Name must be 2-80 characters." }, { status: 400 });
    }

    const phone = (body.phone || "").trim();
    if (phone && phone.length > 40) {
      return NextResponse.json({ error: "Phone number is too long." }, { status: 400 });
    }

    const agency = (body.agency || "").trim();
    const license = (body.license || "").trim();
    const bio = (body.bio || "").trim().slice(0, 2000);
    const avatar = (body.avatar || "").trim();

    await db.user.update({
      where: { id: user.id },
      data: {
        name,
        phone: phone || null,
        agency: agency || null,
        license: license || null,
        bio: bio || null,
        avatar: avatar || null,
      },
      select: { id: true },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("PUT /api/agent/profile failed:", err);
    return NextResponse.json({ error: "Failed to update your profile. Please try again." }, { status: 500 });
  }
}
