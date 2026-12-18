# PropertyZentra AI Constitution

This is the canonical AI instruction file for this project.

Read this file first in every AI session. `AGENTS.md` and root `CLAUDE.md` point here.

Source-of-truth documents:
- `ARCHITECTURE.md` — system map and module boundaries.
- `DEPLOYMENT.md` — infrastructure, migrations, CI/CD, secrets.
- `SECURITY.md` — auth, PDPA, and data handling rules.
- `docs/CRON-JOB-DECISIONS.md` — dynamic cron decision protocol.
- `docs/REMAINING-TASKS.md` — active tracker for all remaining implementation work.
- `docs/LPEPH-VERIFICATION-PLAN.md` — active LPEPH license verification plan and handoff notes.
- `docs/AI-ASSISTANTS.md` — assistant behavior details.
- `docs/AI-TOOL-COVERAGE.md` — tool coverage.

When a rule changes, update this file and the linked source-of-truth document in the same change.

Automation principle:
- Always prioritize automation, including decisions, verification, validation, risk controls, and exception handling.
- Do not recommend human review simply because a process involves risk, uncertainty, or authority. First determine whether code, deterministic rules, APIs, AI, audit logs, confidence thresholds, or other technical controls can manage that risk.
- Human intervention is permitted only when the task genuinely requires human judgment, legal authorization, consent, or physical action that cannot be replaced by automation.
- If automation is possible but not yet reliable, identify and solve the technical limitations. Do not automatically downgrade the architecture to manual workflows.
- **Default principle: Automate everything technically possible. Humans handle only what genuinely requires humans.**

Evidence-First Principle:
- Prove before recommending or claiming. Validate new solutions before adoption.
- Match testing effort to risk and complexity.
- Keep small changes lightweight.

Test Lifecycle Principle:
- Temporary tests must be removed after the task.
- Long-term tests must be retained only when they provide ongoing value.

Release trigger:
- When the owner says **“ship it”**, run the full release workflow without asking separately for commit/push approval: commit the current relevant changes (never `.env*` or secrets), push the current branch, let auto-promote run CI checks and merge to `main`, let the release workflow build the staged container, run the controlled `prisma migrate deploy` with the advisory lock, promote the deployment, and run post-deploy verification.
- If the branch is not eligible for auto-promote (`fix/**`, `feat/**`, or `auto/**`), create/follow the correct release path rather than pushing a random branch.
- “ship it and verify” additionally asks for final CI/deployment status verification; otherwise do not poll status.

Verification rule:
- Local verification runs real integration and E2E-like user workflows against actual flows. These cover database, storage, authentication, UI interactions, success results, and error handling.
- GitHub CI runs lightweight checks only: frozen Bun install, lint, typecheck, build-only standalone validation, dependency security audit gate, and deployment compatibility validation. CI does not run heavy workflow tests already passed locally.
- CI uses no production database, R2, or authentication credentials. `next build` must pass without `DATABASE_URL`/`DIRECT_URL`, and `scripts/build-production.ts` removes database credentials from the build environment.
- Every new endpoint, admin page, workflow, migration behavior, or auth change must include a real integration or user-flow test before it is marked done.
- Run the targeted local test suite before pushing. Fix failures before pushing.
- Do not write meaningless unit-only tests or isolated function tests when a real user workflow test is possible.
- Do not mark a tracker task done until its test exists and passes.
- Do not verify tracked files after changes.
- Do not check push results, CI runs, or deployment status after pushing unless the owner explicitly asks for final verification.
- A human handles post-deploy verification and reports issues back to the AI.
- Auto-promotion: pushes to `fix/**`, `feat/**`, or `auto/**` run `.github/workflows/auto-promote.yml`; it runs frozen install, typecheck, lint, production build validation, dependency security, and deployment compatibility, then merges to `main` only after Vercel Preview status `success` and exact head SHA match.
- Production releases: `Verify` success on `main` triggers `.github/workflows/release-production.yml`. The release job confirms mandatory checks and current `main` SHA, stages a production-target Vercel container deployment with `autoAssignCustomDomains=false`, records the VCR image digest/deployment/build metadata, runs controlled `prisma migrate deploy` with an advisory lock, verifies migration state, promotes the exact staged deployment without rebuild, runs post-deploy verification, and marks status/alert on failure. Never run migrations during Docker image construction.
- Vercel production must use the `Container` framework preset and `Dockerfile.vercel`. Never leave the project preset as `Next.js`: that creates 430 per-route lambdas and recreates Functions Storage overage. Verify a deployment shows a container image, not 430 Function outputs. Keep `autoAssignCustomDomains=false` and `vercel.json` `git.deploymentEnabled.main=false`; the release workflow owns production promotion. Vercel Skew Protection is unavailable on Hobby and not guaranteed for Container Runtime; do not claim `deploymentId` equals Skew Protection.

