# Seeded content reference (after `bun prisma/seed.ts --yes`)

Counts: 5 users, 16 areas, 20 projects, 54 properties, 176 transactions, 324 market stats,
12 blog posts, 13 news articles, 10 banks / 13 products, 11 AI agents, 12 sources, 8 workflows,
12 approvals, 28 system logs, 13 rate records, 14 settings.

## Areas (slug — name — median psf — state)
klcc — KLCC — 1120 — KL · mont-kiara — Mont Kiara — 780 — KL · bangsar — Bangsar — 905 — KL ·
damansara-heights — Damansara Heights — 1050 — KL · petaling-jaya — Petaling Jaya — 625 — Selangor ·
damansara-utama — Damansara Utama — 645 — Selangor · subang-jaya — Subang Jaya — 480 — Selangor ·
shah-alam — Shah Alam — 335 — Selangor · cheras — Cheras — 435 — KL · ampang — Ampang — 455 — KL ·
puchong — Puchong — 425 — Selangor · cyberjaya — Cyberjaya — 380 — Selangor · kajang — Kajang — 355 — Selangor ·
seri-kembangan — Seri Kembangan — 430 — Selangor · setapak — Setapak — 400 — KL · old-klang-road — Old Klang Road — 520 — KL

All areas have lat/lng, description, transit/education/shopping/healthcare/groceries/parks (JSON), medianPrice, medianPsf, avgRentPsf, rentalYield, yoyGrowth, volume12m, image.

## Projects (slug — name — type — area)
setia-sky-residences (CONDOMINIUM, klcc, floors 42) · the-troika (CONDOMINIUM, klcc, 38) · binjai-8 (klcc, 35) ·
vortex-klcc (SERVICED_RESIDENCE, klcc, 43) · 10-mont-kiara (mont-kiara, 35) · solaris-mont-kiara (mont-kiara, 26) ·
kiaraville (mont-kiara, 31) · the-horizon-bangsar-south (bangsar, 39) · nexis-bangsar-south (bangsar, 32) ·
damansara-city-residences (damansara-heights, 33) · the-waverly-tropicana (petaling-jaya, 29) · casa-tropicana (petaling-jaya, 28) ·
kwasa-damansara-residences (damansara-utama, 31) · the-w-subang (subang-jaya, 33) · sunway-velocity-two (cheras, 42) ·
skyvillage-cheras (cheras, 30) · m-suites-ampang (ampang, 28) · shaftsbury-residences (cyberjaya, 34) ·
kinrara-residence (TOWNHOUSE, puchong, 4) · metro-emerald-kajang (APARTMENT, kajang, 26)

All projects have developer, tenure, completionYear, totalUnits, maintenanceFee (RM psf/month), facilities JSON, images JSON, medianPsf, priceFrom, verified flag.

## Properties
54 listings: ~30 SALE ACTIVE (incl. 10 featured, 8 with originalPrice = price reductions), 6 SALE PENDING (Approval Center queue),
3 SOLD, 10+ RENT. Spread across all 16 areas; condo/terrace/semi-D/bungalow/townhouse/apartment mix.
All have: slug, title, description, price, bedrooms/bathrooms/carParks/builtUp, tenure, furnish, condition, occupancy,
maintenanceFee (condos), facilities JSON, images JSON (3-5 urls), agent (from 3 agent users incl. phone/whatsapp/agency),
postedAt within last ~40 days, viewCount, expiresAt.

## Blog slugs
subsale-vs-new-launch-2025 · how-to-read-napic-transaction-data · first-time-homebuyer-roadmap-malaysia ·
stamp-duty-legal-fees-malaysia-2025 · fixed-vs-floating-sbr-opr-explained · rental-yield-klang-valley-condos ·
mont-kiara-area-guide · selling-subsale-pricing-strategy · renovation-budget-resale-condos ·
condo-maintenance-fees-what-they-cover (all PUBLISHED) · klcc-subsale-market-watch-q4-2025 (IN_REVIEW) ·
johor-corridor-2026-outlook (DRAFT)
Categories: Malaysia Property Market, Subsale Buying Guides, Selling Property Guides, Home Loan & Banking,
Property Investment, Legal & Property Ownership, Condominium Reviews, Area & Location Guides, Home Renovation,
Property Management, First-Time Homebuyers.

## News slugs (publisher + category)
bnm-holds-opr-2-75-nov-2025 (FINANCING) · napic-h1-2025-residential-review (MARKET) ·
stamp-duty-exemption-extension-buyers (POLICY) · opr-cut-april-2025-2-75 (FINANCING) ·
mrt3-circle-line-progress (INFRASTRUCTURE) · kl-affordable-housing-guidelines-update (POLICY) ·
rental-market-klang-valley-2025 (MARKET) · strata-management-arrears-focus (LEGAL) ·
cyberjaya-tech-tenant-demand (INDUSTRY) · mortgage-competition-2025-rates-tighten (FINANCING) ·
new-transit-oriented-housing-klang-valley (POLICY) · aged-condo-refurbishment-grants-review (INDUSTRY, PENDING) ·
selangor-home-ownership-campaign-2026 (POLICY, PENDING)

## AI agent keys
orchestrator · property_data · news_research · market_research · blog_writer · seo_optimizer ·
geo_aeo · fact_checker · content_editor · publisher · monitoring

## Workflow names (seeded, trigger + interval)
Malaysian Property News Research (SCHEDULE 120) · Banking Rate Monitoring (SCHEDULE 1440) ·
Property Portal Listing Monitoring (SCHEDULE 360) · NAPIC Market Data Update (SCHEDULE 10080) ·
Property Market Research Weekly (SCHEDULE 10080) · Blog Research & Draft (SCHEDULE 1440) ·
Blog Article Review & Publish (MANUAL) · SEO & Source Health Check (SCHEDULE 10080)

## Sources
NAPIC / JPPH · DOSM · BNM · KPKT (GOVERNMENT, PUBLIC) · iProperty · PropertyGuru (PORTAL, RESTRICTED) ·
The Edge Malaysia Property · Bernama Economy · NST Business · The Star Property · Malay Mail (NEWS, RSS) ·
BRICKZ.my (PORTAL, LICENSED)

## Banks
Maybank · CIMB · Public Bank · RHB · Hong Leong · AmBank · Alliance · Bank Islam · HSBC · Standard Chartered
(products: CONVENTIONAL and/or ISLAMIC, rateFrom/rateTo, margin, maxTenure, lockInYears, fees/eligibility/features JSON, sourceUrl, lastVerified)

## Settings keys
siteName, tagline, contactEmail, contactPhone, officeAddress, currency, heroImage, heroImageAlt,
aiAutoPublish ("false"), approvalPolicy ("ALL_AI_CONTENT"), listingExpiryDays ("90"), featuredSlots ("8"),
dataDisclaimer, mapProvider ("tomtom-street-light"), mapProviderApiKey (""), footerNote

## Image pools (docs/images/image-assets.json)
hero(4) condo_ext(6) condo_int(6) terrace(6) semid(4) bungalow(4) bedroom(4) facilities(4)
klcc(2) montkiara(2) bangsar(2) pj(2) subang(2) shahalam(2) cheras(2) cyberjaya(2) puchong(2) ampang(2) kajang(2)
setia(2) troika(2) market(2) keys(2) team(2) reno(2)
All images are local files in `public/uploads/seed/` (served as `/uploads/seed/...`).
Images that were no longer available point to `/uploads/seed/placeholder.webp` until replaced.
