import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { EnquiriesManager } from "./_components/enquiries-manager";

export const metadata: Metadata = { title: "Enquiries & Complaints" };
export const dynamic = "force-dynamic";

export default async function AdminEnquiriesPage() {
  const enquiries = await db.inquiry.findMany({
    orderBy: { updatedAt: "desc" },
    take: 100,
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
      agentId: true,
      agent: { select: { id: true, name: true, agency: true } },
      property: { select: { id: true, slug: true, title: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
      },
    },
  });

  const counts = {
    NEW: await db.inquiry.count({ where: { status: "NEW" } }),
    IN_PROGRESS: await db.inquiry.count({ where: { status: "IN_PROGRESS" } }),
    RESOLVED: await db.inquiry.count({ where: { status: "RESOLVED" } }),
    REPORT: await db.inquiry.count({ where: { type: "REPORT", status: { not: "RESOLVED" } } }),
  };

  return <EnquiriesManager enquiries={enquiries} counts={counts} />;
}
