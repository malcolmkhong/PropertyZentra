import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/server/session";
import { submitEnquiry, type EnquiryRequest } from "@/lib/services/enquiries";
import { serviceErrorBody } from "@/lib/core/validation";

export const dynamic = "force-dynamic";

/**
 * POST /api/inquiries
 * body: { type: GENERAL|VIEWING|REPORT|AGENT_CONTACT, name, email, phone?, message, propertyId? }
 * Returns 201 { id }
 *
 * Flow (rules in services/enquiries): the enquiry is routed to the listing's agent when tied to a
 * property, so the Agent Portal inbox can manage it. Registered users get the enquiry attached to
 * their account; the original message becomes the first entry of the thread. The agent receives an
 * in-portal notification. An identical email + message within the same minute is rejected (429).
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as EnquiryRequest | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const sessionUser = await getSessionUser();
    const { id } = await submitEnquiry(body, sessionUser ? { id: sessionUser.id, email: sessionUser.email } : null);
    return NextResponse.json({ id }, { status: 201 });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("POST /api/inquiries failed:", err);
    return NextResponse.json({ error: "Failed to submit inquiry. Please try again." }, { status: 500 });
  }
}
