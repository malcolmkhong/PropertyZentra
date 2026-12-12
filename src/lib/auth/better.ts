/**
 * [INPUT]: depends on better-auth, Prisma adapter, @better-auth/infra dash plugin, server env
 * [OUTPUT]: exports betterAuthServer for ownership verification and future cutover
 * [POS]: parallel Better Auth runtime; current app still uses NextAuth until AUTH_MODE=better-auth
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { dash } from "@better-auth/infra";
import { db } from "@/lib/core/db";

const optional = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};

export const betterAuthServer = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET || process.env.NEXTAUTH_SECRET || "rumahiq-dev-better-auth-secret-change-me",
  database: prismaAdapter(db as never, { provider: "postgresql", transaction: true }),
  emailAndPassword: { enabled: true },
  socialProviders: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: process.env.GOOGLE_CLIENT_ID,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        },
      }
    : undefined,
  plugins: [
    dash({
      apiUrl: optional(process.env.BETTER_AUTH_API_URL),
      kvUrl: optional(process.env.BETTER_AUTH_KV_URL),
      apiKey: optional(process.env.BETTER_AUTH_API_KEY),
    }),
  ],
});
