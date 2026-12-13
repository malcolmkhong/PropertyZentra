# SEO / GEO / AEO Strategy

## SEO (Search Engine Optimisation)

Implemented from the ground up, not bolted on:

- **Dynamic metadata** — every page exports `metadata`; dynamic routes use `generateMetadata`
  (property, area, project, blog, news) with titles, descriptions and canonical URLs
  (`alternates.canonical`).
- **Title template** — root layout sets `"%s | PropertyZentra"`.
- **Server-side rendering** — listings, areas, projects, articles and market pages render on
  the server via React Server Components + direct Prisma queries.
- **XML sitemap** — `src/app/sitemap.ts` enumerates static routes + all active properties,
  areas, projects, published posts and news with `lastModified`.
- **robots.txt** — `src/app/robots.ts` allows `/`, disallows `/admin`, `/account`, `/api`,
  and points at the sitemap.
- **SEO-friendly URLs** — slugs for properties (`/property/[slug]`), areas, projects, posts,
  news; pagination uses clean `?page=` params.
- **Breadcrumbs** — visible breadcrumb trail on every inner page **plus BreadcrumbList
  JSON-LD**.
- **Image hygiene** — all remote images via `next/image` with descriptive alt text.
- **404 handling** — branded `not-found.tsx`; missing dynamic records call `notFound()`.

## GEO (Generative Engine Optimisation)

Making the site quotable by AI search systems:

- **Structured factual content** — consistent property terminology
  (`PROPERTY_TYPE_LABELS`, tenure labels, labelled statuses).
- **Clear data provenance** — source attribution on every news entry; `verifiedAt` and
  `updatedAt` timestamps displayed; sample data labelled instead of pretending to be live.
- **Authoritative area profiles** — each area page states median psf/price/yield/volume with
  reporting period and methodology note.
- **Organisation entity** — Organization JSON-LD on About; consistent contact details in
  header/footer/settings.
- **Per-article authorship** — named editorial author line on every blog article.

## AEO (Answer Engine Optimisation)

- **FAQ content** — contact page FAQ accordion (6 Q/As) rendered as direct question-answer
  pairs; guides use question-style headings.
- **Structured data** — BreadcrumbList JSON-LD everywhere; Organization JSON-LD on About;
  article content marked up with proper heading hierarchy (h1 unique, h2 sections).
- **Concise factual answers** — financing guides lead with the direct answer (e.g. stamp-duty
  tiers table) before elaboration.
- **JSON-LD friendly article bodies** — markdown with tables/lists renders as clean HTML.
- `geo_aeo` agent audits published articles for answer-readiness and logs scores/advice.
