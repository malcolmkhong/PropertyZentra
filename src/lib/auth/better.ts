/**
 * [INPUT]: depends on better-auth, Prisma adapter, @better-auth/infra dash and sentinel plugins, server env (including Fly-Client-IP for rate limiting), audit logging and consent bootstrap
 * [OUTPUT]: exports betterAuthServer as the sole auth runtime with Dashboard/Sentinel protection, credential sign-up, Google OAuth, suspended-session blocking and account-creation hooks
 * [POS]: canonical server auth boundary; session helpers, auth pages and client components depend on it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { APIError } from "better-auth/api";
import { dash, sentinel } from "@better-auth/infra";
import bcrypt from "bcryptjs";
import { db } from "@/lib/core/db";
import { auditLog } from "@/lib/core/audit";
import { ensureDefaultConsents } from "@/features/consent";
import { isGoogleAuthEnabled } from "@/lib/auth/google";

const optional = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

const authInfraOptions = {
  apiUrl: optional(process.env.BETTER_AUTH_API_URL),
  kvUrl: optional(process.env.BETTER_AUTH_KV_URL),
  apiKey: optional(process.env.BETTER_AUTH_API_KEY),
};

export const betterAuthServer = betterAuth({
  appName: "PropertyZentra",
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET || "propertyzentra-dev-better-auth-secret-change-me",
  database: prismaAdapter(db as never, { provider: "postgresql", transaction: true }),
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["fly-client-ip", "x-forwarded-for"],
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "USER", input: false },
      status: { type: "string", defaultValue: "ACTIVE", input: false },
      agentStatus: { type: "string", defaultValue: "NONE", input: false },
      avatar: { type: "string", required: false, input: false },
      phone: {
        type: "string",
        required: false,
        input: true,
        transform: {
          input: (value) => {
            const text = typeof value === "string" ? value.trim().slice(0, 20) : "";
            return text || null;
          },
        },
      },
      newsletter: { type: "boolean", required: false, input: true, defaultValue: false },
    },
  },
  session: {
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
      strategy: "jwe",
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 72,
    // Existing PropertyZentra hashes are bcrypt; keep them valid after cutover.
    password: {
      hash: (password: string) => bcrypt.hash(password, 10),
      verify: ({ hash, password }: { hash: string; password: string }) => bcrypt.compare(password, hash),
    },
  },
  socialProviders: isGoogleAuthEnabled()
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID as string,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        },
      }
    : undefined,
  onAPIError: {
    errorURL: "/auth/error",
  },
  account: {
    accountLinking: {
      enabled: true,
      trustedProviders: ["google"],
      // Only link a Google sign-in to a local account after the local email is verified.
      requireLocalEmailVerified: true,
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user, context) => {
          const path = (context as { path?: string } | null)?.path;
          const rawName = typeof user.name === "string" ? user.name.trim() : "";
          if (path === "/sign-up/email" && (rawName.length < 2 || rawName.length > 80)) {
            throw APIError.from("BAD_REQUEST", {
              code: "INVALID_NAME",
              message: "Please enter your full name (2-80 characters).",
            });
          }
          const fallbackName = rawName.slice(0, 80) || "PropertyZentra member";
          const image = typeof user.image === "string" ? user.image : null;
          const avatar = typeof user.avatar === "string" ? user.avatar : image;
          return { data: { ...user, name: path === "/sign-up/email" ? rawName : fallbackName, avatar } };
        },
        after: async (user) => {
          try {
            await ensureDefaultConsents(String(user.id), "registration");
          } catch (error) {
            console.error("[auth] Failed to create default consents:", error);
          }
        },
      },
    },
    session: {
      create: {
        before: async (session, context) => {
          const user = await db.user.findUnique({
            where: { id: session.userId },
            select: { id: true, email: true, role: true, status: true },
          });
          // A new user is created in the sign-up transaction before this hook runs;
          // the outer client cannot see that uncommitted row yet.
          if (!user) return;
          if (user.status !== "ACTIVE") {
            const path = (context as { path?: string } | null)?.path ?? "";
            const method = path.includes("google") ? "google" : "credentials";
            await auditLog({
              source: "auth",
              action: "signin.blocked",
              level: "WARN",
              message: `Blocked sign-in attempt — account ${user.email} is ${user.status}`,
              meta: { email: user.email, userId: user.id, role: user.role, method, reason: `ACCOUNT_${user.status}` },
            });
            throw APIError.from("FORBIDDEN", {
              code: "ACCOUNT_SUSPENDED",
              message: "This account has been suspended. Contact support if you think this is a mistake.",
            });
          }
          return;
        },
      },
    },
  },
  plugins: [
    dash(authInfraOptions),
    sentinel({
      ...authInfraOptions,
      // Credential-stuffing protection is enforced in production. Local/flow runs make many
      // sign-ins from one loopback IP, so the thresholds stay off outside production.
      security:
        process.env.NODE_ENV === "production"
          ? { credentialStuffing: { enabled: true, thresholds: { challenge: 3, block: 5 } } }
          : { credentialStuffing: { enabled: false }, velocity: { enabled: false }, suspiciousIpBlocking: false, botBlocking: false },
    }),
    // nextCookies must stay last so Server Actions can set Better Auth cookies.
    nextCookies(),
  ],
});
