import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAgent } from "@/lib/auth/server/session";
import { ProfileError, updateAgentProfile } from "@/lib/services/profile";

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
      licenseVerificationStatus: true,
      licenseVerificationCategory: true,
      licenseVerifiedAt: true,
      licenseVerificationExpiresAt: true,
      licenseVerifiedName: true,
      licenseVerifiedFirm: true,
      licenseVerifiedFirmNo: true,
      licenseVerifiedPhotoUrl: true,
      licenseVerificationReason: true,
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

    // rules in src/lib/services/profile.ts
    await updateAgentProfile(user.id, body);

    return NextResponse.json({ ok: true });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("PUT /api/agent/profile failed:", err);
    return NextResponse.json({ error: "Failed to update your profile. Please try again." }, { status: 500 });
  }
}
