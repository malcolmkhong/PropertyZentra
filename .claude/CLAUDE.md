# PropertyZentra AI Constitution

This is the canonical AI instruction file for this project. Read it first in every AI session.
`AGENTS.md` and root `CLAUDE.md` point here.

This file contains **principles and routing only**. Architecture, auth, AI, deployment, testing and
feature details live in the linked source-of-truth documents.

## Core principles

### Question framing
- Assume my questions concern future plans unless I explicitly say "now", which refers to the current situation.

### Communication style
- Reply to me in English only. Do not use Chinese.
- Use simple, natural, everyday English that is easy to understand.
- Avoid technical jargon and complicated terms.
- Explain things in plain English, as if talking to a normal person.

### Automation principle
- Always prioritize automation, including decisions, verification, validation, risk controls, and exception handling.
- Do not recommend human review simply because a process involves risk, uncertainty, or authority. First determine whether code, deterministic rules, APIs, AI, audit logs, confidence thresholds, or other technical controls can manage that risk.
- Human intervention is permitted only when the task genuinely requires human judgment, legal authorization, consent, or physical action that cannot be replaced by automation.
- If automation is possible but not yet reliable, identify and solve the technical limitations. Do not automatically downgrade the architecture to manual workflows.
- **Default principle: Automate everything technically possible. Humans handle only what genuinely requires humans.**

### Evidence-First Principle
- Prove before recommending or claiming. Validate new solutions before adoption.
- Match testing and verification effort to risk and complexity.
- Keep small changes lightweight.
- Passing tests are evidence only for what they executed. Isolated or mocked checks never prove
  end-to-end functionality.

### Verification principles
- **User-side correctness:** the ultimate verification target is observable behaviour through the
  real application path — user actions, API calls, authentication, data, storage, errors and
  security boundaries. Isolated logic, component or contract tests do not establish that a feature
  works.
- **Complete scope:** verify relevant logic, integration, data and migration behaviour, error
  handling, security boundaries and user workflows. Trace the path and failure modes before
  choosing tests; do not omit critical verification because pieces look correct.
- **Risk-based depth:** depth follows complexity, impact, dependencies and failure risk. Protect
  critical paths strongly; keep simple low-risk changes light. No fixed test quantities and no
  coverage targets.
- **Behavioural accuracy:** verify actual execution outcomes. Use real dependencies when their
  behaviour is part of the claim; mock only external boundaries outside it and label that evidence
  partial. A successful intermediate step is not proof of the final outcome.
- **Purposeful coverage:** every test protects a stated observable behaviour or critical contract.
  Remove duplicated, artificial and obsolete tests.
- **Evidence integrity:** report **Verified**, **Partially verified**, or **Not verified**.
  Failures, skipped tests, missing prerequisites and execution limits are reported accurately.
  Required suites fail loudly on missing prerequisites; no silent skips to green.
- **Test lifecycle:** temporary tests are removed after the task. Long-term tests remain only when
  they provide ongoing value. Tests are deterministic, self-contained, clean up their data, and
  never rely on an externally started server.
- **Verification gate:** every new endpoint, admin page, workflow, migration behaviour or auth
  change needs real integration or user-flow verification before it is marked done. Run targeted
  local checks before pushing; fix failures before pushing. Do not mark a tracker task done until
  its verification exists and passes.
- Do not verify tracked files after changes. Do not check push/CI/deployment status unless the
  owner explicitly asks for final verification. A human handles post-deploy verification and
  reports issues back to the AI.
- Test layers, commands, prerequisites, risk depth and evidence rules live in `TESTING.md`.

### Release trigger
- When the owner says **“ship it”**, run the full release workflow without asking separately for commit/push approval: commit the current relevant changes (never `.env*` or secrets), push the current branch, let auto-promote run CI checks and merge to `main`, let the release workflow build the staged container, run the controlled `prisma migrate deploy` with the advisory lock, promote the deployment, and run post-deploy verification.
- If the branch is not eligible for auto-promote (`fix/**`, `feat/**`, or `auto/**`), create/follow the correct release path rather than pushing a random branch.
- “ship it and verify” additionally asks for final CI/deployment status verification; otherwise do not poll status.