Testing standards:
- Integration tests verify connected components, APIs, services, and database operations.
- E2E tests are the primary pass gate. They start with actual UI interactions such as button clicks and form submissions, then follow the complete execution pipeline to the final UI result. No browser automation, Playwright, or screenshots.
- Lint checks code quality.
- Typecheck verifies type correctness.
- Prioritize real user workflows. Test success paths, failures, and edge cases.
- Do not treat isolated backend tests as E2E coverage.
- Fix every failure and rerun the affected tests before marking work complete.

External workspaces:
- `A:\rq-work` is the external planning, design, QA, and work-board folder. Use it for briefs, task boards, design notes, historical test scripts, and coordination files. Key files: `TASKBOARD.md` for work status, `PROJECT-FACTS.md` for old workspace facts, and brief files such as `QA-BRIEF.md` or `REALCASE-BRIEF.md`. Treat it as historical/context material, not as current source code unless the owner asks.
- `A:\rq-chat-test` is the external isolated chat/map testing folder. Use it for real browser/CDP test scripts, test logs, screenshots, and the copied database `chat-test.db`. It is for testing on the test server, not for production code or live data. The old rule was: use `http://127.0.0.1:3001` and `chat-test.db`; never touch `localhost:3000` live dev DB. Confirm current server/db details before use because this folder is outside the repository and may drift.
- Neither folder is part of this repository. Do not assume files there are current. Read only when the task needs briefs, historical QA evidence, or isolated test fixtures. Do not copy old brand names, old auth names, old paths, or stale decisions from those folders into the repository.

---

## Authentication

Better Auth runtime lives in `src/lib/auth/better.ts` with `dash()` and `sentinel()` from
`@better-auth/infra`; `src/lib/auth/client.ts` adds `sentinelClient()` (fingerprint headers and
automatic PoW solving). `BETTER_AUTH_API_KEY` is required; `BETTER_AUTH_IDENTIFY_URL` is rendered
as layout metadata for the browser identify URL. Sentinel risk checks fail open on Infra outages.
Better Auth owns Google sign-in (primary), optional email/password sign-in and sign-up, credential
accounts and database sessions. `databaseHooks` creates default consent rows and blocks suspended
sessions; `src/lib/auth/google.ts` is the shared Google-provider capability check. Details: `SECURITY.md`.

## LPEPH verification

Agent, Member and Firm registrations verify automatically against the LPEPH BIS public search
through `src/lib/services/license-verification.ts` (`POST /api/agent/license-verification`; admin
recheck `POST /api/admin/agents/[id]/verify-license`; admin backfill
`POST /api/admin/agents/backfill-license-verification` in `license-verification-backfill.ts` + Agents screen button). The user picks one criteria and enters only
the registration number; the service fetches the profile, name, firm and status, stores the
snapshot on `User` (`licenseVerificationStatus`, `licenseVerificationCategory`,
`licenseVerificationExpiresAt`, `licenseVerifiedName`, `licenseVerifiedFirm`,
`licenseVerifiedFirmNo`, `licenseVerifiedPhotoUrl`, `licenseVerificationReason`), and resets
verification when license or agency changes. `requireVerifiedAgent()` plus the AI/API gates require
`VERIFIED` and an unexpired expiry on top of approved AGENT status. The public directory shows only
verified agents. Plan and handoff notes: `docs/LPEPH-VERIFICATION-PLAN.md`.

