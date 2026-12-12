import type { Metadata } from "next";
import { Building2, Droplets, Landmark, PackageX, Wrench } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import RentalYield from "./_components/rental-yield";
import CashFlow from "./_components/cash-flow";
import CapitalAppreciation from "./_components/capital-appreciation";
import BuyVsRent from "./_components/buy-vs-rent";

export const metadata: Metadata = {
  title: "Investment Tools",
  description:
    "Malaysian property investment calculators: rental yield, cash flow projections, capital appreciation and buy-vs-rent comparison — plus the risks every investor should understand.",
  alternates: { canonical: "/investment" },
};

const RISKS: { icon: typeof Building2; title: string; text: string }[] = [
  {
    icon: PackageX,
    title: "Vacancy risk",
    text: "Every month a unit sits empty, you service the instalment from cash, not rent. Oversupplied condo clusters in Klang Valley have seen months-long gaps between tenancies — model at least 2-4 weeks of vacancy per year, more in soft markets.",
  },
  {
    icon: Building2,
    title: "Oversupply",
    text: "New completions in the same segment drag rents and resale prices down. Check upcoming launches and completions in the area before assuming today's rent holds. Areas heavy in homestay/Airbnb conversions can also dump supply back onto the long-let market.",
  },
  {
    icon: Landmark,
    title: "Interest rate risk",
    text: "Most Malaysian mortgages float: when Bank Negara raises the OPR, your instalment rises within the repricing cycle. A 1.00% rate rise adds roughly RM280 per month on a RM500k, 35-year loan. Stress-test your cash flow at +1-2% before buying.",
  },
  {
    icon: Droplets,
    title: "Liquidity",
    text: "Property cannot be sold in a day. Subsale transactions typically take 3-6 months from listing to money in the bank, and thin markets (few comparables, few buyers) can push that much longer. Never count on fast exit for capital you may need.",
  },
  {
    icon: Wrench,
    title: "Maintenance & special levies",
    text: "Older strata buildings face sinking-fund shortfalls and special levies for lift replacement, repiping or facade work — occasionally five-figure sums per unit. Inspect the JMB/MC accounts and reserve fund before buying into an aged condo.",
  },
];

export default function InvestmentPage() {
  return (
    <>
      <PageHeader
        title="Investment Tools"
        description="Run the numbers before you commit: rental yield, monthly cash flow, capital appreciation and buy-vs-rent — each with honest assumptions so you can see how the result is built."
        crumbs={[{ label: "Investment Tools" }]}
      />

      <Section
        id="rental-yield"
        title="Rental yield"
        description="How much income the property generates against its price, before and after running costs."
      >
        <RentalYield />
      </Section>

      <Section
        id="cash-flow"
        title="Cash flow"
        description="Does the rent cover the instalment and running costs? Project five years with rent growth."
      >
        <CashFlow />
      </Section>

      <Section
        id="capital-appreciation"
        title="Capital appreciation"
        description="What the property may be worth at the end of your holding period under steady growth."
      >
        <CapitalAppreciation />
      </Section>

      <Section
        id="buy-vs-rent"
        title="Buy vs rent"
        description="Cumulative cost of buying versus renting over the same window — and where the lines cross."
      >
        <BuyVsRent />
      </Section>

      <Section
        id="risks"
        title="Risks to understand"
        description="The five risks that quietly erode Malaysian property returns. None of the calculators above can save you from ignoring them."
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {RISKS.map((risk) => (
            <div key={risk.title} className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-bronze-50">
                  <risk.icon className="h-4.5 w-4.5 text-bronze-dark" />
                </span>
                <h3 className="font-serif text-base font-semibold">{risk.title}</h3>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{risk.text}</p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
