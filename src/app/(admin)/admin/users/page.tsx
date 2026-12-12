import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { UsersManager } from "./_components/users-manager";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsersPage() {
  const users = await db.user.findMany({
    where: { role: "USER" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      agentStatus: true,
      createdAt: true,
      _count: { select: { savedProperties: true, inquiries: true, appointmentsAsGuest: true } },
    },
  });

  const counts = {
    total: await db.user.count({ where: { role: "USER" } }),
    suspended: await db.user.count({ where: { role: "USER", status: "SUSPENDED" } }),
    agentsPending: await db.user.count({ where: { agentStatus: "PENDING" } }),
  };

  return <UsersManager users={users} counts={counts} />;
}
