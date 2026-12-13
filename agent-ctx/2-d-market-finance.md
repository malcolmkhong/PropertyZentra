# Task 2-d — Market Intelligence + Home Loan + Banking + Investment (work record)

Agent: market-finance agent (task id 2-d)
Status: COMPLETE
Scope respected: only files under src/app/(public)/{market-intelligence,home-loan,banking,investment} and src/app/api/market-data. No shared files touched.

## Files created

### API
- src/app/api/market-data/route.ts — GET only, no auth guard
  - params: scope (NATIONAL|STATE|AREA|TYPE, default NATIONAL; invalid -> 400), area (required for scope=AREA, 404 if unknown slug), value (optional scopeValue filter for STATE/TYPE/NATIONAL), period_from / period_to (inclusive, string >=/<= on period)
  - returns 200 -> { items, total, scope, scopeValue? } with items sorted by period asc; 400/404/500 -> { error }

### /market-intelligence (server page + Suspense streaming sections)
- src/app/(public)/market-intelligence/page.tsx — metadata export; PageHeader + 7 sections:
  (a) KPI row: latest NATIONAL stat -> median price, median psf, transaction volume (sum of latest 12 monthly periods, note says so), YoY change (StatCard trend prop; value = RM delta vs year-ago period)
  (b) national trend: 24 periods -> LineChart median price + BarChart volume
  (c) state comparison table + horizontal bar chart island (psf by state, latest period per STATE scopeValue)
  (d) area analytics: sortable client table (psf/price/volume/yoy) + Top-10-areas-by-psf bar island (latest period per AREA scopeValue, joined with db.area names)
  (e) property type cards (TYPE scope, latest period each)
  (f) recent transactions table (latest 15, isSample badge) + real CSV download island (Blob + a.download="propertyzentra-market-report.csv", BOM + CRLF, quoted escaping)
  (g) methodology card: source labels (NAPIC sample), reporting period, updatedAt timestamps, honest disclaimers
  - YoY for STATE/AREA/TYPE rows is derived as latest-vs-earliest month of the available 12-month sample series (seed only stores yoyChange for NATIONAL); stated honestly in section descriptions + methodology
  - all data-driven sections stream via shared data promise + <Suspense> skeletons; EmptyState when empty