# AI Agents

AI works in two places, both server-side and both through the AI provider runtime
(`src/lib/ai/runtime.ts` → `runAiCompletion`) using the providers set up in
Admin → Settings → AI provider (copilots: the platform provider; assistants: the models allowed on
the Assistants page). Every call is recorded in the usage ledger (`AiUsageLog`).

Provider and gateway layer:
- Providers: static presets live in `src/lib/ai/providers/presets.ts` (plus the legacy `custom`
  preset with its `aiCustomFlavor` setting). Dynamic providers live in the `AiCustomProvider`
  table with ids `custom_<providerKey>` and are managed on Admin → AI & Automation → AI Providers
  (`/admin/ai/providers`; `/api/admin/ai/custom-providers`). `src/lib/ai/provider-config.ts` stores
  each provider's base URL, selected model, model cache and connection state in Setting
  `aiProviderConfig`; custom provider CRUD and validation live in `providers/custom.ts` and
  `services/custom-providers.ts`. Provider credentials (`aiProviderConfig` keys and
  `AiCustomProvider.encryptedApiKey`) are AES-256-GCM encrypted with
  `PROVIDER_KEY_ENCRYPTION_SECRET` (`providers/secret-box.ts`) and returned only as masked previews.
- Model discovery and selection: `POST /api/admin/ai/models` with `{ providerId }` refreshes that
  provider's live list through `services/ai-models.ts` → `syncAiModels` (discovery calls the provider
  listing API directly); without a body it syncs the separate Cloudflare Workers AI
  `AiModelCatalogue` shown at `/admin/ai/models`, which does not drive runtime model selection yet.
  Assistant model choices include static providers with saved keys and enabled custom providers;
  Settings → AI provider selects the platform provider and model. `POST /api/admin/ai/test`
  runs the real completion probe for the selected or supplied provider.
- Gateways: `src/lib/ai/gateway/` defines the `GatewayAdapter` contract (`isConfigured`, `resolve`)
  and a registry. `AI_GATEWAY_ID` selects the active adapter (default `cloudflare`; unknown ids fail
  closed). The Cloudflare adapter owns Cloudflare URL normalization, protocol-prefix handling,
  custom `gatewayProviderPath` composition and `cf-aig-authorization`; wire adapters only merge
  `cfg.headers` and use `cfg.chatPath`. Production always uses the active gateway and fails closed
  when unconfigured; `AI_RUNTIME_MODE=dev-direct` applies to non-production only.

1. **AI assistants (chat dock)** — three assistants for signed-in users on one engine: the
   Console Assistant (`/admin`, admins), the Agent Assistant (`/agent`, approved agents) and the
   PropertyZentra Assistant (public pages and `/account`, everyone signed in) —
   `src/components/chat/ai-dock.tsx` → `POST /api/ai/chat` → `src/lib/ai/chat-turn.ts` →
   `src/lib/ai/chat-engine.ts`. They answer questions and act on the platform through **tools**.
   Profiles, models, prices, confirmation cards and histories: `docs/AI-ASSISTANTS.md`.
2. **Copilots (background agents)** — 11 automated workers run on demand or by workflow
   schedule (`src/lib/automation/`: `engine.ts` runs workflows, `copilots/` holds each copilot,
   `research.ts` the sources and feeds, `scheduler.ts` the every-minute check).
3. **Cron decision system** — every new feature must be evaluated for scheduled execution.
   The AI decides whether cron is needed, presents a recommendation, and waits for owner approval
   before implementation. Rules and approval format: `docs/CRON-JOB-DECISIONS.md`.
   Approved job: `CHAT_ARCHIVE_RETENTION` runs daily at 03:00 Malaysia through Cloudflare Cron →
   `POST /api/jobs/tick` → `AiJobLedger` → `src/features/jobs/registry.ts` → `src/features/archive/retention.ts`.
   It archives and verifies member/agent chat sessions older than 90 days in R2 before deleting source rows.

