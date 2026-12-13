import type { Provider } from "next-auth/providers/index";
import GoogleProvider, { type GoogleProfile } from "next-auth/providers/google";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { createUserAccount, isSignInBlocked } from "@/lib/auth/server/user-accounts";
import { LOGIN_ERROR_CODES } from "@/lib/auth/permissions";

/**
 * Google sign-in without the Prisma adapter: JWT sessions stay the only
 * session store and accounts are matched by verified email. The feature is
 * OFF until both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
 */

export function isGoogleAuthEnabled(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function googleProviders(): Provider[] {
  if (!isGoogleAuthEnabled()) return [];
  return [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    }),
  ];
}

const errorRedirect = (code: string) => `/login?error=${code}`;

/** Name for a new account: Google display name, else the email's local part (2-80 chars like registration). */
function accountName(profile: Partial<GoogleProfile>, email: string): string {
  const candidates = [profile.name, email.split("@")[0]].map((s) => (s ?? "").trim().slice(0, 80));
  return candidates.find((s) => s.length >= 2) ?? "PropertyZentra member";
}

/**
 * NextAuth `signIn` callback for Google. Accepts only verified Google emails;
 * an existing account with that email signs in as itself (any role), a new
 * email gets a normal USER account. Suspended accounts are blocked.
 * Returns true to continue or a `/login?error=` redirect.
 */
export async function googleSignIn(profile: Partial<GoogleProfile> | undefined): Promise<true | string> {
  const email = (profile?.email ?? "").trim().toLowerCase();
  if (!profile || !email || profile.email_verified !== true) {
    await auditLog({
      source: "auth",
      action: "signin.failed",
      level: "WARN",
      message: `Rejected Google sign-in — email ${email || "(none)"} is not verified by Google`,
      meta: { email, method: "google", reason: "GOOGLE_EMAIL_UNVERIFIED" },
    });
    return errorRedirect(LOGIN_ERROR_CODES.googleUnverified);
  }

  const user = await findGoogleAccount(email);
  if (user) {
    return (await isSignInBlocked(user, "google")) ? errorRedirect(LOGIN_ERROR_CODES.suspended) : true;
  }

  try {
    await createUserAccount({ name: accountName(profile, email), email, avatar: profile.picture });
  } catch (e) {
    // Concurrent first sign-in created it already — fall through to that account.
    if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
  }
  return true;
}

/** The PropertyZentra account behind a (verified, normalised) Google email. */
export function findGoogleAccount(email: string) {
  return db.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, email: true, name: true, role: true, status: true, avatar: true },
  });
}
