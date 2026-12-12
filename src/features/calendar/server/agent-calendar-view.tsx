import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { AgentCalendar } from "../ui/agent-calendar";
import { appointmentRowsToItems, splitCalendarItems } from "./appointment-items";

/** Shared server view for /agent/calendar and its /agent/appointments alias. */
export async function AgentCalendarView({ callbackUrl }: { callbackUrl: string }) {
  const user = await getFreshUser();
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);

  const appointments = await db.appointment.findMany({
    where: {
      OR: [
        { agentId: user.id },
        { userId: user.id, kind: { not: "VIEWING" } },
      ],
    },
    orderBy: { preferredAt: "asc" },
    select: {
      id: true,
      kind: true,
      name: true,
      email: true,
      phone: true,
      preferredAt: true,
      endsAt: true,
      location: true,
      note: true,
      status: true,
      responseNote: true,
      proposedAt: true,
      proposedBy: true,
      reason: true,
      property: { select: { slug: true, title: true, address: true, city: true, state: true } },
      user: { select: { name: true, email: true } },
    },
  });

  const items = appointmentRowsToItems(appointments, "AGENT");
  const { appointments: viewingItems, entries } = splitCalendarItems(items);

  return (
    <>
      <PageHeader
        title="Calendar"
        description="Viewings, proposals and your own entries in one agent workspace."
        crumbs={[{ label: "Agent Portal", href: "/agent" }, { label: "Calendar" }]}
      />
      <div className="calendar-enter mt-6">
        <AgentCalendar
          appointments={viewingItems}
          entries={entries}
          today={new Date().toISOString()}
          viewerId={user.id}
        />
      </div>
    </>
  );
}
