import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { PageHeader } from "@/components/layout/page-header";
import { MyViewings } from "./_components/my-viewings";

export const metadata: Metadata = { title: "Viewing Requests" };

export default async function AccountViewingsPage() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) return null;

  const record = await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true } });
  if (!record) return null;

  const appointments = await db.appointment.findMany({
    where: { userId: record.id },
    orderBy: { preferredAt: "desc" },
    select: {
      id: true,
      preferredAt: true,
      note: true,
      status: true,
      responseNote: true,
      createdAt: true,
      property: { select: { id: true, slug: true, title: true } },
      agent: { select: { id: true, name: true, agency: true } },
    },
  });

  return (
    <>
      <PageHeader
        title="Viewing Requests"
        description="Track the status of your property viewing bookings."
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Viewing Requests" }]}
      />
      <div className="mt-6">
        <MyViewings appointments={appointments} />
      </div>
    </>
  );
}
