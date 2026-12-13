import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { CONSENT_POLICY_VERSION, CONSENT_TYPES } from "@/features/consent";

/**
 * Account lifecycle rules shared by every way in: the register API, the
 * credentials sign-in and Google sign-in. Better Auth stores credentials in
 * Account rows; User.password remains for legacy compatibility and audits.
 */

export type NewUserAccount = {
  name: string;
  email: string;
  /** Plain-text password; omitted for Google sign-ups (no credential account). */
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
  const email = input.email.trim().toLowerCase();
  const passwordHash = input.password ? await bcrypt.hash(input.password, 10) : null;
  return db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: input.name,
        email,
        password: passwordHash ?? bcrypt.hashSync(randomBytes(32).toString("base64url"), 10),
        phone: input.phone || null,
        role: "USER",
        newsletter: input.newsletter ?? false,
        avatar: input.avatar || null,
      },
      select: { id: true, email: true },
    });
    if (passwordHash) {
      await tx.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: passwordHash,
        },
      });
    }
    // Consent starts granted (opt-out). The member can withdraw it any time on
    // Account → AI & data consent; the AI runtime fails closed without it.
    const consentRows = (tx as unknown as { aiDataConsent?: any }).aiDataConsent;
    if (consentRows) {
      for (const consentType of CONSENT_TYPES) {
        await consentRows.create({
          data: {
            userId: user.id,
            consentType,
            status: "ACTIVE",
            policyVersion: CONSENT_POLICY_VERSION,
            source: "registration",
            grantedAt: new Date(),
          },
        });
      }
    }
    return user;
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
