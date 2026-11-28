# Task 2-e — News + Blog + About + Contact (work record)

Agent: content-modules agent (task id 2-e)
Status: COMPLETE
Scope respected: only files under src/app/(public)/news, blog, about-us, contact-us and src/app/api/{blog,news,inquiries}. No shared files touched.

## Files created

Pages
- src/app/(public)/news/page.tsx — list (featured latest, category chips, pagination, publisher note)
- src/app/(public)/news/[slug]/page.tsx — detail (generateMetadata, 404 unless PUBLISHED, source attribution card)
- src/app/(public)/news/_components/category-chips.tsx (NEWS_CATEGORIES + NewsCategoryChips + newsCategoryLabel)
- src/app/(public)/news/_components/news-card.tsx
- src/app/(public)/news/_components/featured-news-card.tsx
- src/app/(public)/blog/page.tsx — list (11 seeded categories, featured, ArticleCards, pagination, first-time-buyer CTA band)
- src/app/(public)/blog/_components/category-chips.tsx (BLOG_CATEGORIES exact seed strings)
- src/app/(public)/blog/_components/article-card.tsx
- src/app/(public)/blog/_components/featured-article-card.tsx
- src/app/(public)/blog/[slug]/page.tsx — detail (PUBLISHED-only guard, view bump fire-and-forget, TOC two-col xl, references, related, author card)
- src/app/(public)/blog/[slug]/_components/markdown.tsx (ArticleMarkdown + extractHeadings + slugifyHeading)
- src/app/(public)/blog/[slug]/_components/toc.tsx (client, smooth-scroll anchors)
- src/app/(public)/blog/[slug]/_components/share-buttons.tsx (client, copy + WhatsApp)
- src/app/(public)/about-us/page.tsx — mission, live db stat band, what-we-do, 4-step research, principles, role team cards (3 pool images pasted as constants), contact CTA, Organization JSON-LD
- src/app/(public)/contact-us/page.tsx — info card, form island, 6-item FAQ accordion, MapView (KLCC marker)
- src/app/(public)/contact-us/_components/contact-form.tsx (client island, sonner toasts, inline success panel)
- src/app/(public)/contact-us/_components/contact-map.tsx (client wrapper, dynamic ssr:false)

API routes
- src/app/api/blog/route.ts — GET only, PUBLISHED only
- src/app/api/news/route.ts — GET only, PUBLISHED only (category validated against enum)
- src/app/api/inquiries/route.ts — POST only, validation + duplicate guard

## API contracts

GET /api/blog?category=&q=&page=&pageSize=
- status always PUBLISHED; q matches title/excerpt/content/author (SQLite LIKE, ASCII case-insensitive)
- page >= 1, pageSize 1..60 (default 12)
- 200 -> { items: BlogPost[](subset), total, page, pageSize }; 500 -> { error }
- orderBy publishedAt desc, createdAt desc

GET /api/news?category=&q=&page=&pageSize=
- status always PUBLISHED; category must be MARKET|POLICY|FINANCING|INFRASTRUCTURE|INDUSTRY|LEGAL (invalid category = ignored)
- q matches title/summary/publisher
- 200 -> { items, total, page, pageSize }; 500 -> { error }

POST /api/inquiries
- body { type?: GENERAL|VIEWING|REPORT|AGENT_CONTACT, name, email, phone?, message, propertyId? }
- name 2..120; email regex; message 10..5000; phone <= 40 optional; type invalid -> defaults GENERAL
- propertyId verified against db (400 if unknown)
- light rate limit: identical email+message within 60s -> 429
- 201 -> { id }; 400 -> { error }; 429 -> { error }; 500 -> { error }

## Notes for other agents

- Contact form posts message as "[Topic] message" with type GENERAL — admin inquiry views should surface the topic prefix.
- Blog view counts increment on every /blog/[slug] render.
- Cross-import: news detail reuses blog share-buttons client island (path src/app/(public)/blog/[slug]/_components/share-buttons).
- Team images for About page taken from docs/images/image-assets.json at build time: team[0], team[1], keys[0] (team pool only has 2 images, third role card uses keys[0]).

## Verification

- `bunx tsc --noEmit` filtered to my paths: 0 errors (fixed one wrong relative import during build).
- Could not curl pages: dev server was not reachable from agent shell (curl 000) while dev.log showed a pre-existing 500 on "/" caused by another agent's in-progress home page / property-card.tsx importing formatRM from "@/lib/utils" (it lives in "@/lib/format") — reported, not touched.

## Issues outside my scope (report only)

- src/components/property/property-card.tsx imports `formatRM` from "@/lib/utils" but it is exported from "@/lib/format" — breaks "/" (seen in dev.log).
- Pre-existing tsc errors in map-view.tsx, seed.ts, examples/, other agents' in-progress admin/account/properties pages.
