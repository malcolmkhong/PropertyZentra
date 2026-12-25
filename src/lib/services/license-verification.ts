/**
 * [INPUT]: depends on public LPEPH BIS search HTML, Prisma User fields, R2 media helpers, and auditLog
 * [OUTPUT]: exports verifyUserLicense, reverifyUserLicense, category/status types, and result shape
 * [POS]: automatic LPEPH verification boundary for applications and agent profiles; no AI or browser automation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { auditLog } from "@/lib/core/audit";
import { db } from "@/lib/core/db";
import { encodeWebpLikeClient, saveWebpUpload } from "@/lib/media/media";
import { ServiceError } from "./service-utils";

export const LICENSE_CATEGORIES = ["FIRM", "MEMBER", "NEGOTIATOR"] as const;
export type LicenseCategory = (typeof LICENSE_CATEGORIES)[number];

export const LICENSE_VERIFICATION_STATUSES = ["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED", "ERROR"] as const;
export type LicenseVerificationStatus = (typeof LICENSE_VERIFICATION_STATUSES)[number];

export type LicenseProfile = {
  status: LicenseVerificationStatus;
  category: LicenseCategory;
  registrationNumber: string;
  verifiedName: string | null;
  verifiedFirm: string | null;
  verifiedFirmNo: string | null;
  verifiedAt: Date | null;
  expiresAt: Date | null;
  photoUrl: string | null;
  reason: string | null;
};

export class LicenseVerificationError extends ServiceError {
  constructor(message: string, status = 400) { super(message, status, { component: "domain:agents" }); }
}

const LPEPH_BIS_URL = "https://bis.lpeph.gov.my/search";
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_PHOTO_BYTES = 25 * 1024 * 1024;

type BisSearchResult = { total: number; data: unknown[] };

type MatchedRecord = {
  registrationNo: string;
  name: string;
  firm: string;
  firmNo: string;
  active: boolean;
  expiryYear: number | null;
  imageUrl: string | null;
};

class BisFetchError extends Error {}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function normalizeKey(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function normalizeRen(value: string): string {
  const compact = normalizeKey(value);
  return /^\d+$/.test(compact) ? `REN${compact}` : compact;
}

function normalizeName(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function parseCategory(raw: unknown): LicenseCategory {
  const value = text(raw).toUpperCase();
  if ((LICENSE_CATEGORIES as readonly string[]).includes(value)) return value as LicenseCategory;
  throw new LicenseVerificationError("Choose one registration type: Firm, Member, or Negotiator.");
}

function parseRegistrationNumber(raw: unknown): string {
  const value = text(raw).replace(/\s+/g, " ");
  if (value.length < 3 || value.length > 60) throw new LicenseVerificationError("Registration number must be 3-60 characters.");
  if (!/^[A-Za-z0-9()/\-\s]+$/.test(value)) throw new LicenseVerificationError("Registration number contains unsupported characters.");
  return value;
}

function registrationQueryVariants(category: LicenseCategory, registrationNumber: string): string[] {
  const raw = registrationNumber.trim();
  if (category === "NEGOTIATOR") {
    const compact = normalizeKey(raw).replace(/^REN/, "");
    return [...new Set([/^\d+$/.test(compact) ? compact : normalizeKey(raw), raw])];
  }
  if (category === "MEMBER") {
    return [...new Set([normalizeKey(raw), raw])];
  }
  const formatted = raw.toUpperCase().replace(/\s+/g, " ").replace(/^([A-Z]+)\s*\(\s*(\d+)\s*\)\s*/, "$1 ($2) ");
  return [...new Set([raw, formatted])];
}

function decodeHtmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function parseYear(value: string): number | null {
  const match = value.match(/\b(20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

function splitFirm(value: string): { name: string; no: string } {
  const match = value.match(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)\s*$/);
  if (!match || match.index === undefined) return { name: value.trim(), no: "" };
  return { name: value.slice(0, match.index).trim(), no: match[1].trim() };
}

async function fetchBis(params: Record<string, string>): Promise<BisSearchResult> {
  const url = new URL(process.env.LPEPH_BIS_BASE_URL?.trim() || LPEPH_BIS_URL);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "PropertyZentra-LPEPH-Verifier/1.0" },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new BisFetchError(error instanceof Error ? error.message : "network error");
  }
  if (!response.ok) throw new BisFetchError(`LPEPH returned HTTP ${response.status}`);

  const body = await response.text();
  const match = body.match(/<div[^>]*data-page="([^"]+)"[^>]*>/);
  if (!match) throw new BisFetchError("LPEPH response payload not found");

  let payload: { props?: { items?: { total?: number; data?: unknown[] } | null } };
  try {
    payload = JSON.parse(decodeHtmlAttr(match[1])) as typeof payload;
  } catch {
    throw new BisFetchError("LPEPH response payload could not be parsed");
  }
  const items = payload.props?.items;
  if (!items) throw new BisFetchError("LPEPH response has no search results");
  return {
    total: Number(items.total ?? 0),
    data: Array.isArray(items.data) ? items.data : [],
  };
}

