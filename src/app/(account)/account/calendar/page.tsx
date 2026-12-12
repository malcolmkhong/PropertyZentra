import type { Metadata } from "next";
import { AccountCalendarView } from "@/features/calendar/server/account-calendar-view";

export const metadata: Metadata = { title: "Calendar" };

export default function AccountCalendarPage() {
  return <AccountCalendarView callbackUrl="/account/calendar" />;
}
