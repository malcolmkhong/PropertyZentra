import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { EnquiriesInbox } from "./_components/enquiries-inbox";

export const metadata: Metadata = { title: "Enquiries" };

export default async function AgentEnquiriesPage() {
  const user = await getFreshUser();
  if (!user) return null;

  const enquiries = await db.inquiry.findMany({
    where: { agentId: user.id },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      type: true,
      name: true,
      email: true,
      phone: true,
      message: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      property: { select: { id: true, slug: true, title: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
      },
    },
  });

  return <EnquiriesInbox enquiries={enquiries} />;
}