- _components/charts.tsx — client dynamic ssr:false wrappers (skeleton loaders)
- _components/national-trend-chart.tsx — Line + Bar (bronze #A88B63, bronze-light #C9B394, grid #E2E4E5, axes #5D666D)
- _components/state-psf-chart.tsx — horizontal bars (layout="vertical", LabelList values)
- _components/top-areas-chart.tsx — angled-tick bar chart
- _components/area-table.tsx — client sortable table (click headers, sticky header, max-h-96 scroll)
- _components/csv-download.tsx — client CSV export + sonner toast

### /home-loan
- src/app/(public)/home-loan/page.tsx — metadata; quick rate context card (latest RateRecord: OPR/SBR/note/date/source BNM); sections b-g; CTA band to /banking
- _components/loan-math.ts — shared pure formulas (see formulas section)
- _components/loan-calculator.tsx — price input (650000), down payment % slider 0-50 (10), rate slider 2.5-6.0 step 0.05 (4.0), tenure 5-35 (35) -> loan amount, monthly instalment, total repayment, total interest, interest share; donut chart island (principal vs interest); yearly amortisation Collapsible (first 5 years + show all), max-h-96 scroll
- _components/amort-donut.tsx — default-export donut (dynamic ssr:false from loan-calculator)
- _components/dsr-eligibility.tsx — gross/net income, commitments, price, dp%/rate/tenure -> new instalment, DSR% on gross (progress bar, 60/70 thresholds), net-basis DSR for reference, max instalment at 70% DSR, indicative borrowing capacity (annuity-backed, 90% margin note), headroom, verdict text; exact required disclaimer included
- _components/stamp-legal.tsx — price + margin slider (90%) -> itemised MOT stamp duty / 0.5% loan duty / SPA legal fees / 2% agency fee + total acquisition cost
- _components/scenario-comparison.tsx — 3 columns (price input + rate/tenure/dp sliders), monthly + total interest, bronze ring + "Lowest monthly" badge on cheapest
- _components/financing-guides.tsx — client Accordion
- _components/guides-data.ts — builds 9 Malaysian-accurate guides (how loans work; fixed vs floating; SBR/OPR with live RateRecord numbers + computed SBR spread; conventional vs Islamic; MRTA vs MLTA; refinancing; first-time buyer incl. Budget 2021 MOT <=RM500k exemption + RM300k loan duty exemption with "verify current validity" caveat; rejection reasons; application process step-by-step). Note: task said "8 guides" but listed 9 titles — all 9 implemented.
- _components/slider-field.tsx — shared labelled slider row

### /banking
- src/app/(public)/banking/page.tsx — metadata; server fetch db.bank include active products; parseList fees/features; disclaimer card; link to /home-loan; EmptyState fallback
- _components/bank-comparison.tsx — single client island:
  (a) filter row: All/Conventional/Islamic chips (charcoal active), max rate slider 3.00-5.00 step 0.05 (filters rateFrom <= max), min margin select (Any/60/70/80/90), max tenure select (Any/20/25/30/35)
  (b) sortable table (bank name w/ website link-out, product, type badge Islamic=bronze outline / Conventional=charcoal solid, rateFrom-rateTo %, margin, tenure, lock-in, eligibility truncated + Info Dialog with full text, last verified (server-formatted label to avoid hydration tz mismatch), expandable details row: fees {label,value}, features, "Official bank page" link target _blank rel noopener, "Indicative rates — verify with the bank" note)
  (c) compare checkboxes max 3 -> sticky bottom panel (fixed, backdrop blur, spacer div so it never covers content): side-by-side rate/margin/tenure/lock-in + monthly instalment example RM500k/35y at rateFrom + Clear
  (d) honest disclaimer in page (server)

### /investment
- src/app/(public)/investment/page.tsx — metadata; 4 calculator sections + "Risks to understand" card grid (vacancy, oversupply, interest rate, liquidity, maintenance & special levies — honest 2-3 line text each)
- _components/calc-card.tsx — shared CalcCard shell (white card, assumptions line, "For indication only" caption, Related -> /market-intelligence link), PriceInput (RM prefix), ResultRow
- _components/rental-yield.tsx — price/rent/annual costs(1200)/maintenance per month/vacancy weeks(2) -> gross yield, net yield, net annual income; formula caption
- _components/cash-flow.tsx + _components/cash-flow-chart.tsx — price/margin/rate/tenure/rent/opex -> instalment, year-1 monthly + annual cash flow, 5-year projection table (rent growth slider 3%/yr default) + annual/cumulative line chart island (dynamic ssr:false)
- _components/capital-appreciation.tsx + _components/appreciation-chart.tsx — price, growth slider (4), years slider (10) -> FV, total gain, avg per year, bronze line chart island
- _components/buy-vs-rent.tsx + _components/buy-rent-chart.tsx — buy path (price/dp%/rate/tenure) vs rent path (rent/rent growth) over years slider (5-30, default 10); cumulative cost table + two-line chart (bronze buy vs charcoal rent) + verdict incl. crossover year
- _components/slider-field.tsx — local copy (keeps route folders self-contained)

## Formulas used (verified numerically with bun scripts)

1. Amortised instalment: M = P*i / (1 - (1+i)^-n), i = rate/100/12, n = years*12
   - check: RM585,000 @ 4.0%/35y -> RM2,590.23/mo; total RM1,087,898; interest RM502,898
2. Yearly schedule: month loop interest = balance*i, principal = M - interest (clamped), grouped per year
3. Borrowing capacity: P = Mmax * (1 - (1+i)^-n) / i
   - check: RM3,000 instalment @ 4%/35y -> RM677,545
4. MOT stamp duty tiers: 1% first RM100k, 2% RM100k-500k, 3% RM500k-1m, 4% > RM1m
   - check: RM650k -> RM13,500; RM1.5m -> RM44,000; RM300k -> RM5,000
5. Loan agreement stamp duty: 0.5% of loan (margin slider default 90%)
6. SPA legal fees: 1% first RM500k, 0.8% RM500k-2m, 0.6% > RM2m (Bar Council-style scale; stated in assumptions)
   - check: RM650k -> RM6,200; RM2.5m -> RM20,000
7. Agency fee: 2% of price
8. DSR = (commitments + new instalment) / gross income; cap 70%
9. Gross yield = rent*12/price; vacancy loss = vacancyWeeks * rent*12/52; net = gross - annualCosts - maintenance*12 - vacancyLoss
10. Cash flow month = rent(year) - opex - instalment; rent(year) = rent*(1+g)^(year-1)
11. Appreciation: FV = P*(1+g)^n
12. Buy vs rent: buy cumulative = upfront (down payment + MOT + 0.5% loan duty + SPA legal) + instalments*12*y; rent cumulative = sum rent*12 with growth; crossover = first year buy <= rent

## Notes for other agents / coordinator

- Homepage "/" currently 500s due to OTHER files (not mine, reported per rules):
  - src/app/(public)/page.tsx imports `cn` from "@/lib/format" (cn lives in "@/lib/utils")
  - src/components/property/property-card.tsx imports `formatRM` from "@/lib/utils" (formatRM lives in "@/lib/format")
  Owner of task 2-a should fix these. My routes are unaffected (tsc clean for my paths).
- Cross-folder import: banking + investment calculators import the amortisation/stamp-duty helpers from ../../home-loan/_components/loan-math to keep ONE source of truth for the maths. Do not rename loan-math.ts without updating those.
- Seed only stores yoyChange for NATIONAL scope; STATE/AREA/TYPE YoY columns are derived (latest vs earliest of the 12-month series) and labelled as such.
- bank-comparison renders "Last verified" from a server-formatted string (lastVerifiedLabel) to avoid server/client timezone hydration mismatch; other date formatting in my pages happens in server components only.
- Dev server was down during final verification (000 responses on all ports; could not run dev per rules). Verification performed via `bunx tsc --noEmit` (my files: 0 errors) + numeric formula checks + DB data check (324 market stats, 176 transactions, 13 rate records, 10 banks, 13 active products, 16 areas).
- API example: /api/market-data?scope=AREA&area=klcc&period_from=2025-06
