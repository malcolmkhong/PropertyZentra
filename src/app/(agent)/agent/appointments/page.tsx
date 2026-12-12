import type { Metadata } from "next";
import { AgentCalendarView } from "@/features/calendar/server/agent-calendar-view";

export const metadata: Metadata = { title: "Agent Calendar" };

/** Appointments is the agent calendar route; the queue lives inside its side panel. */
export default function AgentAppointmentsPage() {
  return <AgentCalendarView callbackUrl="/agent/appointments" />;
}