async function searchBis(category: LicenseCategory, registrationNumber: string): Promise<BisSearchResult> {
  let last: BisSearchResult = { total: 0, data: [] };
  for (const variant of registrationQueryVariants(category, registrationNumber)) {
    const result = await fetchBis({ category: category.toLowerCase(), registration_no: variant });
    if (result.total > 0 || result.data.length > 0) return result;
    last = result;
  }
  return last;
}

function matchRecord(category: LicenseCategory, data: unknown[], registrationNumber: string): MatchedRecord | null {
  if (category === "NEGOTIATOR") {
    const wanted = normalizeRen(registrationNumber);
    for (const item of data) {
      const row = record(item);
      const registrationNo = text(row.negotiator_reg_no_license);
      if (normalizeRen(registrationNo) !== wanted) continue;
      const firm = record(row.firm);
      const statusText = stripHtml(text(row.validity_status_html));
      return {
        registrationNo,
        name: text(row.full_name) || text(row.alias_name),
        firm: text(firm.firm_name),
        firmNo: text(firm.firm_registration_no),
        active: /^active\b/i.test(statusText),
        expiryYear: parseYear(statusText),
        imageUrl: text(row.profilePictureRenPath) || null,
      };
    }
    return null;
  }

  if (category === "MEMBER") {
    const wanted = normalizeKey(registrationNumber);
    const rows = data.flatMap((item) => (Array.isArray(item) ? item.map(record) : [record(item)]));
    for (const row of rows) {
      const registrationNo = text(row.license_no);
      if (normalizeKey(registrationNo) !== wanted) continue;
      const firmValue = text(row.firm);
      const firm = splitFirm(firmValue);
      const statusCode = Number(row.status);
      return {
        registrationNo,
        name: text(row.name),
        firm: firm.name || firmValue,
        firmNo: firm.no,
        active: statusCode === 1 || statusCode === 2,
        expiryYear: null,
        imageUrl: null,
      };
    }
    return null;
  }

  const wanted = normalizeKey(registrationNumber);
  for (const item of data) {
    const row = record(item);
    const registrationNo = text(row.firm_registration_no);
    if (normalizeKey(registrationNo) !== wanted) continue;
    const firmName = text(row.firm_name);
    return {
      registrationNo,
      name: firmName,
      firm: firmName,
      firmNo: registrationNo,
      active: Number(row.status_id) === 7,
      expiryYear: null,
      imageUrl: null,
    };
  }
  return null;
}

function expiryFor(record: MatchedRecord, now: Date): Date {
  if (record.expiryYear) return new Date(Date.UTC(record.expiryYear, 11, 31, 23, 59, 59, 999));
  const expires = new Date(now);
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  return expires;
}

