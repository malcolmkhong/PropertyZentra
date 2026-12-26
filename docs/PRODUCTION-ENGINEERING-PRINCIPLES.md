# Production Engineering Principles — feature review gate for scale, safety, cost and reliability

Read before designing any new feature, route, API, AI tool, job, payment flow, cache, schema change or
external integration. Apply the feature review gate before marking work done.

This document is the source of truth for production engineering decisions. `.claude/CLAUDE.md` is the
entry point. When this document conflicts with `.claude/CLAUDE.md`, `.claude/CLAUDE.md` wins.
Verification policy lives in `TESTING.md`. Public caching design lives in `docs/PERFORMANCE.md`.
Deployment and release rules live in `DEPLOYMENT.md`.

## Scope and production profile

These principles apply to every new or changed:

- page, route handler, public API or authenticated API;
- service, query, schema model or migration;
- AI tool, prompt, provider adapter, quota or cost control;
- background job, cron caller, scheduler tick or workflow;
- payment, credit, subscription or quota flow;
- cache, invalidation path, CDN header or in-memory store;
- external integration, upload, media path or archive;
- auth, role, session or data-exposure rule.

The target production profile is 1,000 or more active users, with tens to low hundreds of concurrent
requests at peak, running on Fly.io with Neon PostgreSQL, remote AI providers, maps, storage and
payment gateways. Treat multiple container instances as normal in request code. The current Fly deployment keeps one
Machine because the in-process scheduler runs there; keep that single-instance limit explicit and
revisit it before adding a second Machine.

Depth follows risk. Small low-risk changes stay light. Any change touching exposure, money, quota,
concurrency, background work, paid APIs, storage or hot paths applies the full review gate.

## Principles

### 1. Least exposure by default

Public and authenticated endpoints enforce caller visibility inside the data query. Never accept a
visibility or moderation status override from an untrusted parameter. Never return raw ORM rows from a
public route. Select explicit public fields and exclude moderation notes, internal source fields,
internal identifiers that callers do not need, and all secrets.

Every public slug or identifier resolves only records visible to that caller. Admin and preview access
uses verified authentication. Every endpoint that returns agent or member contact data justifies the
field against `SECURITY.md` and PDPA rules.

Required evidence: a test with an unpublished or pending record, unauthenticated request, wrong role,
and a field assertion on the public response.

### 2. Concurrency and multi-instance correctness

Assume more than one container instance exists. Correctness never depends on process memory for rate
limits, locks, cancellation, job ownership or recovery. If a flow is safe on one instance only, record
the assumption and keep it safe when a second instance starts.

State transitions are atomic. Claim work with a conditional database update on the current state. Make
handlers idempotent. Scheduled ticks use atomic claims so duplicate instances execute one occurrence
once. Recovery closes only stale work with an explicit lease or age threshold; it never closes another
live instance's work.

Required evidence: duplicate-call, concurrent-request or second-instance reasoning, and the database
guard that enforces it.

### 3. Money and quota integrity

Balance and quota updates use atomic increments or decrements inside a database transaction. Never
read a balance, add a delta in application code, and write the absolute value back. Ledger rows are
written in the same transaction as the balance change.

Payment and webhook fulfilment is idempotent by provider event identifier. Fulfilment claims the order
with a conditional state transition. A duplicate delivery produces no second credit. Reservations for
AI turns, quotas or stock release on every early failure, validation error, cancellation and timeout
path. Quota counters match the work actually consumed.

Required evidence: concurrent deduction or top-up test, duplicate webhook test, and early-failure
reservation release test.

### 4. Database safety

Every database pool sets explicit limits: maximum connections, acquisition timeout, idle timeout,
statement timeout and application name. Pool size accounts for the database provider connection limit
across all replicas. Slow queries are logged.

Every list query is bounded. Pagination enforces a maximum page and page size. Request paths never run
unbounded `findMany` calls. Hot paths avoid N+1 loops and write-on-read patterns. Queries on large
tables carry query-plan evidence from `EXPLAIN (ANALYZE, BUFFERS)` on realistic data volume before an
index is added. Indexes justify their write and storage cost.

Required evidence: pool configuration, bounded query shape, and measured query plan or load evidence
when data volume justifies it.

### 5. Cost and abuse boundaries

Every paid or external dependency has authentication or a public quota, a rate limit, a timeout, a
retry cap, a response cache where reuse is safe, and per-user or global spend limits. Image and API
proxies allowlist hosts; wildcard hosts are forbidden. Keys stay server-side and never enter logs.

AI calls set an explicit output token cap. The cost guard fails closed or uses a conservative fallback
price when model pricing is unknown. Large system prompts and repeated context are reviewed for prompt
caching or trimming. Long-running AI calls obey per-user and global concurrency limits. Secret
derivation, hashing or encryption never blocks the event loop with synchronous expensive work on a hot
path.

Quadratic or fan-out work scales with watch count, session count or item count. Bound it, batch it or
move it to a background job.

Required evidence: timeout and limit values, rate-limit rule, cost-cap behavior for unknown pricing,
and an abuse-path test.

