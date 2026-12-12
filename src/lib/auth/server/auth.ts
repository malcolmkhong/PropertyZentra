import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { auditLog } from "@/lib/audit";

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(db) as never,
  session: { strategy: "jwt" },
  pages: { signIn: "/login", error: "/login" },
  secret: process.env.NEXTAUTH_SECRET || "rumahiq-dev-secret-change-me",
  providers: [
    CredentialsProvider({
      name: "Email & Password",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const email = credentials.email.toLowerCase().trim();
        const user = await db.user.findUnique({
          where: { email },
        });
        if (!user) {
          // Security monitoring: record failed attempts so the admin can spot
          // credential-stuffing / enumeration patterns in /admin/logs → Security.
          await auditLog({
            source: "auth",
            action: "signin.failed",
            level: "WARN",
            message: `Failed sign-in attempt for unknown account ${email}`,
            meta: { email, reason: "NO_SUCH_ACCOUNT" },
          });
          return null;
        }
        const ok = bcrypt.compareSync(credentials.password, user.password);
        if (!ok) {
          await auditLog({
            source: "auth",
            action: "signin.failed",
            level: "WARN",
            message: `Failed sign-in attempt for ${email} (wrong password)`,
            meta: { email, reason: "BAD_PASSWORD", userId: user.id },
          });
          return null;
        }
        // Account-level suspension blocks sign-in entirely (RBAC boundary).
        if (user.status !== "ACTIVE") {
          await auditLog({
            source: "auth",
            action: "signin.blocked",
            level: "WARN",
            message: `Blocked sign-in attempt — account ${email} is ${user.status}`,
            meta: { email, userId: user.id, role: user.role, reason: `ACCOUNT_${user.status}` },
          });
          return null;
        }
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          image: user.avatar,
        } as never;
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = (user as { id?: string }).id;
        token.role = (user as { role?: string }).role ?? "USER";
      }
      if (trigger === "update" && token.email) {
        // Re-sync claims that admins may have changed (role, suspension).
        const fresh = await db.user.findUnique({
          where: { email: token.email as string },
          select: { id: true, name: true, role: true, status: true, agentStatus: true },
        });
        if (fresh) {
          token.name = fresh.name;
          token.role = fresh.role;
          token.status = fresh.status;
          token.agentStatus = fresh.agentStatus;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as { id?: string }).id = token.id as string;
        (session.user as { role?: string }).role = (token.role as string) ?? "USER";
        if (token.name) session.user.name = token.name as string;
      }
      return session;
    },
  },
};
