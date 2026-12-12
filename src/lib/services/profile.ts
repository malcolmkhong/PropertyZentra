/**
 * Own-profile updates — the account profile (PATCH /api/account) and the agent business
 * profile (PUT /api/agent/profile). Also used by the AI profile_update tool, which only
 * ever acts on the signed-in user. Email, password and role are never changed here.
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";

/** A refused update; message is safe to show (HTTP 400). */
export class ProfileError extends ServiceError {}

export const NOTIFICATION_FLAGS = ["emailNotifications", "priceAlertEmails", "newsletter", "notifyEnquiry", "notifyAppointment", "notifyListing", "notifyAccount"] as const;

export const PROFILE_SELECT = {
  id: true, name: true, email: true, phone: true, role: true, bio: true, agency: true, avatar: true,
  emailNotifications: true, priceAlertEmails: true, newsletter: true, notifyEnquiry: true,
  notifyAppointment: true, notifyListing: true, notifyAccount: true,
} as const;

type Body = Record<string, unknown>;

/** PATCH /api/account rules: any of name (2-80), phone (<=20), bio (<=600), agency (<=80) and the boolean notification flags. */
export async function updateAccountProfile(userId: string, body: Body) {
  const data: Record<string, string | boolean | null> = {};
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  if (body.name !== undefined) {
    const name = text(body.name);
    if (name.length < 2 || name.length > 80) throw new ProfileError("Name must be between 2 and 80 characters.");
    data.name = name;
  }
  if (body.phone !== undefined) {
    const phone = text(body.phone);
    if (phone.length > 20) throw new ProfileError("Phone number must be 20 characters or fewer.");
    data.phone = phone || null;
  }
  if (body.bio !== undefined) {
    const bio = text(body.bio);
    if (bio.length > 600) throw new ProfileError("Bio must be 600 characters or fewer.");
    data.bio = bio || null;
  }
  if (body.agency !== undefined) {
    const agency = text(body.agency);
    if (agency.length > 80) throw new ProfileError("Agency name must be 80 characters or fewer.");
    data.agency = agency || null;
  }
  for (const key of NOTIFICATION_FLAGS) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== "boolean") throw new ProfileError(`${key} must be true or false.`);
      data[key] = body[key] as boolean;
    }
  }
  if (Object.keys(data).length === 0) throw new ProfileError("Nothing to update.");
  return db.user.update({ where: { id: userId }, data, select: PROFILE_SELECT });
}

/** PUT /api/agent/profile rules (full replace): name 2-80 required, phone <=40, agency, license, bio (cut at 2000), avatar. */
export async function updateAgentProfile(userId: string, body: Body) {
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const name = text(body.name);
  if (name.length < 2 || name.length > 80) throw new ProfileError("Name must be 2-80 characters.");
  const phone = text(body.phone);
  if (phone.length > 40) throw new ProfileError("Phone number is too long.");
  const bio = text(body.bio).slice(0, 2000);
  return db.user.update({
    where: { id: userId },
    data: { name, phone: phone || null, agency: text(body.agency) || null, license: text(body.license) || null, bio: bio || null, avatar: text(body.avatar) || null },
    select: { id: true, name: true, phone: true, agency: true, license: true, bio: true, avatar: true },
  });
}
