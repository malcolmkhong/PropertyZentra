import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarClock, Landmark } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate } from "@/lib/core/format";
import LoanCalculator from "@/components/finance/loan-calculator";
import DsrEligibility from "./_components/dsr-eligibility";
import StampLegal from "./_components/stamp-legal";
import ScenarioComparison from "./_components/scenario-comparison";
import FinancingGuides from "./_components/financing-guides";
import { buildFinancingGuides } from "./_components/guides-data";

export const metadata: Metadata = {
  title: "Home Loan Tools",
  description:
    "Free Malaysian home loan calculators: monthly instalment and amortisation, DSR eligibility, stamp duty and legal fees, scenario comparison — plus financing guides with the latest BNM OPR and SBR.",
  alternates: { canonical: "/home-loan" },
};

const getLatestRate = cachedPublicQuery(
  () => db.rateRecord.findFirst({ orderBy: { date: "desc" } }),
  ["public-latest-bnm-rate"],
  { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.content] },
);

async function RateContextCard() {
  const rate = await getLatestRate();

  if (!rate) {
    return (
      <EmptyState
        icon={Landmark}
        title="No BNM rate records yet"
        description="The latest OPR and SBR will appear here once the rate monitoring pipeline has run."
      />
    );
  }

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-center">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">OPR</p>
          <p className="mt-1 font-serif text-3xl font-semibold tabular-nums text-bronze-dark">
            {rate.opr != null ? `${rate.opr.toFixed(2)}%` : "—"}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">SBR</p>
          <p className="mt-1 font-serif text-3xl font-semibold tabular-nums">
            {rate.sbr != null ? `${rate.sbr.toFixed(2)}%` : "—"}
          </p>
        </div>
        <div className="lg:col-span-2">
          <p className="text-sm text-muted-foreground">{rate.note ?? "Latest Monetary Policy Committee decision"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-bronze" />
              Effective {formatDate(rate.date)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Landmark className="h-3.5 w-3.5 text-bronze" />
              Source: {rate.source}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default async function HomeLoanPage() {
  const latestRate = await getLatestRate();
  const guides = buildFinancingGuides(latestRate);

  return (
    <>
      <PageHeader
        title="Home Loan Tools"
        description="Work out what you can afford before you make an offer: instalment and amortisation, DSR eligibility, stamp duty and legal fees, and side-by-side loan scenarios — grounded in the latest BNM policy rates."
        crumbs={[{ label: "Home Loan Tools" }]}
      />

      <Section
        id="rate-context"
        title="Where rates stand"
        description="Bank Negara Malaysia policy rates anchor every floating-rate home loan quoted as SBR + spread."
      >
        <RateContextCard />
      </Section>

      <Section
        id="loan-calculator"
        title="Loan calculator"
        description="Amortised instalment, total interest and a year-by-year repayment schedule."
      >
        <LoanCalculator />
      </Section>

      <Section
        id="eligibility"
        title="Eligibility (DSR) check"
        description="See how banks-sized debt service ratio works and what loan size your income can support."
      >
        <DsrEligibility />
      </Section>

      <Section
        id="stamp-legal"
        title="Stamp duty & legal fees"
        description="Total cash needed beyond the down payment for a Malaysian subsale purchase."
      >
        <StampLegal />
      </Section>

      <Section
        id="scenarios"
        title="Loan scenario comparison"
        description="Compare three rate, tenure and price combinations side by side."
      >
        <ScenarioComparison />
      </Section>

      <Section
        id="guides"
        title="Financing guides"
        description="Plain-language explanations of how Malaysian home financing works, updated with the current OPR and SBR."
      >
        <FinancingGuides guides={guides} />
      </Section>

      <Section id="compare-banks" title="Next step">
        <div className="flex flex-col items-start justify-between gap-4 rounded-lg border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:p-6">
          <div>
            <h3 className="font-serif text-lg font-semibold">See how real bank products compare</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Browse indicative rates, margins and lock-in periods from 10 Malaysian banks, last-verified with source links.
            </p>
          </div>
          <Link
            href="/banking"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-charcoal px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-charcoal-light"
          >
            Compare live bank products
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </Section>
    </>
  );
}
