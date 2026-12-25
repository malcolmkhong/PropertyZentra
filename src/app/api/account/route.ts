import { serviceErrorBody } from "@/lib/core/validation";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireActiveUser } from "@/lib/auth/server/session";
import { PROFILE_SELECT, ProfileError, updateAccountProfile } from "@/lib/services/profile";

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

const publicUser = (u: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  bio: string | null;
  agency: string | null;
  avatar: string | null;
  emailNotifications: boolean;
  priceAlertEmails: boolean;
  newsletter: boolean;
  notifyEnquiry: boolean;
  notifyAppointment: boolean;
  notifyListing: boolean;
  notifyAccount: boolean;
  _count?: { savedProperties: number; savedAreas: number; savedSearches: number; priceAlerts: number };
}) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  phone: u.phone,
  role: u.role,
  bio: u.bio,
  agency: u.agency,
  avatar: u.avatar,
  emailNotifications: u.emailNotifications,
  priceAlertEmails: u.priceAlertEmails,
  newsletter: u.newsletter,
  notifyEnquiry: u.notifyEnquiry,
  notifyAppointment: u.notifyAppointment,
  notifyListing: u.notifyListing,
  notifyAccount: u.notifyAccount,
  ...(u._count
    ? {
        counts: {
          savedProperties: u._count.savedProperties,
          savedAreas: u._count.savedAreas,
          savedSearches: u._count.savedSearches,
          alerts: u._count.priceAlerts,
        },
      }
    : {}),
});

/**
 * GET /api/account -> profile + save counts
 */
export async function GET() {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const select = { ...PROFILE_SELECT, _count: { select: { savedProperties: true, savedAreas: true, savedSearches: true, priceAlerts: true } } };
    const profile =
      (user.id ? await db.user.findUnique({ where: { id: user.id }, select }) : null) ??
      (await db.user.findUnique({ where: { email: user.email }, select }));
    if (!profile) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    return NextResponse.json(publicUser(profile));
  } catch (e) {
    console.error("[api/account] GET failed:", e);
    return NextResponse.json({ error: "Could not load your profile." }, { status: 500 });
  }
}

/**
 * PATCH /api/account
 * body: any of { name, phone, bio, agency, emailNotifications, priceAlertEmails, newsletter, notify* }
 * 200 -> updated profile
 */
export async function PATCH(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const owner =
      (user.id ? await db.user.findUnique({ where: { id: user.id }, select: { id: true } }) : null) ??
      (await db.user.findUnique({ where: { email: user.email }, select: { id: true } }));
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    // rules in src/lib/services/profile.ts
    const updated = await updateAccountProfile(owner.id, body);

    return NextResponse.json(publicUser(updated));
  } catch (e) {
    const refused = serviceErrorBody(e);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    console.error("[api/account] PATCH failed:", e);
    return NextResponse.json({ error: "Could not update your profile." }, { status: 500 });
  }
}
