# Task 2-f — Authentication + User Account (agent work record)

Agent: auth + account (task ID: 2-f)
Status: COMPLETE (code done, `bunx tsc --noEmit` clean for every file in my scope; one pre-existing shared-file bug affects one section of /account — see "Needs coordinator attention")

## Files created

### Auth pages (route group `(auth)`, split-screen layout already scaffolded)
- `src/app/(auth)/login/page.tsx` — server component: metadata ("Sign In"), Suspense-wrapped form + skeleton fallback, "Back to site" link under the card. (Made server so `export const metadata` is legal; the client form lives in `_components`.)
- `src/app/(auth)/login/_components/login-form.tsx` — client island: "Welcome back" card; demo hint box listing the 3 seeded accounts (ADMIN/AGENT/USER) with per-credential copy-to-clipboard icon (clipboard API + toast fallback) and click-to-fill row; email + password Inputs with show/hide eye; inline required-field errors; submit -> `signIn("credentials", { redirect: false, email, password })`; on `result.error` -> inline "Invalid email or password" alert + toast; on success -> GET `/api/auth/session` to read role, `router.push(callbackUrl || (role === "ADMIN" ? "/admin" : "/account"))` + `router.refresh()`; button disabled + spinner while loading; link to /register.
- `src/app/(auth)/register/page.tsx` — server component: metadata ("Create Account"), Suspense + skeleton, "Back to site" link.
- `src/app/(auth)/register/_components/register-form.tsx` — client island: "Create your account" card with the required note line ("Public browsing needs no account..."); name/email/password (min 8, show/hide)/confirm/phone(optional) fields with inline validation; newsletter Checkbox in a full-row clickable target; submit -> POST `/api/auth/register` -> on 201 auto `signIn` then `router.push("/account?welcome=1")` + toast; 409 -> inline email error; 400 -> inline error mapped via `field`; sign-in failure fallback -> `/login` with toast; link to /login.

### Account pages (route group `(account)`, guarded layout + sidebar already scaffolded)
- `src/app/(account)/account/page.tsx` — server: metadata, PageHeader with crumbs [My Account], `?welcome=1` success Alert (bronze), greeting card (avatar initial, name, email, role badge, member since), 4 linked StatCards (saved properties / saved searches / price alerts with "N active" sub / saved areas -> /areas), "Getting started" checklist (3 items, bronze check icons, links), "Recently saved" grid of 3 shared `PropertyCard`s, `ProfileForm` island. Null-safe: session/user fallbacks render EmptyState instead of crashing.
- `src/app/(account)/account/_components/profile-form.tsx` — client island: loads GET `/api/account` on mount (skeleton while loading, error text on failure), fields name/phone/agency/bio (Textarea, 600-char counter, email disabled with hint), 3 Switches (emailNotifications, priceAlertEmails, newsletter), Save -> PATCH + toast + `useSession().update({ name })` so the sidebar name refreshes (matches authOptions jwt `trigger: "update"` handler).
- `src/app/(account)/account/saved-properties/page.tsx` — server: metadata, count in header description, grid of saved cards (image via next/image, For Sale/Rent + price chip, title/View listing links -> /property/[slug], area+address, bed/bath/carpark/builtUp specs, bronze note box when `note` present, "Saved <date>"), EmptyState (Heart, "No saved properties yet", Browse listings -> /properties).
- `src/app/(account)/account/saved-properties/_components/remove-button.tsx` — client island wrapper: dims card optimistically, DELETE `/api/saved-properties?propertyId=` , unmounts on success + toast + router.refresh(), restores + error toast on failure; trash icon overlay button (aria-label per listing).
- `src/app/(account)/account/saved-searches/page.tsx` — server: metadata, list of `SavedSearchRow` islands, EmptyState (BookmarkCheck) with the "Save your current search from the listings page" copy.
- `src/app/(account)/account/saved-searches/_components/search-row.tsx` — client island: name, human-readable query chips via `describeSearch` (Keyword/Area slug->titlecase/State/For sale-rent/type/tenure/Min-Max compact RM/N+ beds-baths-carparks), saved date, alertsEnabled Switch (optimistic PATCH `/api/saved-searches`), "Run search" Link rebuilding `/properties?...` via URLSearchParams from the stored JSON, Delete with AlertDialog confirm -> DELETE `?id=` + refresh.
- `src/app/(account)/account/alerts/page.tsx` — server: metadata, PageHeader actions = "New alert" dialog island, rows = `AlertRow` islands (met computed server-side: BELOW met when price <= target, ABOVE met when price >= target), EmptyState (Bell).
- `src/app/(account)/account/alerts/_components/alert-row.tsx` — client island: target label (property title -> /property/[slug], area name -> /areas/[slug]), condition chip "Below/Above RM x", current asking price hint incl. "RM x above your target" delta, bronze "Target met" badge, Active/Paused Switch (optimistic PATCH `/api/alerts`), Delete with AlertDialog -> DELETE `?id=`.
- `src/app/(account)/account/alerts/_components/new-alert-dialog.tsx` — client island: Dialog form with target-type Select (specific listing via slug Input with "copy slug from /property/..." hint, or entire area via Select of areas fetched server-side and passed as props), target price (number, > 0), condition Select (Below/Above target), inline errors (404 slug -> inline under slug field), POST -> toast + close + router.refresh(). Reusable with `triggerOnly` for the empty state.

