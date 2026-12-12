export type CalendarAppointment = CalendarItem;

export type CalendarItemKind =
  | "VIEWING"
  | "PERSONAL"
  | "MEETING"
  | "MILESTONE"
  | "BUSY"
  | "OWN_ENTRY";

export type CalendarItem = {
  id: string;
  source: "APPOINTMENT" | "ENTRY";
  kind: CalendarItemKind;
  date: string;
  endDate?: string | null;
  /** The original booking time. Only differs from `date` while a proposal is pending. */
  originalAt?: string | null;
  title: string;
  subtitle: string;
  status: string;
  note?: string | null;
  responseNote?: string | null;
  reason?: string | null;
  location?: string | null;
  proposedAt?: string | null;
  proposedBy?: string | null;
  href?: string;
  propertyTitle?: string | null;
  propertySlug?: string | null;
  agentName?: string | null;
  agency?: string | null;
  attendeeName?: string | null;
  attendeeEmail?: string | null;
  phone?: string | null;
};

export type CalendarEntryInput = {
  kind: CalendarItemKind;
  title: string;
  startsAt: string;
  endsAt?: string | null;
  location?: string | null;
  notes?: string | null;
};

export type CalendarChangeDetail = {
  action: "create" | "update" | "move" | "cancel";
  appointmentId?: string;
  date?: string;
  status?: string;
  title?: string;
};
