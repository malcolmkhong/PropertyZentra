/**
 * [INPUT]: depends on Prisma pipeline counts, collectSystemStatus(), shared status badges and admin links
 * [OUTPUT]: renders /admin/ai overview with five pipeline stage cards and the whole-project System status / pipeline gates section
 * [POS]: admin AI overview page; stage cards reflect blocked scheduler/provider status, status rows link to their owning admin screens
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight, Bot, CheckCircle2, ClipboardCheck, Database, Newspaper,
  AlertTriangle, Workflow as WorkflowIcon, FileText,
} from "lucide-react";
import { db } from "@/lib/core/db";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { formatDateTime } from "@/lib/core/format";
import { COPILOT_STATUS_BADGE } from "@/lib/core/status-badges";
import { collectSystemStatus } from "@/lib/core/pipeline-status";
import type { SystemComponent } from "@/lib/core/validation";

export const metadata: Metadata = {
  title: "AI Overview",
  description: "Pipeline status of the PropertyZentra AI & Automation system.",
};
export const dynamic = "force-dynamic";

/** The five pipeline stage cards, in order (their health stats are computed per request). */
const PIPELINE_STAGES = [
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

const SYSTEM_STATUS_BADGE: Record<string, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800",
  disabled: "border-muted bg-muted text-muted-foreground",
  misconfigured: "border-amber-200 bg-amber-50 text-amber-800",
  failing: "border-transparent bg-destructive text-white",
  unknown: "border-bronze-100 bg-bronze-50 text-bronze-dark",
};

const SYSTEM_STATUS_LABEL: Record<string, string> = {
  ok: "Working",
  disabled: "Disabled",
  misconfigured: "Misconfigured",
  failing: "Failing",
  unknown: "Unknown",
};

function StatusRow({ item }: { item: SystemComponent }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border bg-card px-3 py-2.5 text-xs sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-1.5 font-medium">
          {item.link ? <Link href={item.link} className="underline-offset-2 hover:underline">{item.label}</Link> : item.label}
          <Badge variant="outline" className={SYSTEM_STATUS_BADGE[item.status]}>{SYSTEM_STATUS_LABEL[item.status]}</Badge>
        </p>
        <p className="mt-1 text-muted-foreground">{item.message}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Last success: {item.lastSuccessAt ? formatDateTime(item.lastSuccessAt) : "—"} · Last failure: {item.lastFailureAt ? formatDateTime(item.lastFailureAt) : "—"} · Checked: {formatDateTime(item.updatedAt)}
        </p>
      </div>
    </div>
  );
}

