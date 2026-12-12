import type { Metadata } from "next";
import { AgentCalendarView } from "@/features/calendar/server/agent-calendar-view";

export const metadata: Metadata = { title: "Agent Calendar" };

export default function AgentCalendarPage() {
  return <AgentCalendarView callbackUrl="/agent/calendar" />;
}
