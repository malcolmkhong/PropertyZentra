import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight, Bot, Building2, CheckCircle2, ClipboardCheck, Database, Newspaper,
  AlertTriangle, Workflow as WorkflowIcon, FileText,
} from "lucide-react";
import { db } from "@/lib/db";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = {
  title: "AI Overview",
  description: "Pipeline status of the RumahIQ AI & Automation system.",
};
export const dynamic = "force-dynamic";

const PIPELINE = [
  {
    href: "/admin/sources",
    icon: Database,
    title: "1 · Research Sources",
    purpose: "Define WHICH public sources the copilots may consult. Access levels (PUBLIC / LICENSED / RESTRICTED) decide whether automated collection is allowed.",
  },
  {
    href: "/admin/copilots",
    icon: Bot,
    title: "2 · Copilot",
    purpose: "The specialised AI workers. Each performs real web search + LLM analysis and drafts output (news, blog, digests). Nothing publishes automatically.",
  },
  {
    href: "/admin/workflows",
    icon: WorkflowIcon,
    title: "3 · Workflows",
    purpose: "Chain copilots into pipelines on a schedule or manual trigger. Runs are journalled step by step.",
  },
  {
    href: "/admin/approvals",
    icon: ClipboardCheck,
    title: "4 · Approval Center",
    purpose: "Everything AI produces queues here for human review. Approve applies real side effects; reject archives. AI chat actions also land here.",
  },
  {
    href: "/admin/blog",
    icon: FileText,
    title: "5 · Published content",
    purpose: "Approved content goes live to visitors — blog articles, news and verified listings.",
  },
] as const;