async function importPhoto(imageUrl: string | null, userId: string): Promise<string | null> {
  if (!imageUrl) return null;
  try {
    const response = await fetch(imageUrl, {
      headers: { Accept: "image/*", "User-Agent": "PropertyZentra-LPEPH-Verifier/1.0" },
      redirect: "follow",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("image/")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_PHOTO_BYTES) return null;
    const encoded = await encodeWebpLikeClient(bytes);
    const fileName = `agent-lpeph-${userId.slice(-8).toLowerCase()}-${Date.now()}.webp`;
    return await saveWebpUpload(new Uint8Array(encoded.bytes), fileName, "LPEPH profile photo");
  } catch (error) {
    console.warn("LPEPH profile photo import skipped:", error instanceof Error ? error.message : error);
    return null;
  }
}

async function saveOutcome(
  userId: string,
  category: LicenseCategory,
  registrationNumber: string,
  outcome: {
    status: LicenseVerificationStatus;
    reason: string | null;
    matched?: MatchedRecord | null;
    verifiedAt?: Date | null;
    expiresAt?: Date | null;
    photoUrl?: string | null;
  },
): Promise<LicenseProfile> {
  const matched = outcome.matched ?? null;
  const verified = outcome.status === "VERIFIED";
  const data: {
    licenseVerificationStatus: LicenseVerificationStatus;
    licenseVerificationReason: string | null;
    licenseVerifiedAt: Date | null;
    licenseVerificationExpiresAt: Date | null;
    licenseVerifiedName: string | null;
    licenseVerifiedFirm: string | null;
    licenseVerifiedFirmNo: string | null;
    licenseVerifiedPhotoUrl: string | null;
    license?: string;
    agency?: string;
  } = {
    licenseVerificationStatus: outcome.status,
    licenseVerificationReason: outcome.reason,
    licenseVerifiedAt: outcome.verifiedAt ?? null,
    licenseVerificationExpiresAt: outcome.expiresAt ?? null,
    licenseVerifiedName: matched?.name ?? null,
    licenseVerifiedFirm: matched?.firm ?? null,
    licenseVerifiedFirmNo: matched?.firmNo || null,
    licenseVerifiedPhotoUrl: outcome.photoUrl ?? null,
  };
  if (verified && matched) {
    if (matched.registrationNo) data.license = matched.registrationNo;
    if (matched.firm) data.agency = matched.firm;
  }
  await db.user.update({ where: { id: userId }, data });
  return {
    status: outcome.status,
    category,
    registrationNumber: matched?.registrationNo || registrationNumber,
    verifiedName: matched?.name ?? null,
    verifiedFirm: matched?.firm ?? null,
    verifiedFirmNo: matched?.firmNo || null,
    verifiedAt: outcome.verifiedAt ?? null,
    expiresAt: outcome.expiresAt ?? null,
    photoUrl: outcome.photoUrl ?? null,
    reason: outcome.reason,
  };
}

async function writeAudit(input: {
  userId: string;
  email: string;
  category: LicenseCategory;
  registrationNumber: string;
  result: LicenseProfile;
  actor?: { id: string; name: string; via?: "ai_chat" };
}): Promise<void> {
  const admin = input.actor;
  await auditLog({
    source: admin ? "admin" : "auth",
    action: admin ? "license_verification_recheck" : "license_verification",
    message: `LPEPH verification ${input.result.status} for ${input.email}`,
    meta: {
      userId: input.userId,
      category: input.category,
      registrationNumber: input.registrationNumber,
      status: input.result.status,
      reason: input.result.reason,
      ...(admin ? { adminId: admin.id, by: admin.name, ...(admin.via ? { via: admin.via } : {}) } : {}),
    },
  });
}

export async function verifyUserLicense(input: {
  userId: string;
  category: unknown;
  registrationNumber: unknown;
  actor?: { id: string; name: string; via?: "ai_chat" };
}): Promise<LicenseProfile> {
  const category = parseCategory(input.category);
  const registrationNumber = parseRegistrationNumber(input.registrationNumber);
  const user = await db.user.findUnique({
    where: { id: input.userId },
    select: {
      id: true, name: true, email: true, role: true, agency: true, license: true, licenseVerificationCategory: true,
      licenseVerificationStatus: true, licenseVerifiedAt: true, licenseVerificationExpiresAt: true,
      licenseVerifiedName: true, licenseVerifiedFirm: true, licenseVerifiedFirmNo: true, licenseVerifiedPhotoUrl: true,
    },
  });
  if (!user) throw new LicenseVerificationError("Account not found.", 404);
  if (user.role === "ADMIN") throw new LicenseVerificationError("Administrator accounts do not need LPEPH verification.");

  const prev = { verifiedAt: user.licenseVerifiedAt, expiresAt: user.licenseVerificationExpiresAt, name: user.licenseVerifiedName, firm: user.licenseVerifiedFirm, firmNo: user.licenseVerifiedFirmNo, photo: user.licenseVerifiedPhotoUrl };
  const retained = user.licenseVerificationStatus === "VERIFIED" && !!prev.expiresAt && prev.expiresAt.getTime() > Date.now();
  // Keep the last verified snapshot in flight so a LPEPH outage never erases proof already checked.
  await db.user.update({
    where: { id: user.id },
    data: { license: registrationNumber, licenseVerificationCategory: category, licenseVerificationStatus: "PENDING", licenseVerificationReason: null },
  });
  let bis: BisSearchResult;
  try {
    bis = await searchBis(category, registrationNumber);
  } catch (error) {
    const reason = "LPEPH service is unavailable. Previous verification retained; try again later.";
    if (retained) {
      const restored = await db.user.updateMany({ where: { id: user.id, license: registrationNumber, licenseVerificationStatus: "PENDING" }, data: { licenseVerificationStatus: "VERIFIED", licenseVerificationReason: reason } });
      if (restored.count > 0) {
        const result: LicenseProfile = { status: "VERIFIED", category, registrationNumber, verifiedName: prev.name, verifiedFirm: prev.firm, verifiedFirmNo: prev.firmNo, verifiedAt: prev.verifiedAt, expiresAt: prev.expiresAt, photoUrl: prev.photo, reason };
        await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
        console.warn("LPEPH verification failed; previous verification retained:", error instanceof Error ? error.message : error);
        return result;
      }
    }
    const matched = prev.name ? { registrationNo: registrationNumber, name: prev.name, firm: prev.firm ?? "", firmNo: prev.firmNo ?? "", active: true, expiryYear: prev.expiresAt ? prev.expiresAt.getUTCFullYear() : null, imageUrl: prev.photo } : null;
    const result = await saveOutcome(user.id, category, registrationNumber, { status: "ERROR", reason: "LPEPH service is unavailable. Please retry.", matched, verifiedAt: prev.verifiedAt, expiresAt: prev.expiresAt, photoUrl: prev.photo });
    await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
    console.warn("LPEPH verification failed:", error instanceof Error ? error.message : error);
    return result;
  }

  const latest = await db.user.findUnique({
    where: { id: user.id },
    select: { license: true, licenseVerificationCategory: true, licenseVerificationStatus: true },
  });
  if (
    !latest ||
    latest.license !== registrationNumber ||
    latest.licenseVerificationCategory !== category ||
    latest.licenseVerificationStatus !== "PENDING"
  ) {
    return {
      status: "ERROR",
      category,
      registrationNumber,
      verifiedName: null,
      verifiedFirm: null,
      verifiedFirmNo: null,
      verifiedAt: null,
      expiresAt: null,
      photoUrl: null,
      reason: "Registration changed while checking. Please retry.",
    };
  }

  const matched = matchRecord(category, bis.data, registrationNumber);
  if (!matched) {
    const result = await saveOutcome(user.id, category, registrationNumber, {
      status: "REJECTED",
      reason: `Registration number not found in LPEPH ${category.toLowerCase()} records.`,
    });
    await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
    return result;
  }

  if (!matched.active) {
    const result = await saveOutcome(user.id, category, registrationNumber, {
      status: "REJECTED",
      reason: "This registration is not active in LPEPH.",
      matched,
    });
    await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
    return result;
  }

  if (category === "FIRM") {
    const expectedFirm = normalizeName(user.agency || user.name);
    if (!expectedFirm || expectedFirm !== normalizeName(matched.name)) {
      const result = await saveOutcome(user.id, category, registrationNumber, {
        status: "REJECTED",
        reason: "LPEPH firm name differs — update your agency/company name to match LPEPH and recheck.",
        matched,
      });
      await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
      return result;
    }
  } else if (normalizeName(user.name) !== normalizeName(matched.name)) {
    const result = await saveOutcome(user.id, category, registrationNumber, {
      status: "REJECTED",
      reason: "LPEPH name differs — update your account name to match LPEPH and recheck.",
      matched,
    });
    await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
    return result;
  }

  const verifiedAt = new Date();
  const expiresAt = expiryFor(matched, verifiedAt);
  const photoUrl = category === "NEGOTIATOR" ? await importPhoto(matched.imageUrl, user.id) : null;
  const result = await saveOutcome(user.id, category, registrationNumber, {
    status: "VERIFIED",
    reason: null,
    matched,
    verifiedAt,
    expiresAt,
    photoUrl,
  });
  await writeAudit({ userId: user.id, email: user.email, category, registrationNumber, result, actor: input.actor });
  return result;
}

export async function reverifyUserLicense(userId: string, actor: { id: string; name: string; via?: "ai_chat" }): Promise<LicenseProfile> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { license: true, licenseVerificationCategory: true, licenseVerificationStatus: true },
  });
  if (!user) throw new LicenseVerificationError("Agent not found.", 404);
  if (!user.license || !user.licenseVerificationCategory) {
    throw new LicenseVerificationError("This agent has no saved LPEPH registration to recheck.");
  }
  return verifyUserLicense({
    userId,
    category: user.licenseVerificationCategory,
    registrationNumber: user.license,
    actor,
  });
}

