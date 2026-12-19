import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import {
  ArrowRight,
  Bot,
  BookOpen,
  Building2,
  ChartLine,
  Clock3,
  Mail,
  MapPin,
  ScanSearch,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { StatCard } from "@/components/shared/stat-card";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "About Us",
  description:
    "PropertyZentra is a research-first Malaysian subsale property platform: transacted-price context, area intelligence and verified market briefs with source attribution.",
  alternates: { canonical: "/about-us" },
};

// Team-role imagery (from the coordinator-approved image pool, pasted at build time)
const TEAM_IMAGES = [
  "/uploads/seed/placeholder.webp",
  "/uploads/seed/3a929d194791.png",
  "/uploads/seed/8d8a9003b001.jpg",
];

const TEAM_ROLES = [
  {
    title: "Editorial Lead",
    description:
      "Reviews and approves every article and market brief before it goes live. AI drafts never publish without a human sign-off.",
  },
  {
    title: "Research & Data",
    description:
      "Maintains the area, transaction and market statistic datasets — with sources and verification dates attributed on every page.",
  },
  {
    title: "Platform Engineering",
    description:
      "Builds and monitors the automated research pipeline, keeps source health checks running and publishes corrections transparently.",
  },
];

const RESEARCH_STEPS = [
  {
    title: "Collect from permitted sources",
    description:
      "Government statistics (NAPIC/JPPH, DOSM, BNM, KPKT), licensed portals and news feeds are gathered by scheduled workflows.",
  },
  {
    title: "Verify & attribute",
    description:
      "Figures are cross-checked against their origin and stamped with a source and a verification date before entering the platform.",
  },
  {
    title: "Editorial review",
    description:
      "AI-drafted content routes through a human approval queue. Nothing is published straight from the pipeline.",
  },
  {
    title: "Publish with timestamps",
    description:
      "Every article and data record carries published and updated dates, so you always know how fresh the information is.",
  },
];

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: "Source attribution",
    description: "Every claim and figure names its source, with links out to the original publisher.",
  },
  {
    icon: ScanSearch,
    title: "No fabricated data",
    description: "Records are never invented. If a number cannot be traced, it does not appear on the platform.",
  },
  {
    icon: Tag,
    title: "Sample data clearly labelled",
    description:
      "Demonstration records are marked as samples — never presented as live official statistics.",
  },
  {
    icon: Mail,
    title: "Corrections welcome",
    description: "Spotted an error? Email hello@propertyzentra.my and the team will verify and correct it publicly.",
  },
];

const loadAboutCounts = cachedPublicQuery(
  () =>
    Promise.all([
      db.property.count({ where: { status: "ACTIVE" } }),
      db.area.count(),
      db.marketStatistic.count(),
      db.blogPost.count({ where: { status: "PUBLISHED" } }),
      db.newsArticle.count({ where: { status: "PUBLISHED" } }),
    ]),
  ["public-about-counts"],
  { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.properties, PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.content] },
);