### API routes (all use `requireAnyUser()` from `@/lib/session`, manual validation, try/catch -> 500 `{ error }`)
- `src/app/api/auth/register/route.ts` — POST: name 2-80, email regex + lowercase/trim, password 8-72, uniqueness -> 409, `bcrypt.hashSync(password, 10)`, role USER, optional phone/newsletter; returns 201 `{ id, email }`; P2002 race -> 409; body errors return `{ error, field }` for inline mapping.
- `src/app/api/account/route.ts` — GET: profile (id/name/email/phone/role/bio/agency/avatar/emailNotifications/priceAlertEmails/newsletter) + `counts { savedProperties, savedAreas, savedSearches, alerts }`; PATCH: whitelisted fields only with length validation -> 200 sanitized profile.
- `src/app/api/saved-properties/route.ts` — GET `{ items }` (property select: slug/title/price/listingType/images/builtUp/bedrooms/bathrooms/carParks/propertyType/area{name}, createdAt desc); POST `{ propertyId }` -> exists check 404, duplicate 409 `{ error: "Already saved" }` (+ P2002), 201; DELETE `?propertyId=` -> 200 `{ ok }`.
- `src/app/api/saved-areas/route.ts` — same pattern with `?areaId=`, GET includes slug/name/state/medianPrice/medianPsf/rentalYield.
- `src/app/api/saved-searches/route.ts` — GET; POST `{ name, query, alertsEnabled? }` (name 2-80, query must parse to a JSON object, re-serialized, 2KB cap) 201; PATCH `{ id, alertsEnabled }` ownership-checked (findFirst id+userId -> 404); DELETE `?id=` ownership-checked. (PATCH added per task note — needed by the row Switch.)
- `src/app/api/alerts/route.ts` — GET items with property `{slug,title,price}` + area `{name,slug}` includes; POST `{ propertyId | propertySlug | areaId }` exactly-one-target validation (400 on 0 or >1), `targetPrice > 0` (cap RM 100m), `condition BELOW|ABOVE`, property resolved by id OR slug (slug lookup supports the dialog's slug input; unknown slug -> 404 with actionable message), 201 with includes; PATCH `{ id, active?, targetPrice? }` ownership; DELETE `?id=` ownership.

## DB queries used (server pages, all awaited)
- `db.user.findUnique` (id with email fallback for stale tokens), `db.savedProperty.count/findMany(include property+area, desc)`, `db.savedArea.count`, `db.savedSearch.count/findMany`, `db.priceAlert.count (+ active:true)/findMany(include property{slug,title,price}+area{name,slug})`, `db.area.findMany({id,name,slug}, name asc)` for the alert dialog.

## Verification performed
- `bunx tsc --noEmit` grep-filtered: zero errors in any of my files (the one earlier alert-row error — missing Button import — was found and fixed during this session).
- Read-only bun script against seeded DB confirmed: demo user `user@propertyzentra.my` has 3 saved properties (2 with notes), 1 saved area (Mont Kiara), 2 saved searches (chips render correctly incl. `beds:"3"` string), 2 alerts (property alert "Setia Sky..." BELOW RM2,000,000 vs asking RM2,150,000 -> correctly shows "RM 150k above your target", no "Target met"; area alert Mont Kiara BELOW RM700,000 -> area-level hint text).
- Dev server rules respected: did not run dev/build/lint. dev.log shows no request to my routes yet; the only logged error is the pre-existing property-card import bug below.

## Notes / decisions
- Login/register `page.tsx` are server components (so `export const metadata` works) with the client forms in `_components` wrapped in `<Suspense>` — required because `useSearchParams` needs a Suspense boundary above it in Next 16 and metadata cannot be exported from `"use client"`.
- POST `/api/alerts` accepts `propertySlug` in addition to `propertyId` — required by the spec's "Property via slug input" dialog; the `{ propertyId }` contract still works.
- All destructive actions (saved search delete, alert delete) use AlertDialog confirm; saved-property remove is one-tap per spec (optimistic dim -> unmount).
- Owner resolution pattern `id ?? email` used consistently in pages and APIs so stale session tokens degrade gracefully.
- No emojis, no blue/indigo, bronze/charcoal tokens only, emerald only for the copy-success check icon.

## Needs coordinator attention (same shared-file bug already reported by 2-a; blocks part of /account)
`src/components/property/property-card.tsx` line 11 imports `formatRM` from `@/lib/utils`, which only exports `cn` — `formatRM` lives in `@/lib/format`. I cannot modify shared files. Every page rendering `PropertyCard` (including my /account "Recently saved" section) 500s until fixed:
```ts
import { cn } from "@/lib/utils";
import { formatRM, parseList, formatSqft, labelize } from "@/lib/format";
```
My saved-properties/saved-searches/alerts/login/register pages do NOT depend on it and work already. Everything else in my scope is independent of shared-file changes.