## AI assistants (chat dock)

- **Assistants:** `src/lib/ai/assistants/` — contract `types.ts`, page → assistant and Auto model
  routing `routing.ts`, built-in personas and defaults `defaults.ts`, profile parsing / validation
  `profiles.ts`, storage (Setting `aiAssistants`) `store.ts`, models `models.ts`, prices `billing.ts`,
  card lifecycle `actions.ts`. Admins edit them on AI & Automation → Assistants (name, greeting,
  starters, tools, models + prices + Auto roles, default model, extra instructions, max steps, time
  limit, ask before every change, charge credits). The AI cannot change assistant settings.
- **Tools:** `src/lib/ai/tools/catalog.ts` (what the AI may call, per role, and whether it reads or
  writes — `effect`) and `src/lib/ai/tools/executors/` (what each tool does, one file per category).
  Each tool maps to an entry in the permission catalog (`src/lib/ai/permission-catalog.ts`). An
  assistant offers only its enabled tools (profile tools ∩ its role's reach); a call to any other
  tool is refused and audited. How to add one: `docs/AI-ASSISTANTS.md`.
- **Roles:** the Console Assistant's tools run as ADMIN (platform-wide data); the Agent Assistant's
  as AGENT (own listings, leads, enquiries, viewings); the PropertyZentra Assistant's as USER (public data and
  own records) — also for staff using it on public pages. Guests get no assistant.
- **Gate:** every tool call goes through `src/lib/ai/tools/gate.ts`. The permission matrix
  (Admin → Settings, AI permissions section; overview in Admin → Permissions) decides per action:
  ALLOWED, APPROVAL or FORBIDDEN. Reads that are allowed run at once. A write becomes a
  **confirmation card** (an AI_ACTION approval in state PROPOSED) that the user confirms, or submits
  for approval when the matrix says APPROVAL; an admin whose assistant asks only "when required"
  runs allowed writes directly and approves / denies on the card. Pending requests are decided in the
  Approval Center or on the card; the result is posted back to the chat. Every call is audit-logged.
  The AI can read the matrix but never change it. Human-only actions (all deletes, bulk
  overwrite, log purge, database restore/wipe, code & deploy, permission rules) have no tool
  and are always FORBIDDEN; a refusal names the screen where a person does it.
- **Check before a card:** `previewAction` (`src/lib/ai/tools/preview.ts`) runs the tool with
  `ctx.dryRun` (tools listed in `PREFLIGHT_TOOLS`): record lookups, ownership, allowed values,
  required fields and status moves (the services' exported status-flow maps `ENQUIRY_STATUS_FLOW`,
  `APPOINTMENT_STATUS_FLOW`, `AGENT_STATUS_FLOW`), and lists the fields that would change
  (`previews/fields.ts`, `previews/moves.ts`). An invalid request never becomes a card; the reason goes
  back to the model. If a confirmed or approved action still fails when it runs, it is marked
  **FAILED** and the card / notification says why.
- **Malaysia time:** every date and time a tool shows is Malaysia time (`formatDate`,
  `formatDateTime`, `malaysiaIsoDate` in `src/lib/format.ts`), whatever the server's zone;
  date-time arguments without an offset ("2026-12-10T15:00" for `preferredAt` / `scheduledAt`)
  are read as Malaysia time (`malaysiaDateTimeArg` in `executors/shared.ts`).
