import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { AgentsManager } from "./_components/agents-manager";

export const metadata: Metadata = { title: "Agents" };

export default async function AdminAgentsPage() {
  const [agents, counts] = await Promise.all([
    db.user.findMany({
      where: { role: { in: ["USER", "AGENT"] }, agentStatus: { not: "NONE" } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        agentStatus: true,
        agency: true,
        license: true,
        bio: true,
        agentAppliedAt: true,
        agentReviewedAt: true,
        agentReviewNote: true,
        licenseVerificationStatus: true,
        licenseVerificationCategory: true,
        licenseVerifiedAt: true,
        licenseVerificationExpiresAt: true,
        licenseVerifiedName: true,
        licenseVerifiedFirm: true,
        licenseVerifiedFirmNo: true,
        licenseVerifiedPhotoUrl: true,
        licenseVerificationReason: true,
        _count: { select: { listings: true, inquiriesAsAgent: true, appointmentsAsAgent: true } },
      },
    }),
    (async () => ({
      PENDING: await db.user.count({ where: { agentStatus: "PENDING" } }),
      APPROVED: await db.user.count({ where: { agentStatus: "APPROVED", role: "AGENT" } }),
      SUSPENDED: await db.user.count({ where: { agentStatus: "SUSPENDED" } }),
      REJECTED: await db.user.count({ where: { agentStatus: "REJECTED" } }),
    }))(),
  ]);

  return <AgentsManager agents={agents} counts={counts} />;
}
