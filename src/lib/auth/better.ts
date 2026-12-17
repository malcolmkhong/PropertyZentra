/**
 * [INPUT]: depends on better-auth, Prisma adapter, @better-auth/infra dash and sentinel plugins, server env
 * [OUTPUT]: exports betterAuthServer as the sole auth runtime with Dashboard and Sentinel protection
 * [POS]: canonical server auth boundary; session helpers and client components depend on it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { dash, sentinel } from "@better-auth/infra";
import bcrypt from "bcryptjs";
import { db } from "@/lib/core/db";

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
  secret: process.env.BETTER_AUTH_SECRET || process.env.NEXTAUTH_SECRET || "propertyzentra-dev-better-auth-secret-change-me",
  database: prismaAdapter(db as never, { provider: "postgresql", transaction: true }),
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for"],
    },
  },
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "USER", input: false },
      status: { type: "string", defaultValue: "ACTIVE", input: false },
      agentStatus: { type: "string", defaultValue: "NONE", input: false },
      avatar: { type: "string", required: false, input: false },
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
    // Existing PropertyZentra hashes are bcrypt; keep them valid after cutover.
    password: {
      hash: (password: string) => bcrypt.hash(password, 10),
      verify: ({ hash, password }: { hash: string; password: string }) => bcrypt.compare(password, hash),
    },
  },
  socialProviders: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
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
      // Legacy PropertyZentra accounts predate local email verification.
      requireLocalEmailVerified: false,
    },
  },
  plugins: [
    dash(authInfraOptions),
    sentinel({
      ...authInfraOptions,
      security: {
        credentialStuffing: {
          enabled: true,
          thresholds: { challenge: 3, block: 5 },
        },
      },
    }),
    // nextCookies must stay last so Server Actions can set Better Auth cookies.
    nextCookies(),
  ],
});
