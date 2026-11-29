import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getFreshUser } from "@/lib/session";
import { AppointmentsManager } from "./_components/appointments-manager";

export const metadata: Metadata = { title: "Viewing Requests" };

export default async function AgentAppointmentsPage() {
  const user = await getFreshUser();
  if (!user) return null;

  const appointments = await db.appointment.findMany({
    where: { agentId: user.id },
    orderBy: { preferredAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      preferredAt: true,
      note: true,
      status: true,
      responseNote: true,
      createdAt: true,
      property: { select: { id: true, slug: true, title: true } },
    },
  });

  return <AppointmentsManager appointments={appointments} />;
}