export default async function AboutPage() {
  const [listingCount, areaCount, statCount, postCount, newsCount] = await loadAboutCounts();

  return (
    <>
      <PageHeader
        title="About PropertyZentra"
        description="A research-first subsale property platform for Malaysia — built on transacted prices, verified sources and honest labelling."
        crumbs={[{ label: "About Us" }]}
      />

      {/* Mission */}
      <Section title="Why we exist" className="pt-10">
        <div className="max-w-3xl space-y-4 text-[15px] leading-7 text-muted-foreground">
          <p>
            Buying a subsale property in Malaysia is still an information problem. Listings show asking prices, agents
            show enthusiasm, and the actual transacted prices that should anchor every negotiation live in paywalled
            government databases most buyers never open. The result: buyers negotiate blind, sellers misprice, and the
            gap between asking and transacted prices stays invisible until it is too late.
          </p>
          <p>
            PropertyZentra closes that gap. We pair a verified subsale marketplace with transacted-price context, area
            fundamentals, financing rates and a knowledge hub — every figure carrying its source and a verification
            date. No black boxes, no fabricated numbers, no price guesswork.
          </p>
        </div>
      </Section>

      {/* Stats band */}
      <Section title="The platform in numbers" description="Live counts from the PropertyZentra database." contentClassName="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          label="Listings tracked"
          value={listingCount.toLocaleString("en-MY")}
          sub="Active subsale and rental listings"
          icon={Building2}
        />
        <StatCard label="Areas covered" value={areaCount.toLocaleString("en-MY")} sub="Klang Valley focus with price medians" icon={MapPin} />
        <StatCard label="Market data points" value={statCount.toLocaleString("en-MY")} sub="Median price and psf records by period" icon={ChartLine} />
        <StatCard
          label="Knowledge articles"
          value={postCount.toLocaleString("en-MY")}
          sub={`Plus ${newsCount} verified news briefs`}
          icon={BookOpen}
        />
      </Section>

      {/* What we do */}
      <Section
        title="What we do"
        description="Four connected modules — one research spine running through all of them."
        contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="flex flex-col rounded-lg border bg-card p-5 shadow-sm">
          <Building2 className="h-6 w-6 text-bronze" aria-hidden="true" />
          <h3 className="mt-3 font-serif text-base font-semibold text-foreground">Marketplace</h3>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
            Verified subsale listings with psf context, price-history tracking and area benchmarks on every card.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4 self-start">
            <Link href="/properties">Browse listings</Link>
          </Button>
        </div>
        <div className="flex flex-col rounded-lg border bg-card p-5 shadow-sm">
          <ChartLine className="h-6 w-6 text-bronze" aria-hidden="true" />
          <h3 className="mt-3 font-serif text-base font-semibold text-foreground">Intelligence</h3>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
            Area medians, rental yields and year-on-year movement drawn from transacted market records.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4 self-start">
            <Link href="/market-intelligence">Explore intelligence</Link>
          </Button>
        </div>
        <div className="flex flex-col rounded-lg border bg-card p-5 shadow-sm">
          <BookOpen className="h-6 w-6 text-bronze" aria-hidden="true" />
          <h3 className="mt-3 font-serif text-base font-semibold text-foreground">Knowledge</h3>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
            Guides and explainers on costs, financing, legal process and areas — written from primary sources.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4 self-start">
            <Link href="/blog">Read the blog</Link>
          </Button>
        </div>
        <div className="flex flex-col rounded-lg border bg-card p-5 shadow-sm">
          <Bot className="h-6 w-6 text-bronze" aria-hidden="true" />
          <h3 className="mt-3 font-serif text-base font-semibold text-foreground">Automation</h3>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-muted-foreground">
            AI research agents monitor permitted public sources, draft briefs and route everything through editorial
            approval before publishing. It runs behind the scenes — humans stay accountable for what appears here.
          </p>
        </div>
      </Section>

      {/* How our research works */}
      <Section
        title="How our research works"
        description="Four steps between a raw source and what you read on the site."
        contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        {RESEARCH_STEPS.map((step, i) => (
          <div key={step.title} className="rounded-lg border bg-card p-5 shadow-sm">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-charcoal font-serif text-sm font-semibold text-white">
                {i + 1}
              </span>
              <Clock3 className="ml-auto h-4 w-4 text-muted-foreground/50" aria-hidden="true" />
            </div>
            <h3 className="mt-3.5 font-serif text-base font-semibold text-foreground">{step.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
          </div>
        ))}
      </Section>

      {/* Editorial principles */}
      <Section title="Editorial principles" contentClassName="max-w-4xl">
        <div className="rounded-lg border bg-card p-6 shadow-sm">
          <div className="grid gap-6 sm:grid-cols-2">
            {PRINCIPLES.map((principle) => (
              <div key={principle.title} className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-bronze-50">
                  <principle.icon className="h-5 w-5 text-bronze-dark" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-serif text-sm font-semibold text-foreground">{principle.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{principle.description}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 border-t pt-4 text-xs leading-relaxed text-muted-foreground">
            Sample market data is used for demonstration and is always labelled as such — connect NAPIC/JPPH sources
            when the live source is connected.
          </p>
        </div>
      </Section>

      {/* Team / roles */}
      <Section
        title="Who is behind the content"
        description="PropertyZentra content is produced by a small research-desk team. We publish roles, not personalities — the process is the story."
        contentClassName="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {TEAM_ROLES.map((role, i) => (
          <div key={role.title} className="overflow-hidden rounded-lg border bg-card shadow-sm">
            <div className="relative aspect-[4/3] w-full bg-muted">
              <Image
                src={TEAM_IMAGES[i]}
                alt={role.title}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                className="object-cover"
              />
            </div>
            <div className="p-5">
              <h3 className="font-serif text-base font-semibold text-foreground">{role.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{role.description}</p>
            </div>
          </div>
        ))}
      </Section>

      {/* CTA */}
      <Section className="pb-14">
        <div className="flex flex-col gap-5 rounded-lg bg-charcoal p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex items-start gap-4">
            <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-bronze sm:flex">
              <SlidersHorizontal className="h-6 w-6 text-white" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold tracking-tight sm:text-xl">
                Have a question, or a data correction for us?
              </h2>
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-white/75">
                The team reads every message — listings, market data, corrections and partnerships alike.
              </p>
            </div>
          </div>
          <Button
            asChild
            size="lg"
            className="min-h-11 shrink-0 bg-bronze text-white hover:bg-bronze-dark sm:min-h-10"
          >
            <Link href="/contact-us">
              Contact the team
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </Section>

      {/* Structured data for AEO */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Organization",
            name: "PropertyZentra",
            url: "/",
            email: "hello@propertyzentra.my",
            telephone: "+603-2711 8888",
            description:
              "Research-first Malaysian subsale property platform with transacted-price context, area intelligence and verified market briefs.",
          }),
        }}
      />
    </>
  );
}
