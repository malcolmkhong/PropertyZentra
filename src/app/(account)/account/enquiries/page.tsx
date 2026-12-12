import type { Metadata } from "next";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { MyEnquiries } from "./_components/my-enquiries";

export const metadata: Metadata = { title: "My Enquiries" };

export default async function AccountEnquiriesPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return null;

  const record = await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } });
  if (!record) return null;

  const enquiries = await db.inquiry.findMany({
    where: { userId: record.id },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      type: true,
      name: true,
      email: true,
      message: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      property: { select: { id: true, slug: true, title: true } },
      agent: { select: { id: true, name: true, agency: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        select: { id: true, authorRole: true, authorName: true, body: true, createdAt: true },
      },
    },
  });

  return (
    <>
      <PageHeader
        title="My Enquiries"
        description="Every enquiry you have sent, with the conversation history and current status."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "My Enquiries" }]}
      />
      <div className="mt-6">
        <MyEnquiries enquiries={enquiries} />
      </div>
    </>
  );
}
