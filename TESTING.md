# Testing & Verification

## Current verification policy

- **Local verification** runs real integration and E2E-like user workflows against actual flows: database, storage, authentication, UI interactions, success results, and error handling.
- **GitHub CI** runs lightweight checks only: frozen Bun install, lint, typecheck, build-only standalone validation, dependency security audit gate, and deployment compatibility validation. CI does not run heavy workflow tests already passed locally.
- **CI credentials:** CI uses no production database, R2, or authentication credentials. `next build` must pass without `DATABASE_URL`/`DIRECT_URL`; `scripts/build-production.ts` removes database credentials from the build environment.
- **Required tests:** every new endpoint, admin page, workflow, migration behavior, or auth change must include a real integration or user-flow test before it is marked done.
- **Local gate:** run the targeted local test suite before pushing; fix failures before pushing.
- **No fake coverage:** do not write meaningless unit-only tests or isolated function tests when a real user workflow test is possible. Do not treat isolated backend tests as E2E coverage.
- **Tracker rule:** do not mark a tracker task done until its test exists and passes.
- **Test lifecycle:** temporary tests must be removed after the task; long-term tests stay only when they provide ongoing value.
- **Post-push:** do not verify tracked files after changes. Do not check push results, CI runs, or deployment status after pushing unless the owner explicitly asks for final verification. A human handles post-deploy verification and reports issues back to the AI.
- **Test types:** integration tests verify connected components, APIs, services, and database operations. E2E tests are the primary pass gate: start with actual UI interactions such as button clicks and form submissions, then follow the complete execution pipeline to the final UI result. No browser automation, Playwright, or screenshots.

Run through `bun run test:flow` (one local Next server + fixture, then each flow file in its own process). Test structure and ownership: `tests/CLAUDE.md`.

The sections below record historical manual/browser checks from before the current flow-test policy.

## Automated static checks

```bash
bun run lint          # eslint — 0 problems
bunx tsc --noEmit     # TypeScript — 0 errors
```

## Database checks

```bash
bun run db:push                     # schema in sync
bun prisma/seed.ts --yes                  # reseeds; prints per-table counts
```

Expected seed: 5 users · 16 areas · 20 projects · 54 properties · 176 transactions ·
324 market stats · 12 blog posts · 13 news · 10 banks · 13 products · 11 agents ·
12 sources · 8 workflows · approvals ≥ 10 · 28+ logs.

## Route smoke test (all must return 200)

```
/  /properties  /areas  /projects  /market-intelligence  /home-loan  /banking
/investment  /news  /blog  /about-us  /contact-us  /compare  /login  /register
/sitemap.xml  /robots.txt
/areas/klcc  /areas/mont-kiara  /projects/setia-sky-residences  /blog/subsale-vs-new-launch-2025
/news/bnm-holds-opr-2-75-nov-2025  /property/<slug>
/account /admin → 307 when unauthenticated (guard check)
```

## Golden paths verified in a real browser (agent-browser E2E)

1. **Homepage** — hero renders with real photography; search bar routes to `/properties?…`.
2. **Discovery** — filters update the URL and results (e.g. `area=mont-kiara&type=CONDOMINIUM`
   → 5 results + removable chips); grid/list toggle; sort; pagination.
3. **Property detail** — gallery + lightbox, agent card (call/WhatsApp/viewing dialog →
   `/api/inquiries`), 3D building viewer (floor select, rotate), grey-and-white vector map
   with amenity markers + legend, price intelligence (history + psf vs area median + area
   transactions), mortgage estimate recalculates.
4. **Compare** — `?ids=` boots 3-way comparison with BEST-value highlighting; picker search
   works; "3 max" enforced.
5. **Areas/Projects** — vector map renders tiles + markers; amenities accordion; trend
   charts; 3D visualiser on project pages.
6. **Market intelligence** — KPIs, national/state/area/type analytics, transaction table,
   **CSV download** produces a real file.
7. **Home loan** — BNM OPR/SBR card from `RateRecord`; amortisation math checked numerically
   (RM850k @10% dp, 4%, 35y → RM3,387/mo, RM657,635 interest); DSR/stamp-duty calculators.
8. **Banking** — filter chips, sort, compare checkboxes → sticky compare panel; "Official
   bank page" external links.
9. **Investment** — all four calculators compute (gross/net yield, cash flow, appreciation,
   buy-vs-rent crossover).
10. **Auth** — register → auto sign-in → `/account`; login as each role; admin lands on
    `/admin`; wrong password shows inline error.
11. **Account** — saved properties (with seeded items), saved searches (run → prefilled
    /properties URL), alerts (toggle/delete/create with target validation).
12. **Admin CRUD** — properties/projects/areas/transactions/market-data create/edit/delete
    with validation + 409-on-protected-delete.
13. **AI pipeline (real execution)** — admin clicks "Run" on *Malaysian Property News
    Research* → web search + LLM draft + fact-check → run marked SUCCESS with items; approval
    center shows the new entries; approving a NEWS approval publishes it; the article
    immediately appears on the public `/news` page. Scheduler independently executed
    scheduled workflows (Blog Research & Draft) without manual triggers.
14. **RBAC** — USER session blocked from `/admin/*` (redirect), admin-only APIs return 403.
15. **Mobile** — 390px viewport: hamburger drawer, stacked hero/search, single-column cards,
    Filters sheet.
16. **Console** — zero page errors / console errors on every route after fixes (verified via
    `agent-browser errors` + `console`).

## Financial formula spot checks

- Instalment `M = P·i/(1−(1+i)^−n)` — verified against reference values.
- MOT stamp duty tiers (1/2/3/4%) — RM650k → RM13,500; RM1.5m → RM44,000.
- DSR — (commitments + instalment) / gross income with 70% cap messaging.
- Gross/net yield with vacancy weeks; FV = P(1+g)^n.

## Follow-up build (security, RBAC viewer, leads, notification prefs)

Verified 30 Nov (dev runtime + production build):

- **Account-block auditing** — Better Auth `session.create.before` writes `signin.blocked` WARN entries
  for suspended accounts; confirmed via real failed Better Auth attempts.
- **Admin → Logs → Security view** — stat cards (failed 24h, blocked 24h, non-active accounts, last
  auth event) + filtered event table (`source=auth`, `action=signin.*` prefix filter added to the API).
- **Admin → Permissions** — read-only matrix page renders all 37 permissions × 3 roles from
  `ROLE_PERMISSION_MATRIX`; nav entry under System.
- **Agent leads pipeline** — `/agent/leads` CRUD verified in browser (create dialog, quick status
  change, tab counts, 5 seeded leads). API ownership: cross-agent GET/PATCH → 403, anon → 401;
  `lead.create` / `lead.status` / `lead.delete` audit-logged.
- **Granular notification preferences** — 4 category toggles in ProfileForm, persisted via
  `PATCH /api/account`; enforced centrally in `notify.ts` (SYSTEM always delivered).
- **Sitemap/robots origin** — request-origin fallback when `NEXT_PUBLIC_APP_URL` is unset
  (verified `/sitemap.xml` renders with request host; production domain picked up automatically).
- **Seed hardening** — wipe order now includes `notification`, `appointment`, `inquiryMessage`,
  `lead` (fixed latent FK failures once those tables have rows); 5 demo leads seeded for the demo agent.
- `bun run lint`, `tsc --noEmit` and `bun run build` (standalone) all pass.
