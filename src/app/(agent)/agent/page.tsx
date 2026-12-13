import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  Eye,
  Inbox,
  Plus,
  Clock3,
} from "lucide-react";
import { db } from "@/lib/core/db";
import { getFreshUser } from "@/lib/auth/server/session";
import { timeAgo, labelize, formatDateTime } from "@/lib/core/format";
import { ENQUIRY_STATUS_BADGE } from "@/lib/core/status-badges";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// the layout's template applies to child pages only, so the dashboard (same segment) spells out its title
export const metadata: Metadata = { title: { absolute: "Dashboard | PropertyZentra Agent Hub" } };

export default async function AgentDashboardPage() {
  const user = await getFreshUser();
  if (!user) return null;
  const agentId = user.id;

  const [
    activeListings,
    pendingListings,
    rejectedListings,
    soldRented,
    totalViews,
    newEnquiries,
    inProgressEnquiries,
    requestedViewings,
    upcomingViewings,
    recentEnquiries,
    recentAppointments,
    listingBreakdown,
  ] = await Promise.all([
    db.property.count({ where: { agentId, status: "ACTIVE" } }),
    db.property.count({ where: { agentId, status: "PENDING" } }),
    db.property.count({ where: { agentId, status: "REJECTED" } }),
    db.property.count({ where: { agentId, status: { in: ["SOLD", "RENTED"] } } }),
    db.property.aggregate({ where: { agentId }, _sum: { viewCount: true } }),
    db.inquiry.count({ where: { agentId, status: "NEW" } }),
    db.inquiry.count({ where: { agentId, status: "IN_PROGRESS" } }),
    db.appointment.count({ where: { agentId, status: "REQUESTED" } }),
    db.appointment.count({ where: { agentId, status: "SCHEDULED", preferredAt: { gte: new Date() } } }),
    db.inquiry.findMany({
      where: { agentId, status: { not: "RESOLVED" } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, name: true, type: true, status: true, createdAt: true, message: true, property: { select: { slug: true, title: true } } },
    }),
    db.appointment.findMany({
      where: { agentId, status: { in: ["REQUESTED", "SCHEDULED"] } },
      orderBy: { preferredAt: "asc" },
      take: 4,
      select: { id: true, name: true, status: true, preferredAt: true, property: { select: { slug: true, title: true } } },
    }),
    db.property.groupBy({ by: ["status"], where: { agentId }, _count: { _all: true } }),
  ]);

  const listingCountByStatus = Object.fromEntries(listingBreakdown.map((group) => [group.status, group._count._all]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-semibold tracking-tight">Welcome back, {user.name.split(" ")[0]}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your agent hub — listings, enquiries and viewing requests at a glance.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/agent/performance">Performance</Link>
          </Button>
          <Button asChild className="bg-bronze text-white hover:bg-bronze-dark">
            <Link href="/agent/listings/new">
              <Plus className="mr-1.5 h-4 w-4" /> New listing
            </Link>
          </Button>
        </div>
      </div>

      {/* stat grid */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active listings" value={activeListings} icon={Building2} sub={`${pendingListings} awaiting review · ${rejectedListings} rejected`} />
        <StatCard label="Total listing views" value={(totalViews._sum.viewCount ?? 0).toLocaleString()} icon={Eye} sub={`${soldRented} sold / rented`} />
        <StatCard label="Open enquiries" value={newEnquiries + inProgressEnquiries} icon={Inbox} sub={`${newEnquiries} new · ${inProgressEnquiries} in progress`} />
        <StatCard label="Viewing requests" value={requestedViewings} icon={CalendarClock} sub={`${upcomingViewings} scheduled upcoming`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        {/* recent enquiries */}
        <section className="xl:col-span-2" aria-label="Recent enquiries">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-serif text-lg font-semibold">Open enquiries</h3>
            <Link href="/agent/enquiries" className="inline-flex items-center gap-1 text-sm font-medium text-bronze-dark hover:underline">
              Inbox <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="overflow-hidden rounded-lg border bg-card">
            {recentEnquiries.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="No open enquiries"
                description="Enquiries from buyers and renters will appear here as leads."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>From</TableHead>
                    <TableHead className="hidden md:table-cell">Listing</TableHead>
                    <TableHead className="hidden sm:table-cell">Type</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden sm:table-cell">Received</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentEnquiries.map((enquiry) => (
                    <TableRow key={enquiry.id}>
                      <TableCell>
                        <p className="text-sm font-medium">{enquiry.name}</p>
                        <p className="max-w-[220px] truncate text-xs text-muted-foreground">{enquiry.message}</p>
                      </TableCell>
                      <TableCell className="hidden max-w-[200px] md:table-cell">
                        <p className="truncate text-sm text-muted-foreground">{enquiry.property?.title ?? "—"}</p>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="outline" className="text-[10px]">{labelize(enquiry.type)}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`text-[10px] ${ENQUIRY_STATUS_BADGE[enquiry.status] ?? ""}`}>
                          {labelize(enquiry.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">
                        {timeAgo(enquiry.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </section>

        {/* right column */}
        <div className="flex flex-col gap-6">
          <section aria-label="Upcoming viewings">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold">Viewings</h3>
              <Link href="/agent/appointments" className="inline-flex items-center gap-1 text-sm font-medium text-bronze-dark hover:underline">
                All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="rounded-lg border bg-card p-2">
              {recentAppointments.length === 0 ? (
                <EmptyState icon={CalendarClock} title="No upcoming viewings" description="Viewing requests will show here." />
              ) : (
                <ul className="flex flex-col">
                  {recentAppointments.map((appointment) => (
                    <li key={appointment.id} className="flex items-start gap-3 border-b px-3 py-2.5 last:border-b-0">
                      <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-bronze" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{appointment.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{appointment.property?.title}</p>
                        <p className="mt-1 text-xs">
                          {formatDateTime(appointment.preferredAt)}
                          <Badge variant="outline" className={`ml-2 text-[10px] ${appointment.status === "SCHEDULED" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : ENQUIRY_STATUS_BADGE[appointment.status] ?? ""}`}>
                            {labelize(appointment.status)}
                          </Badge>
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section aria-label="Listing status breakdown">
            <h3 className="mb-3 font-serif text-lg font-semibold">Listing status</h3>
            <div className="grid grid-cols-2 gap-3">
              {(["ACTIVE", "PENDING", "REJECTED", "SOLD", "RENTED", "INACTIVE"] as const)
                .filter((status) => listingCountByStatus[status])
                .map((status) => (
                  <div key={status} className="rounded-lg border bg-card p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{labelize(status)}</p>
                    <p className="mt-1 font-serif text-xl font-semibold">{listingCountByStatus[status] ?? 0}</p>
                  </div>
                ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
