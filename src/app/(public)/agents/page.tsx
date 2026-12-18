/**
 * [INPUT]: depends on cached agent directory loader and filter helpers
 * [OUTPUT]: agents directory page with filters
 * [POS]: public agent directory; reads the tagged properties/areas cache
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  FileSearch,
  Handshake,
  Landmark,
  ListChecks,
  SearchX,
  ShieldCheck,
  TrendingUp,
  UsersRound,
} from "lucide-react";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { Breadcrumbs } from "@/components/layout/breadcrumbs";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { searchParamValue, type PageSearchParams } from "@/components/public/search-params";
import { AgentFilters, type AgentFilterValues } from "./_components/agent-filters";
import { AgentCard } from "./_components/agent-card";
import { loadAgentDirectory, filterAgents } from "./_components/agent-data";
import type { AgentQuery } from "./_components/agent-data";

export const metadata: Metadata = {
  title: "Find Property Agents",
  description:
    "Browse licensed REN/REA property agents on PropertyZentra. See each agent's active subsale listings, specialisations and coverage areas, then get in touch through our inquiry flow.",
  alternates: { canonical: "/agents" },
};

const getAgentDirectory = cachedPublicQuery(loadAgentDirectory, ["public-agent-directory"], {
  revalidate: 60,
  tags: [PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.areas],
});

export default async function AgentsPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const params = await searchParams;
  const listingType = searchParamValue(params, "listingType");
  const sort = searchParamValue(params, "sort");
  const query: AgentQuery = {
    q: searchParamValue(params, "q"),
    state: searchParamValue(params, "state"),
    listingType: listingType === "SALE" || listingType === "RENT" ? listingType : "",
    verified: searchParamValue(params, "verified") === "1" ? "1" : "",
    sort: ["listings", "newest"].includes(sort) ? sort : "",
  };

  const { profiles: allProfiles, stats, states } = await getAgentDirectory();
  const profiles = filterAgents(allProfiles, query);

  const activeFilterCount = [query.q, query.state, query.listingType, query.verified, query.sort].filter(Boolean).length;

  const filterValues: AgentFilterValues = {
    q: query.q,
    state: query.state,
    listingType: query.listingType,
    verified: query.verified,
    sort: query.sort,
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 lg:py-10">
      <Breadcrumbs items={[{ label: "Find Agents" }]} className="mb-6" />

      {/* ---------- Bento hero ---------- */}
      <section className="grid gap-4 lg:grid-cols-3 lg:grid-rows-2" aria-label="Agent directory overview">
        {/* hero card — 2×2 */}
        <div className="relative overflow-hidden rounded-xl bg-charcoal p-7 text-white sm:p-9 lg:col-span-2 lg:row-span-2">
          <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-bronze/25 blur-3xl" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-32 right-10 size-72 rounded-full border border-bronze/30" aria-hidden="true" />
          <div className="pointer-events-none absolute -bottom-24 right-20 size-48 rounded-full border border-bronze/20" aria-hidden="true" />

          <div className="relative flex h-full flex-col">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-bronze/40 bg-bronze/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-bronze-light">
              <UsersRound className="size-3.5" aria-hidden="true" />
              Agent directory
            </span>

            <h1 className="mt-5 max-w-xl font-serif text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Work with a local expert who knows your street.
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/70 sm:text-base">
              Every agent below is checked against the LPEPH public register with their REN, REA or firm registration. Browse their
              active subsale and rental listings, check their coverage areas, and get in touch
              through our inquiry flow — no cold calls, no spam.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                asChild
                className="h-10 bg-bronze px-5 text-sm text-white hover:bg-bronze-dark"
              >
                <Link href="#directory">Browse agents</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="h-10 border-white/25 bg-transparent px-5 text-sm text-white hover:bg-white/10 hover:text-white"
              >
                <Link href="/properties">Explore listings first</Link>
              </Button>
            </div>

            <dl className="mt-auto grid grid-cols-3 gap-4 pt-9">
              {[
                { label: "Verified agents", value: stats.agents },
                { label: "Active listings", value: stats.activeListings },
                { label: "States covered", value: stats.statesCovered },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
                  <dd className="text-2xl font-semibold tabular-nums text-bronze-light">{s.value}</dd>
                  <dt className="mt-0.5 text-[11px] uppercase tracking-wide text-white/60">{s.label}</dt>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* verified identity card */}
        <div className="rounded-xl border bg-card p-6">
          <div className="flex h-full flex-col">
            <span className="flex size-10 items-center justify-center rounded-lg bg-bronze-50 text-bronze-dark">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-base font-semibold text-foreground">Verified identity</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              Each profile is checked against the LPEPH public register. {stats.verifiedAgents} of{" "}
              {stats.agents} agents are verified today.
            </p>
            <p className="mt-auto pt-4 text-[11px] text-muted-foreground/70">
              Verification is a point-in-time check against the LPEPH public register.
            </p>
          </div>
        </div>

        {/* for agents CTA card */}
        <div className="rounded-xl border border-bronze/25 bg-bronze-50 p-6">
          <div className="flex h-full flex-col">
            <span className="flex size-10 items-center justify-center rounded-lg bg-bronze/15 text-bronze-dark">
              <Handshake className="size-5" aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-base font-semibold text-foreground">Are you an agent?</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
              Get a directory profile with your licence number, specialisations and every listing
              you publish on PropertyZentra — all in one place.
            </p>
            <Button asChild size="sm" className="mt-auto h-9 w-fit bg-bronze text-white hover:bg-bronze-dark">
              <Link href="/contact-us">
                Join the directory
                <ArrowRight className="ml-1.5 size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* ---------- Filters ---------- */}
      <section className="mt-8 scroll-mt-24" aria-label="Agent filters">
        <AgentFilters states={states} values={filterValues} activeCount={activeFilterCount} />
      </section>

      {/* ---------- Directory ---------- */}
      <section id="directory" className="mt-8 scroll-mt-24" aria-label="Agent directory">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              Property agents in Malaysia
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {profiles.length} agent{profiles.length === 1 ? "" : "s"}
              {query.state ? ` in ${query.state}` : ""}
              {query.listingType === "SALE" ? " with active sale listings" : ""}
              {query.listingType === "RENT" ? " with active rental listings" : ""}
              {query.verified ? " · verified only" : ""}
            </p>
          </div>
        </div>

        {profiles.length === 0 ? (
          <EmptyState
            icon={SearchX}
            className="mt-6"
            title="No agents match your filters"
            description="Try a different name, agency or state — or reset the filters to see the full directory."
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/agents">Reset filters</Link>
              </Button>
            }
          />
        ) : (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {profiles.map((agent) => (
              <AgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        )}
      </section>

      {/* ---------- Bottom bento band ---------- */}
      <section className="mt-10 grid gap-4 lg:grid-cols-3" aria-label="Guides and platform links">
        <div className="rounded-xl border bg-card p-6 lg:col-span-2">
          <h2 className="text-base font-semibold text-foreground">How to choose your agent</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: BadgeCheck,
                title: "Check the licence",
                text: "A REN or REA number means the negotiator is registered with the Board of Valuers, Appraisers and Estate Agents.",
              },
              {
                icon: ListChecks,
                title: "Look at live stock",
                text: "Agents who actively list in your target area know the current asking prices — and the sellers.",
              },
              {
                icon: FileSearch,
                title: "Ask for comparables",
                text: "A good agent backs their asking price with recent subsale transactions, not gut feeling.",
              },
            ].map((s) => (
              <div key={s.title} className="rounded-lg border border-border/70 bg-muted/40 p-4">
                <span className="flex size-8 items-center justify-center rounded-md bg-bronze-50 text-bronze-dark">
                  <s.icon className="size-4" aria-hidden="true" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-foreground">{s.title}</h3>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col rounded-xl border border-bronze/25 bg-bronze-50 p-6">
          <h2 className="text-base font-semibold text-foreground">Do your homework first</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            Check median prices and rental yields for the area before you negotiate — our market
            intelligence tools use real NAPIC transaction data.
          </p>
          <div className="mt-auto flex flex-wrap gap-2 pt-4">
            <Button asChild size="sm" variant="outline" className="h-9 gap-1.5 border-bronze/40 bg-transparent text-[13px] text-bronze-dark hover:bg-bronze-100/60 hover:text-bronze-dark">
              <Link href="/market-intelligence">
                <TrendingUp className="size-3.5" aria-hidden="true" />
                Market intelligence
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="h-9 gap-1.5 border-bronze/40 bg-transparent text-[13px] text-bronze-dark hover:bg-bronze-100/60 hover:text-bronze-dark">
              <Link href="/areas">
                <Landmark className="size-3.5" aria-hidden="true" />
                Explore areas
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* SEO / context line */}
      <p className="mt-10 flex items-center gap-2 text-xs text-muted-foreground">
        <Building2 className="size-3.5 shrink-0" aria-hidden="true" />
        PropertyZentra is an independent subsale intelligence platform — agent profiles are shown for
        listings published on the site.
      </p>
    </div>
  );
}
