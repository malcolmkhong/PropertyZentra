# PropertyZentra AI Constitution

This is the canonical AI instruction file for this project. Read it first in every AI session.
`AGENTS.md` and root `CLAUDE.md` point here.

This file contains **principles and routing only**. Architecture, auth, AI, deployment, testing and
feature details live in the linked source-of-truth documents.

## Core principles

### Automation principle
- Always prioritize automation, including decisions, verification, validation, risk controls, and exception handling.
- Do not recommend human review simply because a process involves risk, uncertainty, or authority. First determine whether code, deterministic rules, APIs, AI, audit logs, confidence thresholds, or other technical controls can manage that risk.
- Human intervention is permitted only when the task genuinely requires human judgment, legal authorization, consent, or physical action that cannot be replaced by automation.
- If automation is possible but not yet reliable, identify and solve the technical limitations. Do not automatically downgrade the architecture to manual workflows.
- **Default principle: Automate everything technically possible. Humans handle only what genuinely requires humans.**

### Evidence-First Principle
- Prove before recommending or claiming. Validate new solutions before adoption.
- Match testing effort to risk and complexity.
- Keep small changes lightweight.

### Test Lifecycle Principle
- Temporary tests must be removed after the task.
- Long-term tests must be retained only when they provide ongoing value.

### Verification principles
- Real integration and user-flow verification are the primary pass gate; details and commands live in `TESTING.md`.
- Every new endpoint, admin page, workflow, migration behavior, or auth change needs a real integration or user-flow test before it is marked done.
- Prefer real user workflows over isolated unit-only tests. No browser automation, Playwright, or screenshots.
- Run the targeted local suite before pushing; fix failures before pushing.
- Do not mark a tracker task done until its test exists and passes.
- Do not verify tracked files after changes. Do not check push/CI/deployment status unless the owner explicitly asks for final verification. A human handles post-deploy verification and reports issues back to the AI.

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
| Verification policy, test commands, historical checks | `TESTING.md` |
| Cron decision protocol and approvals | `docs/CRON-JOB-DECISIONS.md` |
| Active implementation tracker | `docs/REMAINING-TASKS.md` |
| LPEPH verification plan, backfill and handoff notes | `docs/LPEPH-VERIFICATION-PLAN.md` |
| AI assistants, providers/gateways, tool policy, copilots, engine modules | `docs/AI-ASSISTANTS.md` |
| AI tool count and screen coverage | `docs/AI-TOOL-COVERAGE.md` |
| Portal roles, screens, lifecycle and access rules | `docs/PORTAL-ARCHITECTURE.md` |
| Coding conventions, UI inventory, external workspaces | `docs/AGENT-GUIDE.md` |
| Flow and support test structure | `tests/CLAUDE.md` and `tests/support/CLAUDE.md` |

## Working loop

1. Read this file, then the router document(s) for the area you touch.
2. Read the target directory's `CLAUDE.md` (L2) and the target file's L3 header before editing.
3. Make the smallest modular change that satisfies the workflow.
4. Verify with real user-flow/integration tests and the required local checks.
5. Update code, L3/L2/L1 docs and the linked source-of-truth document together.
