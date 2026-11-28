# Testing & Verification

Manual-but-rigorous verification was performed (no automated test suites ship with this
repository per project policy). Repeat these checks after any change.

## Automated static checks

```bash
bun run lint          # eslint — 0 problems
bunx tsc --noEmit     # TypeScript — 0 errors
```

## Database checks

```bash
bun run db:push                     # schema in sync
bun prisma/seed.ts                  # reseeds; prints per-table counts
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
