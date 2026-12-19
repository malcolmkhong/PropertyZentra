/**
 * [INPUT]: depends on public property status list from property-filters
 * [OUTPUT]: exports PUBLIC_PROPERTY_STATUSES and toPublicProperty for public property reads
 * [POS]: shared visibility boundary for public property pages and API routes; strips moderation and internal fields
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { PUBLIC_PROPERTY_STATUSES } from "@/lib/property/client/property-filters";
import { isLicenseVerificationActive } from "@/lib/auth/permissions";

export { PUBLIC_PROPERTY_STATUSES };

/** Remove internal moderation and source fields before a property leaves the server or public API. */
export function toPublicProperty<T extends { reviewNote?: unknown; source?: unknown; project?: unknown }>(
  property: T,
): Omit<T, "reviewNote" | "source"> {
  const { reviewNote: _reviewNote, source: _source, project, ...publicProperty } = property;
  if (project && typeof project === "object" && !Array.isArray(project)) {
    const { source: _projectSource, ...publicProject } = project as Record<string, unknown>;
    return { ...publicProperty, project: publicProject } as Omit<T, "reviewNote" | "source">;
  }
  return { ...publicProperty, ...(project !== undefined ? { project } : {}) } as Omit<T, "reviewNote" | "source">;
}

/** Public agent projection: badge only while LPEPH verification is active; contact details hidden otherwise. */
export function toPublicAgent<T extends {
  licenseVerificationStatus?: unknown;
  licenseVerificationExpiresAt?: unknown;
  licenseVerifiedAt?: unknown;
  email?: unknown;
  phone?: unknown;
  license?: unknown;
}>(
  agent: T | null | undefined,
): (Omit<T, "licenseVerificationStatus" | "licenseVerificationExpiresAt" | "licenseVerifiedAt" | "email" | "phone" | "license"> & {
  verified: boolean;
  verifiedAt: Date | string | null;
  email: string | null;
  phone: string | null;
  license: string | null;
}) | null {
  if (!agent) return null;
  const {
    licenseVerificationStatus: _s,
    licenseVerificationExpiresAt: _e,
    licenseVerifiedAt,
    email,
    phone,
    license,
    ...rest
  } = agent;
  const verified = isLicenseVerificationActive(agent as { licenseVerificationStatus?: string | null; licenseVerificationExpiresAt?: Date | string | null });
  return {
    ...(rest as Omit<T, "licenseVerificationStatus" | "licenseVerificationExpiresAt" | "licenseVerifiedAt" | "email" | "phone" | "license">),
    verified,
    verifiedAt: verified ? ((licenseVerifiedAt as Date | string | null | undefined) ?? null) : null,
    email: verified ? ((email as string | null | undefined) ?? null) : null,
    phone: verified ? ((phone as string | null | undefined) ?? null) : null,
    license: verified ? ((license as string | null | undefined) ?? null) : null,
  };
}
