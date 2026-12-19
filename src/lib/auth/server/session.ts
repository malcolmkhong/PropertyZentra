import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { betterAuthServer } from "@/lib/auth/better";
import { db } from "@/lib/core/db";
import { isLicenseVerificationActive, type Role } from "@/lib/auth/permissions";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "USER" | "AGENT" | "ADMIN";
};

type RawSessionUser = { id?: string; name?: string; email?: string; role?: string } | null;

/** Read a session from the active provider without changing guard signatures. */
async function currentRawSessionUser(): Promise<RawSessionUser> {
  try {
    const session = await betterAuthServer.api.getSession({ headers: await headers() });
    return (session?.user as RawSessionUser) ?? null;
  } catch {
    return null;
  }
}
/** Server-side session lookup for layouts/pages. Always re-reads authoritative role in getFreshUser. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const user = await currentRawSessionUser();
  if (!user?.email) return null;
  return {
    id: user.id ?? "",
    name: user.name ?? "",
    email: user.email,
    role: (user.role as SessionUser["role"]) ?? "USER",
  };
}

/**
 * Fresh database user — the AUTHORITATIVE record for permission decisions.
 * Session claims can go stale; guards that protect portal access always use this.
 */
export async function getFreshUser(): Promise<{
  id: string;
  name: string;
  email: string;
  role: Role;
  status: string;
  agentStatus: string;
  agency: string | null;
  avatar: string | null;
  license: string | null;
  licenseVerificationStatus: string;
  licenseVerificationCategory: string | null;
  licenseVerifiedAt: Date | null;
  licenseVerificationExpiresAt: Date | null;
  licenseVerifiedName: string | null;
  licenseVerifiedFirm: string | null;
  licenseVerifiedFirmNo: string | null;
  licenseVerifiedPhotoUrl: string | null;
  licenseVerificationReason: string | null;
} | null> {
  const user = await currentRawSessionUser();
  if (!user?.email) return null;
  const email = user.email.toLowerCase();
  const dbUser = await db.user.findUnique({
    where: { email },
    select: {
      id: true, name: true, email: true, role: true, status: true, agentStatus: true, agency: true, avatar: true,
      license: true, licenseVerificationStatus: true, licenseVerificationCategory: true, licenseVerifiedAt: true,
      licenseVerificationExpiresAt: true, licenseVerifiedName: true, licenseVerifiedFirm: true,
      licenseVerifiedFirmNo: true, licenseVerifiedPhotoUrl: true, licenseVerificationReason: true,
    },
  });
  if (!dbUser) return null;
  return { ...dbUser, role: (dbUser.role as Role) ?? "USER" };
}

/** API guard: returns the session user or a 401/403 response to return immediately. */
export async function requireRole(...roles: SessionUser["role"][]): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const fresh = await getFreshUser();
  if (!fresh) return { user: null, error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  if (fresh.status !== "ACTIVE") return { user: null, error: NextResponse.json({ error: "This account has been suspended." }, { status: 403 }) };
  const user: SessionUser = { id: fresh.id, name: fresh.name, email: fresh.email, role: fresh.role };
  if (roles.length && !roles.includes(user.role)) return { user: null, error: NextResponse.json({ error: "Insufficient permissions" }, { status: 403 }) };
  return { user, error: null };
}

export const requireAdmin = () => requireRole("ADMIN");

/** Authenticated + account not suspended (DB-checked). */
export async function requireActiveUser(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const user = await getFreshUser();
  if (!user) return { user: null, error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  if (user.status !== "ACTIVE") return { user: null, error: NextResponse.json({ error: "This account has been suspended." }, { status: 403 }) };
  return { user, error: null };
}

/** Approved agent guard (DB-checked). */
export async function requireAgent(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const { user, error } = await requireActiveUser();
  if (error) return { user, error };
  if (user.role !== "AGENT" || user.agentStatus !== "APPROVED") return { user: null, error: NextResponse.json({ error: "Agent access required" }, { status: 403 }) };
  return { user, error: null };
}

/** Approved + LPEPH-verified agent guard (DB-checked). */
export async function requireVerifiedAgent(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const { user, error } = await requireAgent();
  if (error) return { user, error };
  if (!isLicenseVerificationActive(user)) {
    return { user: null, error: NextResponse.json({ error: "LPEPH verification required. Verify your registration in Agent Profile." }, { status: 403 }) };
  }
  return { user, error: null };
}

/** Admin guard with fresh DB check. */
export async function requireAdminFresh(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const { user, error } = await requireActiveUser();
  if (error) return { user, error };
  if (user.role !== "ADMIN") return { user: null, error: NextResponse.json({ error: "Admin access required" }, { status: 403 }) };
  return { user, error: null };
}
