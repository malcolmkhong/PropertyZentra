import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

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

    // Verify referenced property exists when provided
    let propertyId: string | null = null;
    if (body.propertyId && typeof body.propertyId === "string") {
      const property = await db.property.findUnique({ where: { id: body.propertyId }, select: { id: true } });
      if (!property) {
        return NextResponse.json({ error: "Referenced property was not found." }, { status: 400 });
      }
      propertyId = property.id;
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

    const inquiry = await db.inquiry.create({
      data: { type, name, email, phone, message, propertyId },
      select: { id: true },
    });

    return NextResponse.json({ id: inquiry.id }, { status: 201 });
  } catch (err) {
    console.error("POST /api/inquiries failed:", err);
    return NextResponse.json({ error: "Failed to submit inquiry. Please try again." }, { status: 500 });
  }
}
