/**
 * Monitoring copilots — source health, portal-data compliance guard and the
 * orchestrator that keeps the pipeline warm.
 */
import { db } from "@/lib/core/db";
import { checkSourceUrl } from "@/lib/automation/research";
import type { CopilotHandler } from "./types";

export const monitoringCopilots: Record<string, CopilotHandler> = {
  async property_data(run) {
    const { push } = run;
    let items = 0;
    push("WARN", "Portal listing collection skipped — iProperty/PropertyGuru access requires a licensed data agreement. No automated crawl was performed (compliance policy)."
    );
    return items;
  },

  async monitoring(run) {
    const { push } = run;
    let items = 0;
    const sources = await db.researchSource.findMany({ where: { status: { in: ["ACTIVE", "INACTIVE"] } }, take: 8 });
    for (const s of sources) {
      const ok = await checkSourceUrl(s.url);
      await db.researchSource.update({
        where: { name: s.name },
        data: { lastCheckedAt: new Date(), ...(ok ? { lastSyncAt: new Date(), status: "ACTIVE" } : { status: "INACTIVE" }) },
      });
      items++;
      push(ok ? "INFO" : "WARN", `Source ${ok ? "reachable" : "unreachable"}: ${s.name}`);
    }
    return items;
  },

  async orchestrator(run) {
    const { push, logs } = run;
    let items = 0;
    const [pendingApprovals, drafts, pendingNews, activeWorkflows] = await Promise.all([
      db.approval.count({ where: { status: "PENDING" } }),
      db.blogPost.count({ where: { status: "IN_REVIEW" } }),
      db.newsArticle.count({ where: { status: "PENDING" } }),
      db.workflow.count({ where: { status: "ACTIVE" } }),
    ]);
    push("INFO", `System queue: ${pendingApprovals} approvals pending, ${drafts} drafts in review, ${pendingNews} news pending, ${activeWorkflows} active workflows.`);
    if (pendingApprovals === 0 && drafts === 0 && pendingNews === 0) {
      push("INFO", "Queue empty — assigning a news research task to keep the pipeline warm.");
      items = await run.runAgent("news_research", { maxItems: 1 }, logs);
    }
    return items;
  },
};
