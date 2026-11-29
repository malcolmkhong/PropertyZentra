import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { notifyUser } from "@/lib/notify";
import { auditLog } from "@/lib/audit";

export const dynamic = "force-dynamic";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INQUIRY_TYPES = ["GENERAL", "VIEWING", "REPORT", "AGENT_CONTACT"];
const NAME_MIN = 2;
const NAME_MAX = 120;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 5000;

/**
 * POST /api/inquiries
 * body: { type: GENERAL|VIEWING|REPORT|AGENT_CONTACT, name, email, phone?, message, propertyId? }
 * Returns 201 { id }
 *
 * Flow: the enquiry is routed to the listing's agent (agentId) when tied to a
 * property, so the Agent Portal inbox can manage it. Registered users get the
 * enquiry attached to their account; the original message becomes the first
 * entry of the thread. The agent receives an in-portal notification.
 *
 * Light rate limit: an identical email + message submitted within the same minute is rejected.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as {
      type?: string;
      name?: string;
      email?: string;
      phone?: string;
      message?: string;
      propertyId?: string;
    } | null;

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const type = INQUIRY_TYPES.includes(body.type || "") ? body.type : "GENERAL";

    const name = (body.name || "").trim();
    if (name.length < NAME_MIN || name.length > NAME_MAX) {
      return NextResponse.json(
        { error: `Name must be between ${NAME_MIN} and ${NAME_MAX} characters.` },
        { status: 400 }
      );
    }

    const email = (body.email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Please provide a valid email address." }, { status: 400 });
    }

    const message = (body.message || "").trim();
    if (message.length < MESSAGE_MIN || message.length > MESSAGE_MAX) {
      return NextResponse.json(
        { error: `Message must be between ${MESSAGE_MIN} and ${MESSAGE_MAX} characters.` },
        { status: 400 }
      );
    }

    const phone = (body.phone || "").trim() || null;
    if (phone && phone.length > 40) {
      return NextResponse.json({ error: "Phone number is too long." }, { status: 400 });
    }

    // Verify referenced property exists when provided — and route to its agent
    let propertyId: string | null = null;
    let agentId: string | null = null;
    if (body.propertyId && typeof body.propertyId === "string") {
      const property = await db.property.findUnique({
        where: { id: body.propertyId },
        select: { id: true, agentId: true, title: true, status: true },
      });
      if (!property) {
        return NextResponse.json({ error: "Referenced property was not found." }, { status: 400 });
      }
      propertyId = property.id;
      agentId = property.agentId ?? null;
    }

    // Light duplicate guard: identical email + message within the same minute
    const oneMinuteAgo = new Date(Date.now() - 60_000);
    const duplicate = await db.inquiry.findFirst({
      where: { email, message, createdAt: { gte: oneMinuteAgo } },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "This message was just received. Please wait a minute before submitting it again." },
        { status: 429 }
      );
    }

    // Attach to the signed-in account when the email matches the session user
    const sessionUser = await getSessionUser();
    let userId: string | null = null;
    if (sessionUser && sessionUser.email === email) {
      userId = sessionUser.id;
    } else if (sessionUser) {
      // logged-in users submitting on behalf of another email stay unlinked
      const owner = await db.user.findUnique({ where: { email }, select: { id: true } });
      userId = owner?.id ?? null;
    }

    const inquiry = await db.inquiry.create({
      data: {
        type,
        name,
        email,
        phone,
        message,
        propertyId,
        agentId,
        userId,
        messages: {
          create: {
            authorId: userId,
            authorRole: userId ? "USER" : "GUEST",
            authorName: name,
            body: message,
          },
        },
      },
      select: { id: true },
    });

    // Notify the responsible agent (if any)
    if (agentId) {
      await notifyUser(agentId, {
        type: "ENQUIRY",
        title: "New enquiry received",
        body: `${name}: ${message.slice(0, 90)}${message.length > 90 ? "…" : ""}`,
        link: "/agent/enquiries",
      });
    }

    await auditLog({
      source: "api",
      action: "inquiry_create",
      message: `New ${type} inquiry${propertyId ? " on a listing" : ""}${agentId ? " routed to agent" : ""}`,
      meta: { inquiryId: inquiry.id, type, propertyId, agentId, hasAccount: Boolean(userId) },
    });

    return NextResponse.json({ id: inquiry.id }, { status: 201 });
  } catch (err) {
    console.error("POST /api/inquiries failed:", err);
    return NextResponse.json({ error: "Failed to submit inquiry. Please try again." }, { status: 500 });
  }
}
