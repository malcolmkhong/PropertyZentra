# Agent AI Limits — Implementation Design

Status: design only. No runtime code or schema changed in this slice.

## Source of truth

Use `A:\rq-work\plans\BUSINESS-PLAN.md §4.2` for user-facing limits.

Conflict found:

| Limit | Business plan §4.2 | Implementation plan §4.2.2 | Decision |
|---|---|---|---|
| Daily messages | 20 / 100 / 300 | 20 / 100 / 300 | Same |
| Tool steps | 6 / 10 / 12 | 4 / 8 / 12 | Use business plan |
| Context tokens | not stated | 8k / 16k / 32k | Use implementation plan |
| Memory facts | 20 / 50 / 100 | 30 / 80 / 150 | Use business plan |

All daily counters reset at **00:00 Malaysia time**. No carry-over.

## Current code

- Assistant tool loop: `src/lib/ai/chat-engine.ts:74` sets `MAX_TOOL_ITERATIONS = 16`.
- Assistant defaults: `src/lib/ai/assistants/defaults.ts:46-49`
  - ADMIN: 12 steps
  - AGENT: 8 steps
  - MEMBER: 6 steps
- Credits: `src/lib/payments/credits.ts:165-239`
  - ADMIN and AGENT exempt by default.
  - paying users get 10 free messages/day.
  - usage counted from `ChatMessage.meta` containing `"free":true`.
- Tier system: `src/features/member-tier-management/server/resolve.ts`
  - read-only badge resolver.
  - tier assignments and catalog live in `Setting` rows.
- Usage ledger: `prisma/schema.prisma:691` `AiUsageLog`
  - stores provider cost, tokens, assistant, session, user, status.

Conclusion: limits exist, but they are settings/profile defaults. No atomic DB quota ledger enforces tier caps.

## Target model

### 1. `AiQuotaUsage` table

Add one row per user, assistant, Malaysia day.

```prisma
model AiQuotaUsage {
  id             String   @id @default(cuid())
  userId         String
  assistant      String   // MEMBER | AGENT | ADMIN
  dayKey         String   // YYYY-MM-DD in Asia/Kuala_Lumpur
  tier           String
  messages       Int      @default(0)
  toolSteps      Int      @default(0)
  promptTokens   Int      @default(0)
  completionTokens Int    @default(0)
  costUsd        Float    @default(0)
  windowCounts   String?  // JSON: minute → count
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  @@unique([userId, assistant, dayKey])
  @@index([dayKey, assistant])
}
```

Why: `AiUsageLog` is an event ledger and not safe as a hot counter. `AiQuotaUsage` gives one atomic row per day.

### 2. `AiQuotaPolicy` settings

Use `Setting` rows. Do not hardcode tier numbers in UI.

```text
agentAiDailyMessages = {"Basic":20,"Pro":100,"Premium":300}
agentAiToolSteps      = {"Basic":6,"Pro":10,"Premium":12}
agentAiContextTokens  = {"Basic":8000,"Pro":16000,"Premium":32000}
agentAiRatePerMinute  = {"Basic":5,"Pro":15,"Premium":30}
agentAiConcurrent     = {"Basic":1,"Pro":3,"Premium":5}
agentAiMemoryFacts    = {"Basic":20,"Pro":50,"Premium":100}
agentAiDailyCostUsd   = {"Basic":0.08,"Pro":0.40,"Premium":1.50}
```

Cost values are initial estimates and must be reviewed against real `AiUsageLog` cost.

### 3. Server-only quota service

New module:

```text
src/features/ai-limits/
  index.ts
  types.ts
  policy.ts        // reads Setting rows; validates JSON; defaults fail closed
  day-key.ts       // Malaysia day key + minute key
  reserve.ts       // atomic reservation of one message
  record.ts        // records tool steps, tokens, cost after the turn
  guard.ts         // checks cap, rate, concurrency, cost guard
```

Public API:

```ts
reserveTurn({ userId, role, assistant, tier, now }): Promise<ReserveResult>
recordTurn({ reservationId, toolSteps, tokens, costUsd }): Promise<void>
releaseTurn(reservationId): Promise<void>
resolveLimits({ role, tier }): Promise<AiLimits>
```

`ReserveResult`:

```ts
| { ok: true; reservationId: string; limits: AiLimits }
| { ok: false; code: "DAILY_CAP" | "RATE_LIMIT" | "COST_GUARD" | "CONCURRENT_LIMIT"; retryAt?: string }
```

### 4. Atomic reservation

Use one Prisma transaction:

1. Compute Malaysia `dayKey` and minute key.
2. Upsert `AiQuotaUsage`.
3. Recompute policy from `Setting`.
4. Reject when:
   - `messages >= dailyMessages`
   - minute count >= rate limit
   - `costUsd >= dailyCostUsd`
   - active reservations >= concurrent streams
5. Increment `messages` and minute count.
6. Create an `AiQuotaReservation` row with status `ACTIVE`.

Add:

```prisma
model AiQuotaReservation {
  id         String    @id @default(cuid())
  usageId    String
  sessionId  String?
  status     String    @default("ACTIVE") // ACTIVE | COMPLETED | RELEASED
  createdAt  DateTime  @default(now())
  endedAt    DateTime?
  @@index([usageId, status])
}
```

On completion: mark reservation `COMPLETED`, add actual tool steps/tokens/cost.
On failure/cancel: mark `RELEASED`; keep the message counted because the user attempted a turn.

### 5. Tool-step limit

