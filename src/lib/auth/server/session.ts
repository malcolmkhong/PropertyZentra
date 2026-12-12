import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth/server/auth";
import { NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import type { Role } from "@/lib/auth/permissions";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "USER" | "AGENT" | "ADMIN";
};

/** Server-side session lookup for layouts/pages (JWT claims — fast, may lag role changes). */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const sessionUser = session.user as { id?: string; name?: string; email: string; role?: string };
  return {
    id: sessionUser.id ?? "",
    name: sessionUser.name ?? "",
    email: sessionUser.email,
    role: (sessionUser.role as SessionUser["role"]) ?? "USER",
  };
}

/**
 * Fresh database user — the AUTHORITATIVE record for permission decisions.
 * JWT claims can go stale (e.g. an agent suspended mid-session); guards that
 * protect portal access must always use this.
 */
export async function getFreshUser(): Promise<{
  id: string;
  name: string;
  email: string;
  role: Role;
  status: string;
  agentStatus: string;
  avatar: string | null;
} | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const email = session.user.email.toLowerCase();
  const user = await db.user.findUnique({
    where: { email },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      agentStatus: true,
      avatar: true,
    },
  });
  if (!user) return null;
  return { ...user, role: (user.role as Role) ?? "USER" };
}

/** API guard: returns the session user or a 401/403 response to return immediately. */
export async function requireRole(...roles: SessionUser["role"][]): Promise<
  { user: SessionUser; error: null } | { user: null; error: NextResponse }
> {
  const user = await getSessionUser();
  if (!user) {
    return { user: null, error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  }
  if (roles.length && !roles.includes(user.role)) {
    return { user: null, error: NextResponse.json({ error: "Insufficient permissions" }, { status: 403 }) };
  }
  return { user, error: null };
}

export const requireAdmin = () => requireRole("ADMIN");

/**
 * Authenticated + account not suspended (DB-checked). Baseline guard for all
 * personal-account APIs (saved items, notifications, own enquiries...).
 */
export async function requireActiveUser(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const user = await getFreshUser();
  if (!user) {
    return { user: null, error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  }
  if (user.status !== "ACTIVE") {
    return { user: null, error: NextResponse.json({ error: "This account has been suspended." }, { status: 403 }) };
  }
  return { user, error: null };
}

/**
 * Approved agent guard (DB-checked): role AGENT, account ACTIVE, agentStatus
 * APPROVED. Protects the entire Agent Portal — suspension takes effect
 * immediately even with a valid JWT.
 */
export async function requireAgent(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const { user, error } = await requireActiveUser();
  if (error) return { user, error };
  if (user.role !== "AGENT" || user.agentStatus !== "APPROVED") {
    return { user: null, error: NextResponse.json({ error: "Agent access required" }, { status: 403 }) };
  }
  return { user, error: null };
}

/** Admin guard with fresh DB check (suspended admins lose access immediately). */
export async function requireAdminFresh(): Promise<
  { user: NonNullable<Awaited<ReturnType<typeof getFreshUser>>>; error: null } | { user: null; error: NextResponse }
> {
  const { user, error } = await requireActiveUser();
  if (error) return { user, error };
  if (user.role !== "ADMIN") {
    return { user: null, error: NextResponse.json({ error: "Admin access required" }, { status: 403 }) };
  }
  return { user, error: null };
}
