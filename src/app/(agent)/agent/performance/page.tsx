import type { Metadata } from "next";
import { db } from "@/lib/db";
import { getFreshUser } from "@/lib/session";
import { labelize } from "@/lib/format";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { BarChart3, Eye, Inbox, CalendarClock } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Performance" };

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-800",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SOLD: "border-transparent bg-charcoal text-white",
  RENTED: "border-transparent bg-charcoal-light text-white",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
  REJECTED: "border-destructive/40 bg-destructive/10 text-destructive",
};

export default async function AgentPerformancePage() {
  const user = await getFreshUser();
  if (!user) return null;
  const agentId = user.id;

  const [listings, totals] = await Promise.all([
    db.property.findMany({
      where: { agentId },
      orderBy: { viewCount: "desc" },
      select: {
        id: true,
        slug: true,
        title: true,
        status: true,
        listingType: true,
        viewCount: true,
        postedAt: true,
        _count: { select: { inquiries: true, appointments: true } },
      },
    }),
    Promise.all([
      db.property.aggregate({ where: { agentId }, _sum: { viewCount: true } }),
      db.inquiry.count({ where: { agentId } }),
      db.appointment.count({ where: { agentId } }),
    ]),
  ]);

  const [viewsAgg, enquiriesTotal, appointmentsTotal] = totals;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-serif text-xl font-semibold tracking-tight">Listing performance</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          How each of your listings performs — views, enquiries and viewing requests.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total views" value={(viewsAgg._sum.viewCount ?? 0).toLocaleString()} icon={Eye} />
        <StatCard label="Total enquiries" value={enquiriesTotal} icon={Inbox} />
        <StatCard label="Total viewing requests" value={appointmentsTotal} icon={CalendarClock} />
      </div>

      <div className="overflow-hidden rounded-lg border bg-card">
        {listings.length === 0 ? (
          <EmptyState icon={BarChart3} title="No listings yet" description="Create a listing to start tracking performance." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Listing</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Views</TableHead>
                <TableHead className="text-right">Enquiries</TableHead>
                <TableHead className="text-right">Viewings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {listings.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>
                    <a href={`/property/${l.slug}`} target="_blank" rel="noreferrer" className="block max-w-[320px] truncate text-sm font-medium hover:underline" title={l.title}>
                      {l.title}
                    </a>
                    <p className="text-xs text-muted-foreground">{labelize(l.listingType)}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[10px] ${STATUS_BADGE[l.status] ?? ""}`}>
                      {labelize(l.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{l.viewCount.toLocaleString()}</TableCell>
                  <TableCell className="text-right tabular-nums">{l._count.inquiries}</TableCell>
                  <TableCell className="text-right tabular-nums">{l._count.appointments}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