Do not rely only on `profile.maxSteps`.

At `src/lib/ai/chat-engine.ts`:

```ts
const effectiveMaxSteps = Math.min(profile.maxSteps, limits.toolSteps, MAX_TOOL_ITERATIONS);
```

Enforce again inside the loop before each tool call. Hard ceiling stays 16.

### 6. Context token cap

Before provider call:

1. Estimate tokens from history + prompt + memory lines + tool results.
2. If over `limits.contextTokens`, trim oldest history first.
3. Then trim older tool results.
4. Then reduce memory lines.
5. Never trim the stable system prefix or current user message.

Existing constants in `chat-engine.ts:77-81` already cover tool-result trimming. Extend them to use tier cap.

### 7. Memory fact cap

Before inserting a new active fact:

- count active facts in scope;
- if count >= `agentAiMemoryFacts[tier]`, reject proposal with a friendly message: “Your agent memory is full. Remove old facts first.”
- drafts do not count toward active cap.

This belongs with the memory session work after it lands.

### 8. KB scope

Agent KB scope follows role and tier:

- Basic: public + member + basic-agent docs.
- Pro: full agent KB + market reports.
- Premium: agency private KB + runbooks + templates.

No client-supplied org ID. Resolve from server account data. Deny wins.

### 9. Cost guard

Use `AiUsageLog.costUsd` after each turn.

Two-stage guard:

1. At 100% expected daily cost: switch to the cheap model.
2. At 200% expected daily cost: stop with friendly message.

Use `AiQuotaUsage.costUsd` for fast checks. Reconcile nightly from `AiUsageLog`.

### 10. Admin

Admin remains uncapped for messages. Keep:

- tool-step hard cap 15;
- cost alert from `AiUsageLog`;
- no daily hard stop.

## Integration points

| File | Change |
|---|---|
| `prisma/schema.prisma` | add `AiQuotaUsage`, `AiQuotaReservation` |
| `src/features/ai-limits/*` | new service |
| `src/lib/ai/chat-turn.ts` | call `reserveTurn` after account/session resolved, before provider call |
| `src/lib/ai/chat-engine.ts` | apply `limits.toolSteps` and `limits.contextTokens` |
| `src/lib/ai/chat-billing.ts` | keep credits; agent exemption stays owner decision |
| `src/lib/settings/default-settings.ts` | add limit settings rows |
| `src/lib/settings/settings-validation.ts` | validate JSON shape and numeric ranges |
| `/api/ai/chat/capabilities` | expose only user-facing daily messages left |
| `/admin/ai/limits` | future admin controls |

## Rollout

1. Add schema + settings + service. No UI.
2. Add reservation only; log decisions but do not block.
3. Enable tool-step and context caps.
4. Enable daily message hard stop.
5. Enable rate/concurrency guards.
6. Add admin controls and dashboard.

## Verification

- Unit tests:
  - Malaysia midnight rollover.
  - missing settings fail closed.
  - daily cap rejects exact next message.
  - rate limit resets after minute boundary.
  - concurrent reservations reject over cap.
  - tool cap clamps `profile.maxSteps`.
  - context trim never removes current user message.
- Typecheck: `bunx tsc --noEmit`.
- Live test after deploy:
  - agent Basic sends 20 messages; 21st blocked.
  - next Malaysia day resets.
  - Pro and Premium caps differ.
  - admin still works with cost alert.

## Owner corrections — 2026-12-13

Do not use the earlier “no guest AI” suggestion. Owner decision:

- Guest AI stays at **5 messages/day**, read-only tools, `VISITOR_CHAT` only.
- Guest assistant must use **historical/cached data only**. It must not trigger live map API calls.
- If the map cannot load, **hide the map**.
- Basic member referral stays **off**. Advanced is earned by invite 3 active friends, but no referral system is in scope until separately approved.
- Many plan/code mismatches remain. Resolve them tier by tier before implementation.

## Mismatch register to resolve before implementation

| Area | Mismatch | Current decision |
|---|---|---|
| Guest AI | Earlier recommendation said no guest AI. Business plan says 5/day. | Use business plan: 5/day, read-only, cached/history only. |
| Guest map | Guest AI must not trigger live map API calls. Map must hide when it cannot load. | Implement before exposing guest AI. Current UI shows an error state; change to hide-on-failure. |
| Basic referral | Business-plan table implies invite path for Advanced; Basic has no referral. | Basic referral stays off. Advanced earned by invite 3 active friends only after separate system approval. |
| Tool steps | Business 6/10/12 vs implementation 4/8/12. | Use business plan. |
| Memory facts | Business 20/50/100 vs implementation 30/80/150. | Use business plan. |
| Member credits | Business plan retires pay-per-token credits. Code still charges. | Keep internal ledger, but do not enforce member charging until owner approves commercial cutover. |
| Consent | Docs say fail closed. AI runtime did not check consent. | Gate after memory session diff is reviewed. |
| KB search | Role-filtered substring search exists. FTS not implemented. | Treat current search as scaffold. |
| Model dashboard | UI switches disabled. Discovery/pricing partial. | Controls need implementation. |
| R2 | Contracts exist. Upload/restore/cron missing. | Not live. |
| Legal | No BM/EN legal drafts. | Required before launch. |
| Export/delete | No member self-service workflows. | Required before launch. |

## Deliberately out of scope

- Do not remove existing credits yet. Business plan says member credits are retired, but payment code still exists. That needs a separate commercial decision.
- Do not implement agency sub-accounts here.
