# AI Agents

The frontend has no AI chat/assistant by design. AI operates **behind the scenes** as a
research, data-processing, content-management and automation layer. All agent code lives in
`src/lib/automation/engine.ts` and runs exclusively server-side via `z-ai-web-dev-sdk`
(LLM chat completions + `web_search` function invocation).

## Agent roster (11)

| Key | Name | Type | Responsibility |
| --- | --- | --- | --- |
| `orchestrator` | Orchestrator | ORCHESTRATION | Reviews the queue (approvals, drafts, workflows) and keeps the pipeline warm by delegating when idle. |
| `property_data` | Property Data Agent | RESEARCH | Portal listing collection. **Compliance mode:** portal access requires a licensed data agreement, so runs log a WARN and perform no crawl. |
| `news_research` | News Research Agent | RESEARCH | Web-searches Malaysian property news, drafts attributed summary entries (`aiSummary=true`, `status=PENDING`) with original publisher + sourceUrl. Duplicate URLs skipped. |
| `market_research` | Market Research Agent | RESEARCH | Produces research digests (NAPIC releases, banking rates, weekly) as `MARKET_DATA` approvals — informational, only states what sources state. |
| `blog_writer` | Blog Writer Agent | CONTENT | Researches a topic, drafts a markdown article with references → `IN_REVIEW` post + approval. |
| `seo_optimizer` | SEO Agent | CONTENT | Generates SEO title/description for published posts missing metadata (low-risk auto update). |
| `geo_aeo` | GEO/AEO Agent | CONTENT | Audits published articles for answer-engine readiness (headings, direct answers, citations) and logs scores/advice. |
| `fact_checker` | Fact-Checking Agent | QUALITY | Reviews `IN_REVIEW` drafts for unsupported claims; appends flags to the matching approval notes. |
| `content_editor` | Content Editor Agent | QUALITY | Revises drafts for clarity WITHOUT changing facts; bumps `version` and snapshots the prior text to `ArticleVersion`. |
| `publisher` | Publishing Agent | PUBLISHING | Publishes `APPROVED` posts; honours the `aiAutoPublish` setting for pending news (default OFF — nothing publishes silently). |
| `monitoring` | Monitoring Agent | MONITORING | Real HTTP reachability checks against research sources; updates `lastCheckedAt/lastSyncAt/status` and raises WARN logs. |

## Execution guarantees

- Every run updates the agent's stats (`runCount`, success/failure, tokensUsed, costUsd,
  lastRunAt, lastError) so the admin console shows real accounting.
- `PAUSED` agents refuse runs; `costLimitUsd` is enforced.
- Agent output is reviewable: news/blog drafts and digests land in **Admin → Approval Center**;
  admin approval applies the real state transition (see API.md approvals semantics).
- Manual runs: `POST /api/admin/ai-agents/{key}/run` (admin only).
- The orchestrator's log stream is journalled into `WorkflowRun.logs` (JSON) and visible in
  run history in the admin UI.