export default async function AdminAiOverviewPage() {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const system = await collectSystemStatus();
  const [
    sourcesActive,
    sourcesUnreachable,
    copilotGroups,
    workflowGroups,
    pendingApprovals,
    blogPublished,
    newsPublished,
    errorCopilots,
    recentFailedRuns,
    nextScheduledWorkflow,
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
      where: { status: { in: ["FAILED", "PARTIAL"] }, startedAt: { gte: thirtyDaysAgo } },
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

  const copilotCounts: Record<string, number> = { IDLE: 0, RUNNING: 0, PAUSED: 0, ERROR: 0 };
  for (const group of copilotGroups) copilotCounts[group.status] = group._count._all;
  const workflowCounts: Record<string, number> = { ACTIVE: 0, PAUSED: 0 };
  for (const group of workflowGroups) workflowCounts[group.status] = group._count._all;
  const copilotTotal = Object.values(copilotCounts).reduce((sum, count) => sum + count, 0);
  const hasErrors = errorCopilots.length > 0 || recentFailedRuns.length > 0;

  /** Per stage (same order as PIPELINE_STAGES): healthy count (green) and problem count (red, hidden when 0). */
  const aiComponent = system.components.find((item) => item.id === "ai:provider");
  const workflowComponent = system.components.find((item) => item.id === "workflows");
  const aiBlocked = aiComponent && (aiComponent.status === "failing" || aiComponent.status === "misconfigured");
  const workflowBlocked = workflowComponent && workflowComponent.status !== "ok";
  const stageStats = [
    { healthy: sourcesActive, problems: sourcesUnreachable, healthyLabel: "active", problemLabel: "inactive/blocked" },
    { healthy: aiBlocked ? 0 : copilotCounts.IDLE + copilotCounts.RUNNING, problems: copilotCounts.ERROR + (aiBlocked ? 1 : 0), healthyLabel: "ready/running", problemLabel: aiBlocked ? "provider blocked" : "in error" },
    { healthy: workflowBlocked ? 0 : workflowCounts.ACTIVE, problems: workflowBlocked ? Math.max(1, workflowCounts.ACTIVE) : 0, healthyLabel: "active", problemLabel: workflowComponent?.status === "disabled" ? "blocked — scheduler off" : "not healthy" },
    { healthy: pendingApprovals, problems: 0, healthyLabel: "pending review", problemLabel: "" },
    { healthy: blogPublished + newsPublished, problems: 0, healthyLabel: "blog + news live", problemLabel: "" },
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
              {errorCopilots.map((copilot) => (
                <li key={copilot.key} className="flex flex-wrap items-start gap-1.5">
                  <Badge variant="outline" className="mt-0.5 border-transparent bg-destructive text-white">Copilot</Badge>
                  <span>
                    <Link href="/admin/copilots" className="font-medium underline-offset-2 hover:underline">{copilot.name}</Link> — {copilot.lastError?.slice(0, 160) ?? "unknown error"}
                  </span>
                </li>
              ))}
              {recentFailedRuns.map((run) => (
                <li key={run.id} className="flex flex-wrap items-start gap-1.5">
                  <Badge variant="outline" className="mt-0.5 border-transparent bg-destructive text-white">{run.status}</Badge>
                  <span>
                    Workflow “{run.workflow.name}” — {run.error ?? "failed"} <span className="text-muted-foreground">({formatDateTime(run.startedAt)})</span>
                  </span>
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Project-wide system status / pipeline gates */}
      <section aria-label="System status" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg font-semibold">System status / pipeline gates</h3>
            <p className="mt-1 max-w-3xl text-xs text-muted-foreground">
              One live view of every stage: configuration, scheduler, AI runtime, jobs, storage, payments, background work and business areas.
              A switch that is off shows Disabled, never Working.
            </p>
          </div>
          <Badge variant="outline" className={SYSTEM_STATUS_BADGE[system.overall]}>
            Overall: {SYSTEM_STATUS_LABEL[system.overall]}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs">
          {(["ok", "disabled", "misconfigured", "failing", "unknown"] as const).map((status) => (
            <Badge key={status} variant="outline" className={SYSTEM_STATUS_BADGE[status]}>
              {SYSTEM_STATUS_LABEL[status]} {system.counts[status]}
            </Badge>
          ))}
        </div>
        {[...new Set(system.components.map((item) => item.area))].map((area) => (
          <div key={area} className="flex flex-col gap-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{area}</p>
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
              {system.components.filter((item) => item.area === area).map((item) => <StatusRow key={item.id} item={item} />)}
            </div>
          </div>
        ))}
      </section>

      {/* Pipeline */}
      <section aria-label="AI pipeline">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-5">
          {PIPELINE_STAGES.map((stage, stageIndex) => {
            const stats = stageStats[stageIndex];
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
                    <CheckCircle2 className="h-3.5 w-3.5" /> {stats.healthy} {stats.healthyLabel}
                  </span>
                  {stats.problems > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-destructive">
                      <AlertTriangle className="h-3.5 w-3.5" /> {stats.problems} {stats.problemLabel}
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
            <Badge variant="outline" className={COPILOT_STATUS_BADGE.IDLE}>Idle {copilotCounts.IDLE}</Badge>
            <Badge variant="outline" className={COPILOT_STATUS_BADGE.RUNNING}>Running {copilotCounts.RUNNING}</Badge>
            <Badge variant="outline" className={COPILOT_STATUS_BADGE.PAUSED}>Paused {copilotCounts.PAUSED}</Badge>
            <Badge variant="outline" className={COPILOT_STATUS_BADGE.ERROR}>Error {copilotCounts.ERROR}</Badge>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{copilotTotal} registered copilots</p>
        </div>
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Next scheduled run</p>
          <p className="mt-2 text-sm font-medium">{nextScheduledWorkflow?.nextRunAt ? formatDateTime(nextScheduledWorkflow.nextRunAt) : "Not scheduled"}</p>
          <p className="mt-1 truncate text-xs text-muted-foreground" title={nextScheduledWorkflow?.name}>{nextScheduledWorkflow?.name ?? "No active scheduled workflow"}</p>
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
