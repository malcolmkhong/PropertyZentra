/**
 * [INPUT]: depends on DEMO_ACCOUNTS, bcryptjs, Prisma with the Postgres adapter and DATABASE_URL
 * [OUTPUT]: upserts the ADMIN, AGENT and USER demo accounts and their Better Auth credential Account rows; exits non-zero when DATABASE_URL is absent
 * [POS]: non-destructive repair script for databases missing the visible /login demo accounts; complements prisma/seed.ts without erasing data
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEMO_ACCOUNTS, type DemoAccountRole } from "../src/lib/auth/demo-accounts";

type DemoProfile = {
  name: string;
  phone: string;
  bio?: string;
  avatar?: string;
  newsletter?: boolean;
  agency?: string;
  license?: string;
  agentStatus?: string;
  agentReviewedAt?: Date;
};

const PROFILES: Record<DemoAccountRole, DemoProfile> = {
  ADMIN: {
    name: "Aisyah Rahman",
    phone: "+603-2711 8888",
    bio: "Platform administrator",
    avatar: "/uploads/seed/placeholder.webp",
    agentStatus: "NONE",
  },
  AGENT: {
    name: "Sarah Lim",
    phone: "+6012-335 8821",
    agency: "Heartland Realty Sdn Bhd",
    license: "REN 23841",
    bio: "Klang Valley condominium specialist with 9 years of subsale experience.",
    avatar: "/uploads/seed/3a929d194791.png",
    agentStatus: "APPROVED",
  },
  USER: {
    name: "Nurul Huda",
    phone: "+6017-601 2250",
    newsletter: true,
    agentStatus: "NONE",
  },
};

async function main() {
  const connectionString = (process.env.DATABASE_URL ?? "").trim();
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    for (const account of DEMO_ACCOUNTS) {
      const profile = PROFILES[account.role];
      const passwordHash = await bcrypt.hash(account.password, 10);
      const agentReviewedAt = account.role === "AGENT" ? new Date() : undefined;
      const user = await db.user.upsert({
        where: { email: account.email },
        create: {
          email: account.email,
          role: account.role,
          status: "ACTIVE",
          password: passwordHash,
          ...profile,
          ...(agentReviewedAt ? { agentReviewedAt } : {}),
        },
        update: {
          role: account.role,
          status: "ACTIVE",
          password: passwordHash,
          ...profile,
          ...(agentReviewedAt ? { agentReviewedAt } : {}),
        },
        select: { id: true },
      });

      const existing = await db.account.findFirst({
        where: { userId: user.id, providerId: "credential" },
        select: { id: true },
      });
      if (existing) {
        await db.account.update({
          where: { id: existing.id },
          data: { accountId: user.id, password: passwordHash },
        });
      } else {
        await db.account.create({
          data: { userId: user.id, accountId: user.id, providerId: "credential", password: passwordHash },
        });
      }
      console.log(`synced ${account.role} demo account`);
    }
    console.log(`Demo accounts ready: ${DEMO_ACCOUNTS.length}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
