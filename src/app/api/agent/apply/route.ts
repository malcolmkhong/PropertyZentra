import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent/apply — submit an agent application (USER accounts only).
 *
 * body: { agency, license, phone, bio? }
 * 201 -> { agentStatus: "PENDING" }
 *
 * The application enters the admin verification queue. Role becomes AGENT
 * only after an admin approves it — applying does NOT grant portal access.
 */
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    if (user.role === "ADMIN") {
      return NextResponse.json({ error: "Administrators do not apply for agent accounts." }, { status: 400 });
    }
    if (user.role === "AGENT" && user.agentStatus === "APPROVED") {
      return NextResponse.json({ error: "Your account is already an approved agent." }, { status: 400 });
    }
    if (user.agentStatus === "PENDING") {
      return NextResponse.json({ error: "Your application is already awaiting review." }, { status: 409 });
    }
    if (user.agentStatus === "SUSPENDED") {
      return NextResponse.json({ error: "This agent account is suspended. Please contact support." }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as {
      agency?: string;
      license?: string;
      phone?: string;
      bio?: string;
    } | null;

    const agency = (body?.agency || "").trim();
    const license = (body?.license || "").trim();
    const phone = (body?.phone || "").trim();
    const bio = (body?.bio || "").trim();

    if (agency.length < 2 || agency.length > 120) {
      return NextResponse.json({ error: "Agency / company name must be 2-120 characters." }, { status: 400 });
    }
    if (license.length < 3 || license.length > 40) {
      return NextResponse.json({ error: "Please provide your REN/REA registration number." }, { status: 400 });
    }
    if (phone.length < 6 || phone.length > 40) {
      return NextResponse.json({ error: "Please provide a valid contact number." }, { status: 400 });
    }

    await db.user.update({
      where: { id: user.id },
      data: {
        agentStatus: "PENDING",
        agentAppliedAt: new Date(),
        agentReviewNote: null,
        agency,
        license,
        phone,
        bio: bio || null,
      },
      select: { id: true },
    });

    await auditLog({
      source: "auth",
      action: "agent_application",
      message: `Agent application submitted by ${user.email}`,
      meta: { userId: user.id, agency, license },
    });

    // Notify admins for review (they see the queue, but a nudge helps)
    const admins = await db.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    await Promise.all(
      admins.map((a) =>
        db.notification.create({
          data: {
            userId: a.id,
            type: "ACCOUNT",
            title: "New agent application",
            body: `${user.name} (${agency}) applied for an agent account.`,
            link: "/admin/agents",
          },
        })
      )
    );

    return NextResponse.json({ agentStatus: "PENDING" }, { status: 201 });
  } catch (err) {
    console.error("POST /api/agent/apply failed:", err);
    return NextResponse.json({ error: "Failed to submit your application. Please try again." }, { status: 500 });
  }
}
