import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: "USER" | "AGENT" | "ADMIN";
};

/** Server-side session lookup for layouts/pages. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const u = session.user as { id?: string; name?: string; email: string; role?: string };
  return {
    id: u.id ?? "",
    name: u.name ?? "",
    email: u.email,
    role: (u.role as SessionUser["role"]) ?? "USER",
  };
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
export const requireAnyUser = () => requireRole("USER", "AGENT", "ADMIN");
