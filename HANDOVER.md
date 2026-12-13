# Handover: solo subsale agent website (from A:\MCPserver, 2026-12-06 15:52)

Read this first, then `homepage-discussion.md` (same folder). Everything below is the state at handover; nothing in this folder's existing code was changed.

## 1. What the user wants
- A website for **one Malaysian subsale (secondary-market) property agent** - the user is that agent. It builds **his personal brand**; it is not an agency or a portal.
- Two equal audiences: **buyers and tenants** (browse homes, contact him) and **owners** (submit their property to sell or rent out, then follow its status in their own account).
- He manages listings, leads and owner submissions in a private admin page. AI helps (drafts listing descriptions, turns an owner submission into a draft listing) but **he approves everything**; nothing is published or sent automatically.
- Stage: **prototype / design**. Architecture, database, security and build come only after he approves the design.

## 2. His concerns (in his words where quoted)
1. **Design quality.** He rejected the first prototype: "the overall design is so bad" and asked why the design skill was useless. It looked like a software (SaaS) site with a gimmick (an ink-stamp motif). He then approved the look of the redesign (see section 5): *"The current theme is already good."*
2. **Solo agent, not agency.** *"This type of homepage is usually more suitable for a medium-sized company... for an individual real estate agent, the website is primarily meant to build their personal brand."*
3. **No search bar in the hero.** *"I don't like having a search bar in the hero section... The search bar shouldn't be the first thing that grabs the visitor's attention."* He wants the hero **visually engaging without lots of text**.
4. **No American references.** *"dun find me all americane thing"*. He mentioned an Asian / Chinese feel, then clarified he was **not** asking to change colours or layout - his real question is **what information the homepage shows**.
5. **How he wants to work:** discuss **each section one by one, then each page one by one**, in a markdown file with a Decision line per section. Plain, direct English. Ask him decisions as numbered questions with a recommended answer first ("yes" accepts it); find facts yourself, never ask him for facts.
6. He is not a programmer. Avoid jargon; explain briefly when needed.

## 3. What is being discussed right now
`homepage-discussion.md` - homepage parts in order: 0a scrolling news bar · 0b navigation bar · H hero · 1 My homes now · 2 Areas I work in · 3 For owners · 4 Latest walk-throughs · 5 How I work · 6 My name card · F footer. Then the other pages, one file each.

**Current item: 0a scrolling news bar.** Three questions were asked; **no answers yet**:
- Q1 show only listing news (new, price change, under offer), updating itself from admin? Recommended: yes (alternatives: also viewing days and area price facts; or no news bar).
- Q2 leave out "just rented / sold" until his firm confirms (deal claims)? Recommended: yes.
- Q3 slow scroll, pause on touch, one item fading on phones, stops for reduced-motion users, hides when no news in 14 days? Recommended: yes.

Hero ideas already offered (to decide at item H): **A** his photo in his area + fanned stack of 3 current listing photos with price tags (recommended, with **B** as the top card); **B** silent 10-15 s walk-through video loop; **C** photo mosaic of his 5 areas with his portrait as a tile; **D** two doors "I'm looking for a home" / "I want to sell or rent out mine"; **E** the honesty number "14 homes · all checked with their owners in the last 14 days". Search moves down into section 1 and the listings page.

## 4. Decisions already made (2026-12-06)
- Visitors need no account. **Owners get an account** (status of their submission/listing plus weekly views and enquiry counts, **never who enquired**). He logs in to admin with Google plus 2-step; owners Google first with a low-key email option; **no GitHub** (irrelevant for property).
- Residential only, **sale and rent**. A few named areas (real names still to come; samples used: Petaling Jaya, Subang Jaya, Cheras, Puchong, Shah Alam).
- Enquiries: **WhatsApp button with pre-filled message + short form**, both land in his admin leads list; email notification.
- Owners upload **no ownership documents**; he checks in person.
- "Tell me what you're looking for" request form when nothing matches.
- Site in **his own name, first person "I"**, firm details on every page.
- Proof = **registration facts only** (registered since, link to the Board's public REN check). No deal counts, no reviews, no "specialist/expert".
- **Only listings he is appointed to in writing.** Every listing shows a price.
- **English first**; Chinese and Bahasa Malaysia later. Languages he serves clients in: English.
- Prototype uses fake placeholders (name, REN 00000, "Sample Realty Sdn Bhd", phones) and AI-generated sample images.
- **Visual theme approved** = the redesign (section 5).

## 5. Approved look (theme) - reference files in A:\MCPserver\property\design\redesign\
- Built with the `ui-styling` skill: shadcn/ui tokens and component styles on Tailwind CSS v4.
- Warm stone background, deep forest-green ink and main buttons, brass hint, WhatsApp green only on WhatsApp buttons; Instrument Serif headings + Inter body (SIL OFL fonts in `dsh-fonts/`); large photos; hairline fact tables.
- Files: `home.html`, `results.html`, `listing.html`, `owners.html`, `styles.css` (compiled from `_build/input.css`), `fonts.css`, `DESIGN-philosophy.md`, `assets/` (11 AI sample photos).
- Note: this folder's existing project has its own palette rules (bronze/charcoal, `docs/AGENT-GUIDE.md`). How the approved theme and this codebase fit together is **not decided** (section 7).

## 6. Hard rules (Malaysia)
- Valuers, Appraisers, Estate Agents and Property Managers Rules 1986, r.111 and Malaysian Estate Agency Standards (3rd ed. 2020): no self-praise, no "specialist/expert", no comparing with other agents, no outright soliciting of instructions; every ad shows firm name, firm registration no., office phone, agent name, REN no. and mobile. The Board fined agents in 2020 for "Free Bank Valuation" ads - never use "free valuation".
- PDPA: privacy notice in **both English and Bahasa Malaysia**; collect only what is needed; breach notification applies since 1 June 2025.
- Before go-live: his firm/principal must clear the personal site and the owner call-to-action in writing; real registration details, real area names, fee wording, reply-time promise, deposit handling.
- Full research: `A:\MCPserver\property\docs\growth\ad-rules.md`, `claims.json`; PRD compliance section.

## 7. Open questions for the next session
1. **This folder already contains a half-built project: "PropertyZentra"** (Next.js 16, Tailwind 4, shadcn/ui, Prisma SQLite, bun) - a multi-page **portal** (hero search, market intelligence, banking, investment tools, news, blog, many agents, `/agents` page, admin with 11 AI agents). That is the agency/portal shape he just said he does not want for the homepage. Ask him: reuse PropertyZentra as the base and reshape it into a solo-agent site, keep PropertyZentra as a separate product, or start the solo-agent site fresh? Do not decide silently. Read `README.md`, `ARCHITECTURE.md`, `docs/AGENT-GUIDE.md` first.
2. Answers to news-bar Q1-Q3, then continue down `homepage-discussion.md`.
3. His real details, area names, Chinese name (if he wants one later), and which social platforms he posts on (for "Latest walk-throughs").

## 8. Source documents (in A:\MCPserver\property\)
- `docs/project-brief.md`, `docs/product/prd.md` (decision log D-1..D-12, journeys J1 buyer/tenant, J2 owner, J3 admin, 24 screens), `docs/product/assumptions.md`, `docs/product/features.md`.
- `docs/growth/` positioning, competitor table, claims ledger, copy deck (partly outdated: still mentions email+password login, a Save button and shop/office types).
- `design/prototype/site/` - the **rejected** first prototype (24 screens) - for flows and states only, not for looks.
- Lessons recorded in `A:\MCPserver\docs\pacp-upgrade\real-test\findings.md` (F1-F7).
