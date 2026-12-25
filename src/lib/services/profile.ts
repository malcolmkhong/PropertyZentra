/**
 * Own-profile updates — the account profile (PATCH /api/account) and the agent business
 * profile (PUT /api/agent/profile). Also used by the AI profile_update tool, which only
 * ever acts on the signed-in user. Email, password and role are never changed here.
 */
/**
 * [INPUT]: depends on Prisma User, ServiceError and agency membership detach helper; reads current agency/license before profile updates
 * [OUTPUT]: exports updateAccountProfile, updateAgentProfile, notification flags, PROFILE_SELECT, and ProfileError; agency edits revoke the old agency membership
 * [POS]: own-profile update rules shared by API routes and account AI tools; resets LPEPH verification on agency/license change
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { ServiceError } from "./service-utils";
import { db } from "@/lib/core/db";
import { detachAgencyMembership } from "@/features/memory/agency";

/** A refused update; message is safe to show (HTTP 400). */
export class ProfileError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:account" }); }
}

export const NOTIFICATION_FLAGS = ["emailNotifications", "priceAlertEmails", "newsletter", "notifyEnquiry", "notifyAppointment", "notifyListing", "notifyAccount"] as const;

export const PROFILE_SELECT = {
  id: true, name: true, email: true, phone: true, role: true, bio: true, agency: true, avatar: true,
  emailNotifications: true, priceAlertEmails: true, newsletter: true, notifyEnquiry: true,
  notifyAppointment: true, notifyListing: true, notifyAccount: true,
} as const;

type Body = Record<string, unknown>;

/** PATCH /api/account rules: any of name (2-80), phone (<=20), bio (<=600), agency (<=80) and the boolean notification flags. */
export async function updateAccountProfile(userId: string, body: Body) {
  const existing = await db.user.findUnique({
    where: { id: userId },
    select: { role: true, name: true, agency: true, license: true, licenseVerificationStatus: true },
  });
  if (!existing) throw new ProfileError("Account not found.", 404);
  const data: Record<string, string | boolean | null> = {};
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  let agencyChanged = false;
  let nameChanged = false;
  if (body.name !== undefined) {
    const name = text(body.name);
    if (name.length < 2 || name.length > 80) throw new ProfileError("Name must be between 2 and 80 characters.");
    data.name = name;
    nameChanged = name !== existing.name;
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
    agencyChanged = (agency || null) !== existing.agency;
  }
  for (const key of NOTIFICATION_FLAGS) {
    if (body[key] !== undefined) {
      if (typeof body[key] !== "boolean") throw new ProfileError(`${key} must be true or false.`);
      data[key] = body[key] as boolean;
    }
  }
  if (existing.role === "AGENT" && agencyChanged) resetLicenseVerification(data, "Agency changed; re-verify with LPEPH.");
  if (nameChanged && existing.role !== "ADMIN" && existing.licenseVerificationStatus && existing.licenseVerificationStatus !== "UNVERIFIED") {
    resetLicenseVerification(data, "Name changed; re-verify with LPEPH.");
  }
  if (Object.keys(data).length === 0) throw new ProfileError("Nothing to update.");
  const updated = await db.user.update({ where: { id: userId }, data, select: PROFILE_SELECT });
  if (existing.role === "AGENT" && agencyChanged) await detachAgencyMembership(userId);
  return updated;
}

function resetLicenseVerification(data: Record<string, unknown>, reason: string) {
  data.licenseVerificationStatus = "UNVERIFIED";
  data.licenseVerificationReason = reason;
  data.licenseVerifiedAt = null;
  data.licenseVerificationExpiresAt = null;
  data.licenseVerifiedName = null;
  data.licenseVerifiedFirm = null;
  data.licenseVerifiedFirmNo = null;
  data.licenseVerifiedPhotoUrl = null;
}

/** PUT /api/agent/profile rules: supplied fields update; name 2-80, phone <=40, agency <=120, license 3-60, bio cut at 2000, avatar. */
export async function updateAgentProfile(userId: string, body: Body) {
  const existing = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, phone: true, agency: true, license: true, bio: true, avatar: true, name: true, licenseVerificationStatus: true },
  });
  if (!existing) throw new ProfileError("Account not found.", 404);
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const data: Record<string, string | null> = {};
  let nameChanged = false;
  if (body.name !== undefined) {
    const name = text(body.name);
    if (name.length < 2 || name.length > 80) throw new ProfileError("Name must be 2-80 characters.");
    data.name = name;
    nameChanged = name !== existing.name;
  }
  if (body.phone !== undefined) {
    const phone = text(body.phone);
    if (phone.length > 40) throw new ProfileError("Phone number is too long.");
    data.phone = phone || null;
  }
  if (body.bio !== undefined) data.bio = text(body.bio).slice(0, 2000) || null;
  if (body.avatar !== undefined) {
    const avatar = text(body.avatar);
    if (avatar && !(avatar.startsWith("/api/media/") || avatar.startsWith("/uploads/") || avatar.startsWith("/images/") || /^https:\/\/lh3\.googleusercontent\.com\//.test(avatar))) {
      throw new ProfileError("Avatar must be an uploaded image or a Google profile photo.");
    }
    data.avatar = avatar || null;
  }
  let nextAgency = existing.agency;
  let nextLicense = existing.license;
  if (body.agency !== undefined) {
    const agency = text(body.agency);
    if (agency.length > 120) throw new ProfileError("Agency name must be 120 characters or fewer.");
    data.agency = agency || null;
    nextAgency = agency || null;
  }
  if (body.license !== undefined) {
    const license = text(body.license);
    if (license && (license.length < 3 || license.length > 60)) throw new ProfileError("License must be 3-60 characters.");
    data.license = license || null;
    nextLicense = license || null;
  }
  if (nextAgency !== existing.agency || nextLicense !== existing.license) {
    resetLicenseVerification(data, "Registration or agency changed; re-verify with LPEPH.");
  }
  if (nameChanged && existing.licenseVerificationStatus && existing.licenseVerificationStatus !== "UNVERIFIED") {
    resetLicenseVerification(data, "Name changed; re-verify with LPEPH.");
  }
  if (Object.keys(data).length === 0) throw new ProfileError("Nothing to update.");
  const updated = await db.user.update({
    where: { id: userId },
    data,
    select: {
      id: true, name: true, phone: true, agency: true, license: true, bio: true, avatar: true,
      licenseVerificationStatus: true, licenseVerificationCategory: true, licenseVerifiedAt: true,
      licenseVerificationExpiresAt: true, licenseVerifiedName: true, licenseVerifiedFirm: true,
      licenseVerifiedFirmNo: true, licenseVerifiedPhotoUrl: true, licenseVerificationReason: true,
    },
  });
  if (nextAgency !== existing.agency) await detachAgencyMembership(userId);
  return updated;
}
