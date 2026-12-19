import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Landmark, ShieldQuestion } from "lucide-react";
import { db } from "@/lib/core/db";
import { cachedPublicQuery, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";
import { PageHeader } from "@/components/layout/page-header";
import { Section } from "@/components/layout/section";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate, parseList } from "@/lib/core/format";
import BankComparison, { type ProductView } from "./_components/bank-comparison";

export const metadata: Metadata = {
  title: "Banking Comparison",
  description:
    "Compare indicative home loan and Islamic home financing products from 10 Malaysian banks: rates, financing margins, tenure, lock-in periods, fees and eligibility — with official source links.",
  alternates: { canonical: "/banking" },
};

const loadProducts = cachedPublicQuery(async (): Promise<ProductView[]> => {
  const banks = await db.bank.findMany({
    orderBy: { name: "asc" },
    include: { products: { where: { active: true }, orderBy: { rateFrom: "asc" } } },
  });

  return banks.flatMap((b) =>
    b.products.map((p) => ({
      id: p.id,
      bankName: b.name,
      bankWebsite: b.website,
      productName: p.name,
      type: p.type,
      rateFrom: p.rateFrom,
      rateTo: p.rateTo,
      margin: p.margin,
      maxTenure: p.maxTenure,
      lockInYears: p.lockInYears,
      eligibility: p.eligibility,
      lastVerifiedLabel: p.lastVerified ? formatDate(p.lastVerified) : null,
      fees: parseList<{ label: string; value: string }>(p.fees),
      features: parseList<string>(p.features),
      sourceUrl: p.sourceUrl,
    })),
  );
}, ["public-banking-products"], { revalidate: 300, tags: [PUBLIC_CACHE_TAGS.market, PUBLIC_CACHE_TAGS.content] });

export default async function BankingPage() {
  const products = await loadProducts();

  return (
    <>
      <PageHeader
        title="Banking Comparison"
        description="Indicative home financing products from Malaysian banks side by side — conventional and Islamic, with rates, margins, tenure, lock-in periods, fees and eligibility criteria."
        crumbs={[{ label: "Banking Comparison" }]}
      />

      <Section
        id="comparison"
        title="Compare home financing products"
        description="Filter by financing type, indicative rate, margin and tenure. Expand a row for fees, features and the bank's official page."
      >
        {products.length ? (
          <BankComparison products={products} />
        ) : (
          <EmptyState
            icon={Landmark}
            title="No active products"
            description="Bank products will appear here once the banking rate monitoring workflow has published them."
          />
        )}
      </Section>

      <Section id="disclaimer" title="Before you apply">
        <div className="space-y-4">
          <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
            <div className="flex gap-3">
              <ShieldQuestion className="mt-0.5 h-5 w-5 shrink-0 text-bronze" />
              <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
                <p>
                  Rates compiled from public bank sources, last verified dates shown. Confirm directly with banks
                  before applying — final offers depend on your credit profile, income, property type and valuation.
                </p>
                <p>
                  Islamic products shown use Shariah-compliant structures (BBA, Tawarruq or Musyarakah Mutanaqisah);
                  profit rates are indicative and may differ by package tier. Lock-in periods typically carry a
                  2-3% early settlement recovery fee.
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-col items-start justify-between gap-4 rounded-lg border bg-card p-4 shadow-sm sm:flex-row sm:items-center sm:p-6">
            <div>
              <h3 className="font-serif text-lg font-semibold">Run the numbers first</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Use the instalment, DSR and stamp duty calculators to check what fits your budget.
              </p>
            </div>
            <Link
              href="/home-loan"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-charcoal px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-charcoal-light"
            >
              Open home loan calculators
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </Section>
    </>
  );
}
