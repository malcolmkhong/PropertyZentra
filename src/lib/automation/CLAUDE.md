# src/lib/automation/

> L2 | Parent: `.claude/CLAUDE.md`

- `scheduler-gate.ts`: React-free scheduling gate. `shouldStartInProcessScheduler()` allows only self-hosted production Node processes; Vercel, local dev and tests return false. Also exports UTC heartbeat and hourly map-prune timing helpers.
- `scheduler.ts`: single automation tick contract. `runSchedulerTick()` runs due SCHEDULE workflows, blog publishing, new-match notifications, appointment lifecycle, stale workflow recovery, heartbeat and map pruning; returns workflow promises in `background` for route `after()` and accepts `workflowMaxRuntimeMs` so the cron route can cap workflow execution inside its function lifetime. `startScheduler()` starts the self-hosted 60-second loop only when the gate allows. Tick route records scheduler/background outcomes and honors the Worker switch header.
- `engine.ts`: workflow lifecycle core. Owns `WorkflowRun` RUNNING state, claim-first scheduled occurrences, cross-instance DB active-run check, a per-workflow advisory lock around active check + run creation, journal, total run deadline, step retry/timeout, cancellation checks between steps, and stale-run recovery tied to each workflow's `timeoutMinutes` plus a 5-minute grace window. `startWorkflowRun()` preflights active state, step copilot existence, scheduler-off gate for scheduled runs (self-hosted in-process production bypasses the stored Worker switch), and shared AI readiness for LLM steps before creating a run.
- `workflow-policy.ts`: React/Prisma-free timing policy. Computes a workflow run's capped timeout, deadline, remaining time and stale threshold; engine tests import it without loading Prisma.
- `agent-params.ts`: client-safe copilot run-parameter option lists shared by admin UI and engine defaults.
- `appointment-lifecycle.ts`: compatibility re-export of `src/lib/services/appointment-lifecycle.ts`.
- `cloud-retention.ts`: R2 archive key and envelope contract shared with `src/features/archive`; exports `archiveRoleForAssistant` (MEMBER stays local, only INVESTOR/AGENT archive) and owner-type metadata for personal/agency archives.
- `llm.ts`: structured copilot AI calls through the central provider runtime.
- `research.ts`: registered source lookup, RSS/feed/web search and source health checks for copilots.
- `copilots/index.ts`: copilot registry, `runAgent()` lifecycle, shared AI readiness gate for LLM copilots, cost tracking, `RUNNING`/`IDLE`/`ERROR` updates and status outcomes recorded under `copilots`.
- `copilots/content.ts`: content-generation copilots.
- `copilots/monitoring.ts`: source/SEO/monitoring copilots.
- `copilots/research.ts`: news, market, banking and property-research copilots.
- `copilots/types.ts`: copilot handler and run-context contracts.

[PROTOCOL]: Update this header on change, then check CLAUDE.md
