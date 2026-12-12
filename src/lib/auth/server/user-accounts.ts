import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";

/**
 * Account lifecycle rules shared by every way in: the register API, the
 * credentials sign-in and Google sign-in. Keep account defaults and sign-in
 * eligibility here so the entry points cannot drift apart.
 */

export type NewUserAccount = {
  name: string;
  email: string;
  /** Plain-text password; omitted for Google sign-ups (an unusable random hash is stored). */
  password?: string;
  phone?: string | null;
  newsletter?: boolean;
  avatar?: string | null;
};

/**
 * Create a self-service USER account (public registration and first-time
 * Google sign-in). Inputs must already be validated; the email is normalised.
 * Throws Prisma P2002 when the email is taken — callers map it to a 409/lookup.
 */
export async function createUserAccount(input: NewUserAccount) {
  const secret = input.password ?? randomBytes(32).toString("base64url");
  return db.user.create({
    data: {
      name: input.name,
      email: input.email.trim().toLowerCase(),
      password: bcrypt.hashSync(secret, 10),
      phone: input.phone || null,
      role: "USER",
      newsletter: input.newsletter ?? false,
      avatar: input.avatar || null,
    },
    select: { id: true, email: true },
  });
}

/**
 * Account-level suspension blocks sign-in entirely (RBAC boundary). Records the
 * blocked attempt for /admin/logs → Security and returns true when blocked.
 */
export async function isSignInBlocked(
  user: { id: string; email: string; role: string; status: string },
  method: "credentials" | "google"
): Promise<boolean> {
  if (user.status === "ACTIVE") return false;
  await auditLog({
    source: "auth",
    action: "signin.blocked",
    level: "WARN",
    message: `Blocked sign-in attempt — account ${user.email} is ${user.status}`,
    meta: { email: user.email, userId: user.id, role: user.role, method, reason: `ACCOUNT_${user.status}` },
  });
  return true;
}