### 6. Background job reliability and workflows

Jobs claim work atomically, run idempotently, retry with bounded backoff, and dead-letter after a
fixed attempt count. Dead-lettered work is visible to operators. A stale `RUNNING` reaper recovers
jobs after a crash using an explicit age or heartbeat threshold.

Handlers process a bounded number of items per tick. New cron work requires owner approval and follows
`docs/CRON-JOB-DECISIONS.md`. Fly production currently runs one always-on Machine with the in-process 60-second scheduler; the Cloudflare Worker minute trigger stays disabled to avoid duplicate ticks. Guard timers away from local dev and Vercel deployments, and keep database claims idempotent if a second Machine is added.

Required evidence: claim guard, retry and dead-letter behavior, stale recovery behavior, and the
restart or duplicate-instance scenario.

### 7. Resource lifecycle and retention

Every append-only table has a retention or cleanup owner. This includes logs, usage rows, request
logs, observations, snapshots, notifications, sessions and archives. Uploaded media, archives and
orphan files have cleanup paths, including account deletion.

In-memory caches are bounded with an explicit maximum and eviction. Cache keys derived from client
input have bounded cardinality. No table, bucket or map grows forever.

Required evidence: retention job or policy, cleanup path, and cache bound.

### 8. Observability and operability

Logs are structured and carry request or correlation identifiers. Logs never contain secrets or
unreviewed personal data. The system exposes error rate, latency percentiles, database pool
saturation, job queue depth, AI usage and cost, and external dependency failures.

Independent UI sections have error boundaries. The health endpoint separates process liveness from
dependency readiness and does not hang when the database pool is exhausted. Failure alerts cover
payment, job, AI provider and release failures.

Required evidence: metric or log emitted, health behavior, and alert or operator visibility for the
new failure mode.

### 9. Evidence-based performance

Do not optimize speculation. Measure first at representative data volume and concurrency. Record the
baseline and the result. Load-test hot paths — public pages, public APIs, polling, map tiles and AI
queues — at expected concurrency before claiming production readiness.

Prefer existing patterns: cached public read models with tagged invalidation, request dedupe, loading
and streaming boundaries, and lazy client bundles. Do not add another cache layer or duplicate an
existing one.

Large indexes, full-text search engines, APM suites and broad refactors require a measured bottleneck.
Overengineering is a defect when it adds cost, failure modes or maintenance load without evidence.

Required evidence: measurement or load test, or a clear statement that the risk does not justify one.

### 10. Input validation, fail-safe defaults and documentation

Validate public input at the boundary. Cap body size, string length, array length, page number and
file size. Reject invalid input with a stable error shape. Every network call has a timeout and abort
signal. External failures return a bounded fallback and never hang a request.

Use existing maintenance switches for costly or high-blast-radius features when the pattern fits.
When a design changes a rule, module, route, schema or auth behavior, update the L3 header, the L2
module map, the router row and the linked source-of-truth document in the same change. Record
assumptions, limits and unverified risks in the change description.

Required evidence: boundary validation, timeout wiring and a failure-path test.

## Feature review gate

Answer these questions before implementation and again before marking work done. Record the answers
in the plan or change description when the feature touches any principle. Skip a question only when
it is not applicable, and state why. Keep the depth proportional to risk.

| Area | Required question |
| --- | --- |
| Exposure | What public input, record status and response fields exist? Is visibility forced in the query? Is the response an explicit public DTO? |
| Concurrency | Can two requests or two container instances overlap? Is every state change atomic? Is any correctness held in process memory? |
| Money and quota | Is every balance or quota change atomic and transactionally ledgered? Is fulfilment idempotent? Does every failure path release the reservation? |
| Database | Are pool limits and timeouts set? Is the query bounded? Is there an N+1 or write-on-read loop? Is index evidence based on measured plans? |
| Cost and abuse | Is every external or paid call authenticated, rate-limited, timed out, cached and capped? Does AI cap output tokens and cost for unknown pricing? Does any sync crypto run on a hot path? |
| Background work | Is the claim atomic? Is the handler idempotent? Are retries bounded and dead-lettered? Is stale work recovered safely across instances? |
| Lifecycle | Does every new table, file or in-memory cache have retention, cleanup and a bound? |
| Observability | What log, metric, health signal or alert exposes failure? Does one slow dependency stay isolated from the rest of the site? |
| Evidence | What test, load result or query plan proves the claim? Report Verified, Partially verified or Not verified per `TESTING.md`. |
| Overengineering | Is the proposed control justified by measured risk or real traffic? Is a smaller existing pattern enough? |

## Relationship to other documents

- `.claude/CLAUDE.md` — entry point, core principles, routing and precedence.
- `TESTING.md` — verification layers, commands, evidence rules and reporting.
- `SECURITY.md` — auth, RBAC, PDPA and data-handling rules.
- `DEPLOYMENT.md` — infrastructure, environment, release pipeline, migrations and secrets.
- `docs/PERFORMANCE.md` — public caching, cache tags, loading boundaries and lazy bundles.
- `ARCHITECTURE.md` — system map, modules, AI architecture and data flow.