export default async function AdminAiOverviewPage() {
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const [
    sourcesActive,
    sourcesUnreachable,
    copilotGroups,
    workflowStats,
    pendingApprovals,
    blogPublished,
    newsPublished,
    errorCopilots,
    recentFailedRuns,
    nextRunRow,
  ] = await Promise.all([
    db.researchSource.count({ where: { status: "ACTIVE" } }),
    db.researchSource.count({ where: { status: { in: ["INACTIVE", "BLOCKED"] } } }),
    db.aiAgent.groupBy({ by: ["status"], _count: { _all: true } }),
    db.workflow.groupBy({ by: ["status"], _count: { _all: true } }),
    db.approval.count({ where: { status: "PENDING" } }),
    db.blogPost.count({ where: { status: "PUBLISHED" } }),
    db.newsArticle.count({ where: { status: "PUBLISHED" } }),
    db.aiAgent.findMany({
      where: { status: "ERROR" },
      select: { key: true, name: true, lastError: true },
      take: 5,
    }),
    db.workflowRun.findMany({
      where: { status: { in: ["FAILED", "PARTIAL"] }, startedAt: { gte: since } },
      orderBy: { startedAt: "desc" },
      take: 5,
      select: { id: true, status: true, error: true, startedAt: true, workflow: { select: { name: true } } },
    }),
    db.workflow.findFirst({
      where: { status: "ACTIVE", trigger: "SCHEDULE", nextRunAt: { not: null } },
      orderBy: { nextRunAt: "asc" },
      select: { name: true, nextRunAt: true },
    }),
  ]);

  const copilots: Record<string, number> = { IDLE: 0, RUNNING: 0, PAUSED: 0, ERROR: 0 };
  for (const g of copilotGroups) copilots[g.status] = g._count._all;
  const workflows: Record<string, number> = { ACTIVE: 0, PAUSED: 0 };
  for (const g of workflowStats) workflows[g.status] = g._count._all;
  const copilotTotal = Object.values(copilots).reduce((a, b) => a + b, 0);
  const hasErrors = errorCopilots.length > 0 || recentFailedRuns.length > 0;

  const STAGE_STATS = [
    { live: sourcesActive, dead: sourcesUnreachable, liveLabel: "active", deadLabel: "inactive/blocked" },
    { live: copilots.IDLE + copilots.RUNNING, dead: copilots.ERROR, liveLabel: "ready/running", deadLabel: "in error" },
    { live: workflows.ACTIVE, dead: 0, liveLabel: "active", deadLabel: "" },
    { live: pendingApprovals, dead: 0, liveLabel: "pending review", deadLabel: "" },
    { live: blogPublished + newsPublished, dead: 0, liveLabel: "blog + news live", deadLabel: "" },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div>
        <h2 className="font-serif text-xl font-semibold">AI &amp; Automation overview</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          One pipeline, five stages: sources constrain what the copilots research, copilots draft content, workflows run them on schedule,
          humans approve in the Approval Center, and approved output publishes to the site. Start here — each stage card links to its management page.
        </p>
      </div>

      {/* Attention block — errors are never silent again */}
      {hasErrors && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle className="font-semibold">Attention needed</AlertTitle>
          <AlertDescription>
            <ul className="mt-1 flex flex-col gap-1.5 text-sm">
              {errorCopilots.map((c) => (
                <li key={c.key} className="flex flex-wrap items-start gap-1.5">
                  <Badge variant="outline" className="mt-0.5 border-transparent bg-destructive text-white">Copilot</Badge>
                  <span>
                    <Link href="/admin/copilots" className="font-medium underline-offset-2 hover:underline">{c.name}</Link> — {c.lastError?.slice(0, 160) ?? "unknown error"}
                  </span>
                </li>
              ))}
              {recentFailedRuns.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start gap-1.5">
                  <Badge variant="outline" className="mt-0.5 border-transparent bg-destructive text-white">{r.status}</Badge>
                  <span>
                    Workflow “{r.workflow.name}” — {r.error ?? "failed"} <span className="text-muted-foreground">({formatDateTime(r.startedAt)})</span>
                  </span>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Pipeline */}
      <section aria-label="AI pipeline">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          {PIPELINE.map((stage, i) => {
            const stats = STAGE_STATS[i];
            return (
              <Link
                key={stage.href}
                href={stage.href}
                className="group relative flex flex-col rounded-lg border bg-card p-4 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-bronze-50">
                    <stage.icon className="h-4.5 w-4.5 text-bronze-dark" />
                  </span>
                  <p className="text-sm font-semibold leading-tight">{stage.title}</p>
                </div>
                <p className="mt-3 line-clamp-4 flex-1 text-xs leading-relaxed text-muted-foreground">{stage.purpose}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2.5 text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {stats.live} {stats.liveLabel}
                  </span>
                  {stats.dead > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-destructive">
                      <AlertTriangle className="h-3.5 w-3.5" /> {stats.dead} {stats.deadLabel}
                    </span>
                  )}
                  <span className="ml-auto inline-flex items-center gap-0.5 text-bronze-dark opacity-0 transition-opacity group-hover:opacity-100">
                    Manage <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Pipeline health strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Copilot fleet</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge variant="outline" className="border-transparent bg-muted text-muted-foreground">Idle {copilots.IDLE}</Badge>
            <Badge variant="outline" className="border-bronze-100 bg-bronze-50 text-bronze-dark animate-pulse">Running {copilots.RUNNING}</Badge>
            <Badge variant="outline" className="border-transparent bg-charcoal text-white">Paused {copilots.PAUSED}</Badge>
            <Badge variant="outline" className="border-transparent bg-destructive text-white">Error {copilots.ERROR}</Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{copilotTotal} registered copilots</p>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Next scheduled run</p>
          <p className="mt-2 text-sm font-medium">{nextRunRow ? formatDateTime(nextRunRow.nextRunAt!) : "Not scheduled"}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={nextRunRow?.name}>{nextRunRow?.name ?? "No active scheduled workflow"}</p>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Approval queue</p>
          <p className="mt-2 flex items-baseline gap-2">
            <span className="font-serif text-2xl font-semibold">{pendingApprovals}</span>
            <span className="text-xs text-muted-foreground">pending</span>
          </p>
          <Link href="/admin/approvals" className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-bronze-dark hover:underline">
            Open Approval Center <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Published (all time)</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            <Badge variant="outline" className="gap-1"><FileText className="h-3 w-3" /> Blog {blogPublished}</Badge>
            <Badge variant="outline" className="gap-1"><Newspaper className="h-3 w-3" /> News {newsPublished}</Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Produced via the AI pipeline after human approval</p>
        </div>
      </div>
    </div>
  );
}
