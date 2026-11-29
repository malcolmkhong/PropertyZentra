import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Building2,
  ClipboardCheck,
  FileText,
  Inbox,
  Landmark,
  MapPin,
  Newspaper,
  Plus,
  ReceiptText,
  UserCheck,
  Workflow as WorkflowIcon,
} from "lucide-react";
import { db } from "@/lib/db";
import { formatDate, formatDateTime, formatRM, labelize, timeAgo } from "@/lib/format";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ListingsChart } from "./_components/dashboard-chart";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "Overview of listings, projects, transactions, market data and AI automation for RumahIQ admins.",
};

const PROPERTY_STATUS_BADGE: Record<string, string> = {
  ACTIVE: "",
  PENDING: "border-bronze-light bg-bronze-100 text-bronze-dark",
  SOLD: "border-transparent bg-charcoal text-white",
  RENTED: "border-transparent bg-charcoal-light text-white",
  INACTIVE: "border-transparent bg-muted text-muted-foreground",
};

const INQUIRY_TYPE_BADGE: Record<string, string> = {
  GENERAL: "",
  VIEWING: "border-bronze-light bg-bronze-50 text-bronze-dark",
  REPORT: "border-transparent bg-muted text-muted-foreground",
  AGENT_CONTACT: "border-transparent bg-charcoal text-white",
};

const INQUIRY_STATUS_BADGE: Record<string, string> = {
  NEW: "border-bronze-light bg-bronze-100 text-bronze-dark",
  IN_PROGRESS: "",
  RESOLVED: "border-transparent bg-muted text-muted-foreground",
};