### Safety and documentation
- Never commit `.env*` or secrets; never reveal secret values. Keep secrets server-side.
- Never run migrations during Docker image construction.
- No new cron job without owner approval; follow `docs/CRON-JOB-DECISIONS.md`.
- Code and documentation are two phases of the same system. When a rule, module, route, schema, or auth behavior changes, update the L3 file header, L2 module map, L1 links, and linked source-of-truth document in the same change.
- When a rule changes, update this file and the linked source-of-truth document in the same change.

## Source-of-truth router

| Topic | Read this document |
| --- | --- |
| System map, modules, AI architecture, LPEPH overview | `ARCHITECTURE.md` |
| Infrastructure, environment, CI/CD, release pipeline, migrations, Vercel container, secrets | `DEPLOYMENT.md` |
| Authentication, Better Auth/Sentinel, RBAC, PDPA, data handling | `SECURITY.md` |
| Consent-gated PostHog analytics, Vercel Speed Insights, replay and AI Observability | `DEPLOYMENT.md`, `SECURITY.md`, `src/lib/analytics/CLAUDE.md` and `docs/legal/privacy-policy.*` |
| Verification policy, layers, commands, evidence rules | `TESTING.md` |
| Production safety, concurrency, cost, abuse, reliability and scale rules for new features | `docs/PRODUCTION-ENGINEERING-PRINCIPLES.md` |
| Public caching, cache tags, loading boundaries, lazy AI dock | `docs/PERFORMANCE.md` |
| Cron decision protocol and approvals | `docs/CRON-JOB-DECISIONS.md` |
| Active implementation tracker | `docs/REMAINING-TASKS.md` |
| AI memory upgrade tracker, lifecycle gaps, staged plan | `docs/AI-MEMORY-UPGRADE.md` |
| Knowledge base, citations, admin review and context knowledge tab | `docs/KNOWLEDGE-BASE.md` |
| LPEPH verification plan, backfill and handoff notes | `docs/LPEPH-VERIFICATION-PLAN.md` |
| AI assistants, providers/gateways, tool policy, copilots, engine modules | `docs/AI-ASSISTANTS.md` |
| AI tool count and screen coverage | `docs/AI-TOOL-COVERAGE.md` |
| Portal roles, screens, lifecycle and access rules | `docs/PORTAL-ARCHITECTURE.md` |
| Coding conventions, UI inventory, external workspaces | `docs/AGENT-GUIDE.md` |
| Flow and support test structure | `tests/CLAUDE.md` and `tests/support/CLAUDE.md` |

## Shared memory

Magpie memory (`mcp__magpie-memory__*`) holds cross-project preferences, feedback, rules and references.

1. At session start and before project decisions, call `memory_search` with `project: "A:\\Marcus"` and `scope: "all"`. Pass the project explicitly: the magpie server can resolve its working folder to `C:\Windows\system32` and then miss project memories. No query lists all memories.
2. Save cross-project preferences, rules and feedback with scope `global`. Save PropertyZentra facts with `project: "A:\\Marcus"`.
3. Save pointers and non-obvious facts only. Never save secret values. Project rules, architecture and state stay in the repo documents.
4. User rules win. Explicit user instructions, global `CLAUDE.md`, `.claude/CLAUDE.md` and the linked source-of-truth documents override any memory that conflicts with them.

## Working loop

1. Read this file, recall magpie memory with explicit `project: "A:\\Marcus"`, then read the router document(s) for the area you touch. For every new or changed feature, read `docs/PRODUCTION-ENGINEERING-PRINCIPLES.md` and apply its feature review gate.
2. Read the target directory's `CLAUDE.md` (L2) and the target file's L3 header before editing.
3. Make the smallest modular change that satisfies the workflow.
4. Verify with real user-flow/integration tests and the required local checks.
5. Update code, L3/L2/L1 docs and the linked source-of-truth document together.
