import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireActiveUser } from "@/lib/session";

const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

const PROFILE_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  bio: true,
  agency: true,
  avatar: true,
  emailNotifications: true,
  priceAlertEmails: true,
  newsletter: true,
  notifyEnquiry: true,
  notifyAppointment: true,
  notifyListing: true,
  notifyAccount: true,
} as const;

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
 * body: any of { name, phone, bio, agency, emailNotifications, priceAlertEmails, newsletter }
 * 200 -> updated profile
 */
export async function PATCH(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const data: {
      name?: string;
      phone?: string | null;
      bio?: string | null;
      agency?: string | null;
      emailNotifications?: boolean;
      priceAlertEmails?: boolean;
      newsletter?: boolean;
      notifyEnquiry?: boolean;
      notifyAppointment?: boolean;
      notifyListing?: boolean;
      notifyAccount?: boolean;
    } = {};

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length < 2 || name.length > 80) return bad("Name must be between 2 and 80 characters.");
      data.name = name;
    }
    if (body.phone !== undefined) {
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (phone.length > 20) return bad("Phone number must be 20 characters or fewer.");
      data.phone = phone || null;
    }
    if (body.bio !== undefined) {
      const bio = typeof body.bio === "string" ? body.bio.trim() : "";
      if (bio.length > 600) return bad("Bio must be 600 characters or fewer.");
      data.bio = bio || null;
    }
    if (body.agency !== undefined) {
      const agency = typeof body.agency === "string" ? body.agency.trim() : "";
      if (agency.length > 80) return bad("Agency name must be 80 characters or fewer.");
      data.agency = agency || null;
    }
    for (const key of [
      "emailNotifications",
      "priceAlertEmails",
      "newsletter",
      "notifyEnquiry",
      "notifyAppointment",
      "notifyListing",
      "notifyAccount",
    ] as const) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== "boolean") return bad(`${key} must be true or false.`);
        data[key] = body[key];
      }
    }

    if (Object.keys(data).length === 0) return bad("Nothing to update.");

    const owner =
      (user.id ? await db.user.findUnique({ where: { id: user.id }, select: { id: true } }) : null) ??
      (await db.user.findUnique({ where: { email: user.email }, select: { id: true } }));
    if (!owner) return NextResponse.json({ error: "Account not found." }, { status: 404 });

    const updated = await db.user.update({
      where: { id: owner.id },
      data,
      select: PROFILE_SELECT,
    });

    return NextResponse.json(publicUser(updated));
  } catch (e) {
    console.error("[api/account] PATCH failed:", e);
    return NextResponse.json({ error: "Could not update your profile." }, { status: 500 });
  }
}