const AGENT_CHIP_BADGE: Record<string, string> = {
  IDLE: "",
  RUNNING: "border-emerald-200 bg-emerald-50 text-emerald-800",
  PAUSED: "border-transparent bg-muted text-muted-foreground",
  ERROR: "border-destructive/40 bg-destructive/10 text-destructive",
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

export default async function AdminDashboardPage() {
  const now = new Date();

  const [
    activeListings,
    totalListings,
    totalProjects,
    areasCovered,
    txCount,
    sampleTxCount,
    marketDataPoints,
    pendingApprovals,
    blogPublished,
    newsPublished,
    workflowsActive,
    nextRunRow,
    agentGroups,
    latestListings,
    recentInquiries,
    createdSince,
    pendingListings,
    pendingAgents,
    newEnquiries,
    openComplaints,
  ] = await Promise.all([
    db.property.count({ where: { status: "ACTIVE" } }),
    db.property.count(),
    db.project.count(),
    db.area.count(),
    db.transaction.count(),
    db.transaction.count({ where: { isSample: true } }),
    db.marketStatistic.count(),
    db.approval.count({ where: { status: "PENDING" } }),
    db.blogPost.count({ where: { status: "PUBLISHED" } }),
    db.newsArticle.count({ where: { status: "PUBLISHED" } }),
    db.workflow.count({ where: { status: "ACTIVE" } }),
    db.workflow.findFirst({
      where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { not: null } },
      orderBy: { nextRunAt: "asc" },
      select: { nextRunAt: true },
    }),
    db.aiAgent.groupBy({ by: ["status"], _count: { _all: true } }),
    db.property.findMany({
      orderBy: { postedAt: "desc" },
      take: 6,
      select: { id: true, slug: true, title: true, price: true, status: true, postedAt: true, area: { select: { name: true } } },
    }),
    db.inquiry.findMany({
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        type: true,
        name: true,
        message: true,
        status: true,
        createdAt: true,
        property: { select: { slug: true, title: true } },
      },
    }),
    db.property.findMany({
      where: { createdAt: { gte: new Date(now.getFullYear(), now.getMonth() - 11, 1) } },
      select: { createdAt: true },
    }),
    db.property.count({ where: { status: { in: ["PENDING", "REJECTED"] } } }),
    db.user.count({ where: { agentStatus: "PENDING" } }),
    db.inquiry.count({ where: { status: "NEW" } }),
    db.inquiry.count({ where: { type: "REPORT", status: { not: "RESOLVED" } } }),
  ]);

  const agentCounts: Record<string, number> = { IDLE: 0, RUNNING: 0, PAUSED: 0, ERROR: 0 };
  for (const g of agentGroups) agentCounts[g.status] = g._count._all;

  // Listings added per month (last 12 months, by createdAt)
  const monthKeys: { key: string; label: string }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthKeys.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-MY", { month: "short" }),
    });
  }
  const perMonth = new Map<string, number>();
  for (const row of createdSince) {
    const key = `${row.createdAt.getFullYear()}-${String(row.createdAt.getMonth() + 1).padStart(2, "0")}`;
    perMonth.set(key, (perMonth.get(key) ?? 0) + 1);
  }
  const chartData = monthKeys.map((m) => ({ month: m.label, count: perMonth.get(m.key) ?? 0 }));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">{formatDate(now)}</p>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Active listings" value={activeListings} sub={`${totalListings} total listings`} icon={Building2} />
        <Link href="/admin/properties" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard
            label="Listings to moderate"
            value={pendingListings}
            sub="Pending or rejected submissions"
            icon={ClipboardCheck}
            className={pendingListings > 0 ? "border-bronze bg-bronze-50 transition-colors hover:border-bronze-dark" : undefined}
          />
        </Link>
        <Link href="/admin/agents" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard
            label="Agent applications"
            value={pendingAgents}
            sub="Awaiting verification"
            icon={UserCheck}
            className={pendingAgents > 0 ? "border-bronze bg-bronze-50 transition-colors hover:border-bronze-dark" : undefined}
          />
        </Link>
        <Link href="/admin/enquiries" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard
            label="New enquiries"
            value={newEnquiries}
            sub={`${openComplaints} open complaints`}
            icon={Inbox}
            className={newEnquiries > 0 ? "border-bronze bg-bronze-50 transition-colors hover:border-bronze-dark" : undefined}
          />
        </Link>
        <StatCard label="Total projects" value={totalProjects} sub="Developments tracked" icon={Landmark} />
        <StatCard label="Areas covered" value={areasCovered} sub="Area guides published" icon={MapPin} />
        <StatCard label="Transactions" value={txCount} sub={`${sampleTxCount} sample records`} icon={ReceiptText} />
        <StatCard label="Market data points" value={marketDataPoints} sub="Period statistics stored" icon={BarChart3} />
        <Link href="/admin/approvals" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <StatCard
            label="Pending approvals"
            value={pendingApprovals}
            sub="Review in Approval Center"
            icon={ClipboardCheck}
            className={pendingApprovals > 0 ? "border-bronze bg-bronze-50 transition-colors hover:border-bronze-dark" : undefined}
          />
        </Link>
        <StatCard label="Blog posts published" value={blogPublished} sub="Of all blog articles" icon={FileText} />
        <StatCard label="News published" value={newsPublished} sub="Of all news articles" icon={Newspaper} />
        <StatCard label="Workflows active" value={workflowsActive} sub="AI automation pipelines" icon={WorkflowIcon} />
      </div>

      {/* Latest listings + Recent inquiries */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="font-serif text-sm font-semibold">Latest listings</h2>
            <Link href="/admin/properties" className="flex items-center gap-1 text-xs font-medium text-bronze-dark hover:underline">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Listing</TableHead>
                <TableHead>Area</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Posted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {latestListings.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                    No listings yet
                  </TableCell>
                </TableRow>
              )}
              {latestListings.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="max-w-[240px]">
                    <Link href={`/property/${p.slug}`} className="font-medium hover:text-bronze-dark hover:underline">
                      {truncate(p.title, 40)}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{p.area?.name ?? "—"}</TableCell>
                  <TableCell className="text-right">{formatRM(p.price)}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={PROPERTY_STATUS_BADGE[p.status] ?? ""}>
                      {labelize(p.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">{timeAgo(p.postedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="overflow-hidden rounded-lg border bg-card shadow-sm">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <h2 className="font-serif text-sm font-semibold">Recent inquiries</h2>
          </div>
          <ul className="divide-y">
            {recentInquiries.length === 0 && (
              <li className="px-4 py-8 text-center text-sm text-muted-foreground">No inquiries yet</li>
            )}
            {recentInquiries.map((iq) => (
              <li key={iq.id} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={INQUIRY_TYPE_BADGE[iq.type] ?? ""}>
                    {labelize(iq.type)}
                  </Badge>
                  <span className="text-sm font-medium">{iq.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{timeAgo(iq.createdAt)}</span>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{truncate(iq.message, 120)}</p>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={INQUIRY_STATUS_BADGE[iq.status] ?? ""}>
                    {labelize(iq.status)}
                  </Badge>
                  {iq.property && (
                    <Link href={`/property/${iq.property.slug}`} className="truncate text-xs text-bronze-dark hover:underline">
                      {truncate(iq.property.title, 40)}
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* AI & automation + Quick actions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-sm font-semibold">AI &amp; automation status</h2>
            <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">
              {workflowsActive} workflows active
            </Badge>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted-foreground">Next scheduled run</dt>
              <dd className="mt-0.5 text-sm font-medium">{nextRunRow?.nextRunAt ? formatDateTime(nextRunRow.nextRunAt) : "Not scheduled"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Agents</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {(["IDLE", "RUNNING", "PAUSED", "ERROR"] as const).map((s) => (
                  <Badge key={s} variant="outline" className={AGENT_CHIP_BADGE[s] ?? ""}>
                    {agentCounts[s]} {s.toLowerCase()}
                  </Badge>
                ))}
              </dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {pendingApprovals} pending approval{pendingApprovals === 1 ? "" : "s"} awaiting review
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link href="/admin/workflows">Manage workflows</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/admin/approvals">Review approvals</Link>
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <h2 className="font-serif text-sm font-semibold">Quick actions</h2>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild variant="outline" className="justify-start">
              <Link href="/admin/properties">
                <Plus className="h-4 w-4" /> Add listing
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-start">
              <Link href="/admin/market-data">
                <BarChart3 className="h-4 w-4" /> Add market data
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-start">
              <Link href="/admin/workflows">
                <WorkflowIcon className="h-4 w-4" /> Run workflow
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-start">
              <Link href="/admin/approvals">
                <ClipboardCheck className="h-4 w-4" /> Review approvals
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Listings trend chart */}
      <ListingsChart data={chartData} />
    </div>
  );
}
