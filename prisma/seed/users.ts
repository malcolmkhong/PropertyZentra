/** Seeds user accounts (admin, agents, demo user, pending applicant) and the demo agent's leads. */
import type { User } from "@prisma/client";
import bcrypt from "bcryptjs";
import { db, IMG, daysAgo } from "./helpers";
import { DEMO_ACCOUNTS } from "../../src/lib/auth/demo-accounts";

type SeedUser = {
  email: string;
  password: string;
  name: string;
  role: string;
  phone?: string | null;
  bio?: string | null;
  avatar?: string | null;
  newsletter?: boolean;
  agency?: string | null;
  license?: string | null;
  agentStatus?: string;
  agentReviewedAt?: Date;
  agentAppliedAt?: Date;
};

async function createSeedUser(data: SeedUser) {
  const user = await db.user.create({ data });
  await db.account.create({
    data: { userId: user.id, accountId: user.id, providerId: "credential", password: data.password },
  });
  return user;
}

export async function seedUsers() {
  const demo = Object.fromEntries(DEMO_ACCOUNTS.map((account) => [account.role, account])) as Record<(typeof DEMO_ACCOUNTS)[number]["role"], (typeof DEMO_ACCOUNTS)[number]>;
  // ================= USERS =================
  const hash = (p: string) => bcrypt.hashSync(p, 10);
  const agentPassword = hash(demo.AGENT.password);
  const admin = await createSeedUser({
    email: demo.ADMIN.email, password: hash(demo.ADMIN.password), name: "Aisyah Rahman", role: "ADMIN", phone: "+603-2711 8888", bio: "Platform administrator", avatar: IMG("team", 0),
  });
  const agents = await Promise.all([
    { email: demo.AGENT.email, name: "Sarah Lim", phone: "+6012-335 8821", agency: "Heartland Realty Sdn Bhd", license: "REN 23841", bio: "Klang Valley condominium specialist with 9 years of subsale experience.", avatar: IMG("team", 1), agentStatus: "APPROVED", agentReviewedAt: new Date() },
    { email: "farid.aziz@propertyzentra.my", name: "Farid Aziz", phone: "+6019-772 4103", agency: "Nusa Property Partners", license: "REA 1187", bio: "Landed homes in PJ, Damansara and Shah Alam. Negotiation-first approach.", avatar: IMG("team", 2), agentStatus: "APPROVED", agentReviewedAt: new Date() },
    { email: "wei.jin@propertyzentra.my", name: "Tan Wei Jin", phone: "+6013-448 9065", agency: "Metro Home Consultancy", license: "REN 31792", bio: "Focus on KLCC and Mont Kiara high-rise subsales and rentals.", avatar: IMG("team", 0), agentStatus: "APPROVED", agentReviewedAt: new Date() },
  ].map((a) => createSeedUser({ ...a, password: agentPassword, role: "AGENT" })));
  const demoUser = await createSeedUser({
    email: demo.USER.email, password: hash(demo.USER.password), name: "Nurul Huda", role: "USER", phone: "+6017-601 2250", newsletter: true,
  });
  // pending agent application — exercises the admin verification queue
  await createSeedUser({
    email: "hafiz.rahman@propnasional.my", password: agentPassword, name: "Hafiz Rahman", role: "USER",
    phone: "+6011-2334 9980", agency: "Propnasional Realty", license: "REN 45110",
    bio: "New agent covering Kajang and Bangi landed homes.",
    agentStatus: "PENDING", agentAppliedAt: daysAgo(1),
  });

  return { admin, agents, demoUser };
}

export async function seedAgentLeads(agents: User[]) {
  // ================= AGENT LEADS =================
  // Standalone contact pipeline for the demo agent (Sarah Lim).
  const leads: [string, string | null, string | null, string, string, string, string, number][] = [
    ["Ahmad Zulkifli", "ahmad.zulkifli@gmail.com", "+6012-649 3371", "REFERRAL", "NEW", "3-bedroom condo in Mont Kiara, budget around RM 700k", "Referred by a past client. Call back Thursday evening.", 0.2],
    ["Priya Darshini", "priya.d@outlook.com", "+6019-220 8456", "WALK_IN", "CONTACTED", "First-time buyer, looking at Cheras serviced residences under RM 450k", "Visited booth at Sunway Velocity fair. Sent 4 listing links via WhatsApp.", 1.5],
    ["Kevin Wong", "kevin.wong@propertyfund.my", "+6013-771 2290", "PORTAL", "QUALIFIED", "KLCC 2-bed for investment, rental yield above 4% preferred", "Pre-approved loan. Wants to view The Horizon Bangsar South this weekend.", 3],
    ["Siti Noor Aisyah", null, "+6011-905 6634", "REFERRAL", "CONVERTED", "Petaling Jaya terrace for own stay, RM 600-650k", "Deal closed — introduced to Farid Aziz for the PJ Sector 7 listing.", 9],
    ["Rajesh Kumar", "rajesh.k@example.com", null, "PORTAL", "LOST", "Ampang freehold condo below RM 380k", "Budget did not match available stock; will revisit next year.", 12],
  ];
  for (const [name, email, phone, source, status, interest, notes, agoDays] of leads) {
    await db.lead.create({
      data: {
        agentId: agents[0].id, name, email, phone, source, status, interest, notes,
        createdAt: daysAgo(agoDays + 2), updatedAt: daysAgo(agoDays),
      },
    });
  }
}
