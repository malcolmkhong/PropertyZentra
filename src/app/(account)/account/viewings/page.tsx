import type { Metadata } from "next";
import { AccountCalendarView } from "@/features/calendar/server/account-calendar-view";

export const metadata: Metadata = { title: "Calendar" };

/** Legacy viewing-requests route now opens the same member calendar. */
export default function AccountViewingsPage() {
  return <AccountCalendarView callbackUrl="/account/viewings" />;
}
