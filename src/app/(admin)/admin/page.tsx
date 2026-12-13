import type { Metadata } from "next";
import Link from "next/link";
import {
  type LucideIcon,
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
import { db } from "@/lib/core/db";
import { formatDate, formatDateTime, formatRM, labelize, timeAgo } from "@/lib/core/format";
import { ENQUIRY_STATUS_BADGE, ENQUIRY_TYPE_BADGE, PROPERTY_STATUS_BADGE } from "@/lib/core/status-badges";
import { StatCard } from "@/components/shared/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ListingsChart } from "./_components/dashboard-chart";
import { getModerationCounts } from "./_components/moderation-counts";
import { getListingsPerMonth } from "./_components/listings-trend";
import { aiChatLeadCounts } from "@/lib/services/leads";

export const metadata: Metadata = {
  // the layout's template applies to child pages only, so the dashboard (same segment) spells out its title
  title: { absolute: "Dashboard | PropertyZentra Admin" },
  description: "Overview of listings, projects, transactions, market data and AI automation for PropertyZentra admins.",
};

/** Dashboard keeps reports muted (the enquiries inbox highlights them in red). */
const DASHBOARD_ENQUIRY_TYPE_BADGE: Record<string, string> = {
  ...ENQUIRY_TYPE_BADGE,
  REPORT: "border-transparent bg-muted text-muted-foreground",
};

const AI_AGENT_STATUSES = ["IDLE", "RUNNING", "PAUSED", "ERROR"] as const;

const AI_AGENT_STATUS_BADGE: Record<string, string> = {
  IDLE: "",
  RUNNING: "border-emerald-200 bg-emerald-50 text-emerald-800",
  PAUSED: "border-transparent bg-muted text-muted-foreground",
  ERROR: "border-destructive/40 bg-destructive/10 text-destructive",
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

/** KPI card for a work queue: links to the queue's screen and is highlighted while the queue is not empty. */
function QueueStatCard({
  href,
  label,
  count,
  sub,
  icon,
}: {
  href: string;
  label: string;
  count: number;
  sub: string;
  icon: LucideIcon;
}) {
  return (
    <Link href={href} className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <StatCard
        label={label}
        value={count}
        sub={sub}
        icon={icon}
        className={count > 0 ? "border-bronze bg-bronze-50 transition-colors hover:border-bronze-dark" : undefined}
      />
    </Link>
  );
}

export default async function AdminDashboardPage() {
  const now = new Date();

  const [
    activeListings,
    totalListings,
    totalProjects,
    areasCovered,
    transactionCount,
    sampleTransactionCount,
    marketDataPoints,
    blogPublished,
    newsPublished,
    workflowsActive,
    nextScheduledWorkflow,
    aiAgentStatusGroups,
    latestListings,
    recentInquiries,
    listingsPerMonth,
    { pendingListings, pendingAgents, newEnquiries, pendingApprovals },
    openComplaints,
    { leadsFromAiChat, dealsFromAiChat },
  ] = await Promise.all([
    db.property.count({ where: { status: "ACTIVE" } }),
    db.property.count(),
    db.project.count(),
    db.area.count(),
    db.transaction.count(),
    db.transaction.count({ where: { isSample: true } }),
    db.marketStatistic.count(),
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
    getListingsPerMonth(now),
    getModerationCounts(),
    db.inquiry.count({ where: { type: "REPORT", status: { not: "RESOLVED" } } }),
    aiChatLeadCounts(),
  ]);

  const aiAgentCounts: Record<string, number> = Object.fromEntries(AI_AGENT_STATUSES.map((status) => [status, 0]));
  for (const group of aiAgentStatusGroups) aiAgentCounts[group.status] = group._count._all;

  const chartData = listingsPerMonth.map((month) => ({ month: month.label, count: month.count }));

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">{formatDate(now)}</p>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard label="Active listings" value={activeListings} sub={`${totalListings} total listings`} icon={Building2} />
        <QueueStatCard href="/admin/properties" label="Listings to moderate" count={pendingListings} sub="Pending or rejected submissions" icon={ClipboardCheck} />
        <QueueStatCard href="/admin/agents" label="Agent applications" count={pendingAgents} sub="Awaiting verification" icon={UserCheck} />
        <QueueStatCard href="/admin/enquiries" label="New enquiries" count={newEnquiries} sub={`${openComplaints} open complaints`} icon={Inbox} />
        <StatCard label="Total projects" value={totalProjects} sub="Developments tracked" icon={Landmark} />
        <StatCard label="Areas covered" value={areasCovered} sub="Area guides published" icon={MapPin} />
        <StatCard label="Transactions" value={transactionCount} sub={`${sampleTransactionCount} sample records`} icon={ReceiptText} />
        <StatCard label="Market data points" value={marketDataPoints} sub="Period statistics stored" icon={BarChart3} />
        <QueueStatCard href="/admin/approvals" label="Pending approvals" count={pendingApprovals} sub="Review in Approval Center" icon={ClipboardCheck} />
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
              {latestListings.map((listing) => (
                <TableRow key={listing.id}>
                  <TableCell className="max-w-48 truncate">
                    <Link href={`/property/${listing.slug}`} title={listing.title} className="font-medium hover:text-bronze-dark hover:underline">
                      {listing.title}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{listing.area?.name ?? "—"}</TableCell>
                  <TableCell className="text-right">{formatRM(listing.price)}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className={PROPERTY_STATUS_BADGE[listing.status] ?? ""}>
                      {labelize(listing.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">{timeAgo(listing.postedAt)}</TableCell>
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
            {recentInquiries.map((enquiry) => (
              <li key={enquiry.id} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={DASHBOARD_ENQUIRY_TYPE_BADGE[enquiry.type] ?? ""}>
                    {labelize(enquiry.type)}
                  </Badge>
                  <span className="text-sm font-medium">{enquiry.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{timeAgo(enquiry.createdAt)}</span>
                </div>
                <p className="line-clamp-2 text-xs text-muted-foreground">{truncate(enquiry.message, 120)}</p>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={ENQUIRY_STATUS_BADGE[enquiry.status] ?? ""}>
                    {labelize(enquiry.status)}
                  </Badge>
                  {enquiry.property && (
                    <Link href={`/property/${enquiry.property.slug}`} className="truncate text-xs text-bronze-dark hover:underline">
                      {truncate(enquiry.property.title, 40)}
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
              <dd className="mt-0.5 text-sm font-medium">{nextScheduledWorkflow?.nextRunAt ? formatDateTime(nextScheduledWorkflow.nextRunAt) : "Not scheduled"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Agents</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {AI_AGENT_STATUSES.map((status) => (
                  <Badge key={status} variant="outline" className={AI_AGENT_STATUS_BADGE[status] ?? ""}>
                    {aiAgentCounts[status]} {status.toLowerCase()}
                  </Badge>
                ))}
              </dd>
            </div>
            {/* G18: leads created from enquiries / viewing requests sent through the AI chat */}
            <div>
              <dt className="text-xs text-muted-foreground">Deals from AI chat</dt>
              <dd className="mt-0.5 text-sm font-medium">{dealsFromAiChat} deal{dealsFromAiChat === 1 ? "" : "s"} closed</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Leads from AI chat</dt>
              <dd className="mt-0.5 text-sm font-medium">{leadsFromAiChat} lead{leadsFromAiChat === 1 ? "" : "s"}</dd>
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