- **Coverage:** 89 tools covering listings, projects, areas, transactions, market statistics,
  banking, blog, news, users, agents, enquiries, leads, viewings, notifications, settings,
  AI provider and models, copilots, workflows (create / configure / run / cancel), approvals,
  sources, media, logs, API keys and subscriptions, credits, database backup, and the
  signed-in user's own profile, alerts, agent application, viewing requests and enquiries on a
  listing (`viewing_request_create`, `enquiry_create` — the listing page's forms, same services). Reads include an agent's own
  listings (`my_listings`), an enquiry conversation (`enquiry_thread_read`), all copilots
  (`copilots_list`), workflows with their runs (`workflows_list`, `workflow_get`) and approvals in
  every lifecycle state with their outcome (`approvals_list`); results carry record ids / slugs.
  Every non-destructive action of the admin, agent and account screens has a tool — see
  `docs/AI-TOOL-COVERAGE.md`.
- **Same rules as the screens:** write tools call the same services as the API routes
  (`src/lib/services/`), so fields are validated by the same rules and allow-lists. Choice
  fields accept the stored code or an everyday word ("condo", "semi-d", "freehold") and
  reject anything else with the list of valid values (`matchChoice` in `src/lib/listing-fields.ts`);
  unknown argument names are rejected too.
- **Secrets:** tool results that contain a secret (temporary password, new API key) are shown
  once in the reply (or on the card) and masked in the stored chat history; secret inputs (provider
  API key) are masked in history, audit log and approval payloads.
- **Loop:** the model replies with text, one JSON tool call
  `{"intent": "lookup|change|display", "reason": "need_live_data|need_private_data|need_specific_record|user_commanded_change|need_ui_result", "thought": "…", "tool": "…", "args": {…}, "view"?: {…}}` or a batch of up to 3 independent reads
  `{"intent": "lookup", "reason": "…", "thought": "…", "calls": [{"tool", "args", "view"?}, …]}` run in parallel (writes in a batch are
  refused; `chat-protocol.ts`, `chat-steps.ts`; `thought` = an optional one-sentence reason in the
  reply language, shown in the dock's "Thought process" panel); `chat-policy.ts` refuses tool steps
  without a valid intent/reason pair before the permission gate, and the prompt's no-tool-first rule
  stops topic mentions and general property talk from triggering tools. No tool is the default: use a
  tool only for current platform data, private account data, a specific record, a clear change
  command, or a UI component result. up to the
  assistant's max steps (defaults 12 / 8 / 6) within its time limit (200 / 150 / 90 s), after which it
  answers with what it has. A prepared card or a pending approval does not end the turn: later steps
  continue and the answer lists what waits for review.
- **Engine modules:** `prompts/` (`index.ts`; `core/` for universal protocol, tool policy, grouped tool list, honesty, confirmation,
  refusal, facts, presentation and context rules; `member/`, `agent/`, `admin/` for that role's
  persona, scope, facts and rules), house rules, the user's name, enabled tools,
  human-only actions with their screens, the pages the role can open (`page-links.ts`, the one page
  map), platform facts (cards are not editable; members cannot change listings), today's date and
  time in Malaysia time, honesty and refusal rules; `chat-history.ts` (the latest 10 messages within
  ~10K characters replayed as an action trace: tool calls, results, cards with their CURRENT state,
  decisions as platform updates, the latest reply's blocks as one "UI shown: b1 …" line; reasoning,
  failures and block props are not replayed), `chat-guards.ts` (a claimed
  change / look-up without a tool call, or a dangling "I'll look it up…" ending → one re-prompt, then
  a safe answer; refusals and negated clauses — "I can't see the queue here", "nothing was changed" —
  are never claims), `chat-language.ts` (reply language detected per message; a message without a
  clear signal inherits the previous one; the language is restated after the latest message),
  `chat-answer.ts` (site links made relative, listings the answer names), `chat-replies.ts`,
  `chat-completion.ts` (AI calls, retry, usage), `chat-steps.ts` (step records, batch rules,
  `ui_show`), `chat-blocks.ts` (the turn's GenUI blocks), `chat-stop.ts` (running turns, Stop),
  `chat-posts.ts` (platform posts into a chat, incl. a started run's progress block),
  `chat-assistant.ts` (which assistant, eligibility, on/off) and `chat-turn.ts` (session, model,
  billing incl. daily free messages, charge, stored reply).
- **Stop:** the stream being cancelled / the request aborted, or `POST /api/ai/chat/stop`
  `{ sessionId }`, ends the turn before its next AI call or tool step (an AI call in flight is
  aborted); the reply lists what was done (`meta.stopped`) and only completed AI calls are charged.
- **Reliability:** an empty or failed completion is retried once (1.5 s); finished steps are kept and
  a partial answer is given (`meta.partial`); when nothing could be done the user gets a friendly
  message (the provider's error only for admins), stored as the reply (`meta.failed`).
- **Reasoning & progress:** provider reasoning (`reasoning_content` / `reasoning`, `<think>` blocks,
  Anthropic `thinking`) is captured by the wire adapters, trimmed (up to 1,500 characters per step),
  secret-masked, stored with the reply and never sent back into the model's history. With
  `Accept: application/x-ndjson`, `POST /api/ai/chat` streams one JSON event per line —
  `started` → `thinking` → `reasoning_delta {step, text}` … → `step_started` → `block_start` →
  `step_finished` → `block_end` / `block_patch` → `action_proposed` → … → `message` (with the reply's
  `blocks`) or `error`; without that header it answers with one plain JSON
  body. For the live view the OpenAI-compatible adapter streams the provider reply (SSE) so the
  reasoning arrives as it is generated (masked, capped like the stored text); the dock reveals it
  like typing. Details: `docs/AI-CHAT-UI.md`.
- **Generative UI:** results appear as live site components (listing cards, charts, rate tables,
  record lists, forms, run progress — 17 approved components in `src/lib/genui/registry.ts`). The
  model only picks a component (`view`, `ui_show`) and may anchor it in the answer (`[[b1]]`); props
  come from the tool result on the server, zod-checked. Block actions (load more, sort, tabs, forms)
  use `POST /api/ai/chat/blocks/[id]/events` — re-reads free (20 / min), changes always a card.
  Copilot / workflow runs started from the Console chat show a live `run-progress` card. Old replies
  render as before. Details: `docs/AI-GENUI.md`.
- **Models:** each assistant allows 1–8 models of any provider with a saved key; users pick one or
  Auto (fast model for look-ups, strong model for write / multi-step / analysis requests). Each reply
  runs on its own provider (`runAiCompletion({ provider, model, usageContext })`).
- **Credits:** per model, in sen per 1,000 tokens: the assistant's price, else the platform price
  (`aiModelCreditPrices`), else the tier default (fast `creditsDefaultSenPer1kTokens` = 1 sen,
  strong 3 sen) raised to the provider's cost when known (`creditsUsdToMyrRate`). Exempt roles
  (`creditsExemptRoles`, ADMIN and AGENT by default) and assistants with credits off pay nothing; the
  first `creditsDailyFreeMessages` (10) replies per Malaysia day of a paying user are free. Usage per reply, per chat and
  in the usage ledger (`AiUsageLog` with assistant / chat / user). Details: `docs/AI-ASSISTANTS.md`.
## Copilots

Each copilot can override the model and add standing instructions
(Admin → Copilots → Configure); an empty model follows the platform model, and the
instructions are added after the copilot's built-in prompt.
Research copilots (news, blog, market) use the provider's live web search when it has one
and Network access is on (OpenRouter, Anthropic); otherwise they read the Feed URL of the
active sources in Admin → Sources (Malaysian property feeds such as EdgeProp.my and
The Malaysian Reserve Property).

### Roster (11)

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

### Execution guarantees

- Every run updates the agent's stats (`runCount`, success/failure, tokensUsed, costUsd,
  lastRunAt, lastError) so the admin console shows real accounting.
- `PAUSED` agents refuse runs; `costLimitUsd` is enforced.
- Agent output is reviewable: news/blog drafts and digests land in **Admin → Approval Center**;
  admin approval applies the real state transition (see API.md approvals semantics).
- Manual runs: `POST /api/admin/copilots/{key}/run` (admin only), or ask the AI assistant
  ("run the news copilot").
- The orchestrator's log stream is journalled into `WorkflowRun.logs` (JSON) and visible in
  run history in the admin UI.
