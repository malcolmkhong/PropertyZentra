import type { CalendarItem, CalendarItemKind } from "../types";

type Row = {
  id: string;
  kind?: string | null;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  preferredAt: Date | string;
  endsAt?: Date | string | null;
  location?: string | null;
  note?: string | null;
  status: string;
  responseNote?: string | null;
  proposedAt?: Date | string | null;
  proposedBy?: string | null;
  reason?: string | null;
  property?: {
    slug?: string | null;
    title?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
  } | null;
  agent?: {
    name?: string | null;
    agency?: string | null;
    phone?: string | null;
  } | null;
  user?: {
    name?: string | null;
    email?: string | null;
  } | null;
};

const ENTRY_KINDS: CalendarItemKind[] = ["PERSONAL", "MEETING", "MILESTONE", "BUSY", "OWN_ENTRY"];

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  return new Date(value).toISOString();
}

function entryKind(value: string | null | undefined): CalendarItemKind {
  return ENTRY_KINDS.includes(value as CalendarItemKind) ? (value as CalendarItemKind) : "PERSONAL";
}

/**
 * Appointment is now the only calendar table: VIEWING rows are bookings, all other
 * kinds are the signed-in person's own entries. Member rows never receive the
 * agent's phone unless the viewing is confirmed or completed.
 */
export function appointmentRowToItem(row: Row, viewer: "MEMBER" | "AGENT"): CalendarItem {
  const kind = row.kind ?? "VIEWING";
  const isEntry = kind !== "VIEWING";
  const status = row.status ?? "REQUESTED";
  const originalAt = iso(row.preferredAt);
  const proposedAt = iso(row.proposedAt);
  const showProposedTime = status === "PROPOSED" && Boolean(proposedAt);
  const date = showProposedTime ? (proposedAt as string) : (originalAt as string);
  const propertyTitle = row.property?.title ?? null;
  const propertySlug = row.property?.slug ?? null;
  const agentName = row.agent?.name ?? null;
  const agency = row.agent?.agency ?? null;
  const attendeeName = row.user?.name ?? row.name ?? null;
  const attendeeEmail = row.user?.email ?? row.email ?? null;
  const propertyLocation = [row.property?.address, row.property?.city, row.property?.state].filter(Boolean).join(", ");
  const showAgentPhone = viewer === "MEMBER" && ["SCHEDULED", "COMPLETED"].includes(status);

  return {
    id: row.id,
    source: isEntry ? "ENTRY" : "APPOINTMENT",
    kind: isEntry ? entryKind(kind) : "VIEWING",
    date,
    endDate: iso(row.endsAt),
    originalAt,
    title: isEntry ? (row.name ?? "Calendar entry") : (propertyTitle ?? row.name ?? "Viewing"),
    subtitle: isEntry
      ? "My calendar entry"
      : viewer === "MEMBER"
        ? [agentName, agency].filter(Boolean).join(" · ") || "Viewing request"
        : attendeeName || attendeeEmail || "Member",
    status,
    note: row.note ?? null,
    responseNote: row.responseNote ?? null,
    reason: row.reason ?? null,
    location: row.location || propertyLocation || null,
    proposedAt,
    proposedBy: row.proposedBy ?? null,
    href: propertySlug
      ? viewer === "AGENT"
        ? `/agent/appointments?appointment=${row.id}`
        : `/property/${propertySlug}`
      : undefined,
    propertyTitle,
    propertySlug,
    agentName,
    agency,
    attendeeName,
    attendeeEmail,
    phone: viewer === "AGENT" ? (row.phone ?? null) : showAgentPhone ? (row.agent?.phone ?? null) : null,
  };
}

export function appointmentRowsToItems(rows: Row[], viewer: "MEMBER" | "AGENT"): CalendarItem[] {
  return rows.map((row) => appointmentRowToItem(row, viewer));
}

export function splitCalendarItems(items: CalendarItem[]) {
  return {
    appointments: items.filter((item) => item.source === "APPOINTMENT" && item.kind === "VIEWING"),
    entries: items.filter((item) => item.source === "ENTRY"),
  };
}
