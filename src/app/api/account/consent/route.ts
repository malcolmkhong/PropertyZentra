import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import { getConsents, setConsent, type ConsentType } from "@/features/consent";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  return NextResponse.json({ consents: await getConsents(user.id) });
}

export async function PUT(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const result = await setConsent(
    user.id,
    (body as any).consentType as ConsentType,
    Boolean((body as any).active),
    typeof (body as any).policyVersion === "string" ? (body as any).policyVersion : "",
    "settings",
  );
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
