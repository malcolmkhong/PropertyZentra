import { redirect } from "next/navigation";
import { db } from "@/lib/core/db";
import { getSessionUser } from "@/lib/auth/server/session";
import { PageHeader } from "@/components/layout/page-header";
import { resolveTierBadge } from "@/features/member-tier-management";
import { MemberCalendar } from "../ui/member-calendar";
import { InvestorCalendar } from "../ui/investor-calendar";
import { appointmentRowsToItems, splitCalendarItems } from "./appointment-items";

/** Shared server view for /account/calendar and its /account/viewings alias. */
export async function AccountCalendarView({ callbackUrl }: { callbackUrl: string }) {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);

  const user =
    (sessionUser.id
      ? await db.user.findUnique({ where: { id: sessionUser.id }, select: { id: true, email: true } })
      : null) ??
    (await db.user.findUnique({ where: { email: sessionUser.email }, select: { id: true, email: true } }));
  if (!user) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`);

  const [appointments, tierBadge, savedSearches] = await Promise.all([
    db.appointment.findMany({
      where: { userId: user.id },
      orderBy: { preferredAt: "asc" },
      select: {
        id: true,
        kind: true,
        name: true,
        email: true,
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
        agent: { select: { name: true, agency: true, phone: true } },
      },
    }),
    resolveTierBadge(user.id, "USER"),
    db.savedSearch.findMany({ where: { userId: user.id }, select: { name: true }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);

  const items = appointmentRowsToItems(appointments, "MEMBER");
  const { appointments: viewingItems, entries } = splitCalendarItems(items);
  const isInvestor = tierBadge === "Investor";

  return (
    <>
      <PageHeader
        title="Calendar"
        description={isInvestor ? "Viewings, milestones and important investment dates in one place." : "Your viewings and personal dates, kept simple."}
        crumbs={[{ label: "My Account", href: "/account" }, { label: "Calendar" }]}
      />
      <div className="calendar-enter mt-6">
        {isInvestor ? (
          <InvestorCalendar
            appointments={viewingItems}
            entries={entries}
            watchlist={savedSearches.map((search) => search.name)}
            today={new Date().toISOString()}
            viewerId={user.id}
          />
        ) : (
          <MemberCalendar
            appointments={viewingItems}
            entries={entries}
            today={new Date().toISOString()}
            viewerId={user.id}
          />
        )}
      </div>
    </>
  );
}
