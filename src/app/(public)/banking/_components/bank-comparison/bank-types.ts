/** Bank comparison: product view shape, sort / filter types, compare constants and the rate label helper. */

export type ProductView = {
  id: string;
  bankName: string;
  bankWebsite: string | null;
  productName: string;
  type: string; // CONVENTIONAL | ISLAMIC
  rateFrom: number;
  rateTo: number | null;
  margin: number;
  maxTenure: number;
  lockInYears: number | null;
  eligibility: string | null;
  lastVerifiedLabel: string | null;
  fees: { label: string; value: string }[];
  features: string[];
  sourceUrl: string | null;
};

export type SortKey = "bankName" | "rateFrom" | "margin" | "maxTenure" | "lockInYears";
export type TypeFilter = "ALL" | "CONVENTIONAL" | "ISLAMIC";

export const EXAMPLE_LOAN = 500_000;
export const EXAMPLE_TENURE = 35;
export const MAX_COMPARE = 3;

export function rateLabel(product: ProductView): string {
  return product.rateTo != null && Math.abs(product.rateTo - product.rateFrom) > 0.001
    ? `${product.rateFrom.toFixed(2)}% - ${product.rateTo.toFixed(2)}%`
    : `${product.rateFrom.toFixed(2)}%`;
}
