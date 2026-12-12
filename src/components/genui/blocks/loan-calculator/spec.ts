/**
 * loan-calculator (GENUI-DESIGN.md §3.3): the site's loan calculator (src/components/finance/
 * loan-calculator.tsx) prefilled from one tool step — the lowest (or the model's chosen) rate of
 * bank_rates_get, or the asking price of a listing from property_get. Never shown automatically:
 * the model asks for it with `view: {component: "loan-calculator", options: {…}}`. A `rate` or
 * `price` option must be a value of that step's result; tenure and down payment are free inputs.
 * The reader changes the inputs in the browser (client only, nothing stored). Pure: zod only.
 */
import { z } from "zod";
import { fillText, type ChatLanguage } from "@/lib/chat/chat-i18n";
import { formatRM } from "@/lib/core/format";
import { loanStartValues, monthlyInstalment } from "@/components/finance/loan-math";
import { LOAN_CALCULATOR_TEXT } from "@/components/finance/loan-calculator-text";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";
import { resultItems, type BankRateItem } from "../bank-rates/spec";

/** Two numbers are the same rate / price (tool values are written with 2 decimals). */
const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

const loanCalculatorProps = z.object({
  /** property price (RM): a listing's asking price, else the reader's own input (page default) */
  price: z.number().positive().optional(),
  /** % p.a. */
  rate: z.number().nonnegative().max(20).optional(),
  tenureYears: z.number().int().min(1).max(35).optional(),
  downPaymentPct: z.number().min(0).max(50).optional(),
  /** what the values come from: "Maybank — Maybank Home Loan" / a listing title */
  subject: z.string().max(200).optional(),
  /** the site page of the subject (/property/<slug>, /banking) */
  href: z.string().max(300).optional(),
  title: z.string().max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type LoanCalculatorProps = z.infer<typeof loanCalculatorProps>;

const loanCalculatorOptions = z.strictObject({
  /** must be a price of this step's result (property_get) */
  price: z.number().positive().optional(),
  /** must be a rate of this step's result (bank_rates_get: a product's rate from / to) */
  rate: z.number().nonnegative().max(20).optional(),
  tenureYears: z.number().int().min(1).max(35).optional(),
  downPaymentPct: z.number().min(0).max(50).optional(),
  title: z.string().min(1).max(GENUI_LIMITS.optionTitleMaxChars).optional(),
});
export type LoanCalculatorOptions = z.infer<typeof loanCalculatorOptions>;

/** The reader's inputs stay in the browser (state "client only", §3.3). */
export type LoanCalculatorState = Record<string, never>;

const inputs = (options: LoanCalculatorOptions) => ({
  ...(options.tenureYears !== undefined ? { tenureYears: options.tenureYears } : {}),
  ...(options.downPaymentPct !== undefined ? { downPaymentPct: options.downPaymentPct } : {}),
  ...(options.title ? { title: options.title } : {}),
});

/** The product whose rate the block uses: the one with the requested rate, else the lowest. */
function chosenProduct(items: BankRateItem[], rate: number | undefined): BankRateItem | undefined {
  if (rate !== undefined) return items.find((item) => same(item.rateFrom, rate) || (item.rateTo !== null && same(item.rateTo, rate)));
  return items[0] && items.reduce((low, item) => (item.rateFrom < low.rateFrom ? item : low), items[0]);
}

function fromRates(input: PresentInput, options: LoanCalculatorOptions): PresentResult<LoanCalculatorProps> {
  const found = resultItems(input);
  if (!found || found.items.length === 0 || options.price !== undefined) return null;
  const product = chosenProduct(found.items, options.rate);
  if (!product) return null;
  const rate = options.rate ?? product.rateFrom;
  const tenure = options.tenureYears ?? (product.maxTenure !== undefined && product.maxTenure >= 1 ? Math.min(35, Math.round(product.maxTenure)) : undefined);
  return { props: { rate, ...(tenure !== undefined ? { tenureYears: tenure } : {}), subject: `${product.bank} — ${product.product}`, href: "/banking", ...inputs(options) } };
}

const listingShape = z.object({ slug: z.string(), title: z.string(), priceValue: z.number().positive().optional(), listingType: z.string().optional() });
const propertyData = z.union([
  z.object({ kind: z.literal("property_detail"), item: listingShape }),
  z.object({ kind: z.literal("property_compare"), items: z.array(z.unknown()) }),
]);

/** Listings of a property_get result that are for sale with a price (a loan does not apply to rentals); `compare` = several listings. */
function saleListings(input: PresentInput): { listings: z.infer<typeof listingShape>[]; compare: boolean } {
  const data = propertyData.safeParse(input.result?.data);
  if (!data.success) return { listings: [], compare: false };
  const raw = data.data.kind === "property_detail" ? [data.data.item] : data.data.items;
  const listings = raw.flatMap((entry) => {
    const listing = listingShape.safeParse(entry);
    return listing.success && listing.data.priceValue !== undefined && (listing.data.listingType ?? "SALE") === "SALE" ? [listing.data] : [];
  });
  return { listings, compare: data.data.kind === "property_compare" };
}

function fromListing(input: PresentInput, options: LoanCalculatorOptions): PresentResult<LoanCalculatorProps> {
  if (options.rate !== undefined) return null;
  const { listings, compare } = saleListings(input);
  // a compare (several listings): only the listing the model names by its price — never on its own,
  // so a comparison is never replaced by a calculator; a single listing: that listing
  const listing = options.price !== undefined ? listings.find((item) => same(item.priceValue!, options.price!)) : !compare && listings.length === 1 ? listings[0] : undefined;
  if (!listing) return null;
  return { props: { price: listing.priceValue!, subject: listing.title, href: `/property/${listing.slug}`, ...inputs(options) } };
}

/** A requested rate / price must be a value of this result (no invented numbers). */
function valuesInResult(input: PresentInput, options: LoanCalculatorOptions): boolean {
  return (input.tool === "bank_rates_get" ? fromRates(input, options) : fromListing(input, options)) !== null;
}

/** The calculator's starting values for these props (the page defaults where the step gave none). */
export function startValues(props: LoanCalculatorProps) {
  return loanStartValues({ price: props.price, rate: props.rate, tenure: props.tenureYears, downPct: props.downPaymentPct });
}

const FALLBACK: Record<ChatLanguage, { head: string; line: string }> = {
  en: { head: "Loan estimate", line: "{price}, {down}% down, {rate}% p.a., {years} years: about {monthly} a month (indicative)." },
  zh: { head: "贷款估算", line: "{price}，首付 {down}%，年利率 {rate}%，{years} 年：每月约 {monthly}（仅供参考）。" },
  ms: { head: "Anggaran pinjaman", line: "{price}, pendahuluan {down}%, {rate}% setahun, {years} tahun: kira-kira {monthly} sebulan (panduan)." },
};

const clip = (text: string, max: number) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

export const loanCalculatorSpec = defineComponent<LoanCalculatorProps, LoanCalculatorOptions, LoanCalculatorState>({
  id: "loan-calculator",
  version: 1,
  title: { en: "Loan calculator", zh: "贷款计算器", ms: "Kalkulator pinjaman" },
  whenToUse: "Monthly-payment calculator on bank_rates_get (options.rate = a rate in that result) or property_get (the listing's price); options tenureYears, downPaymentPct.",
  props: loanCalculatorProps,
  options: loanCalculatorOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [
    { tool: "bank_rates_get", checkOptions: valuesInResult, present: fromRates },
    { tool: "property_get", checkOptions: valuesInResult, present: fromListing },
  ],
  actions: { inputs: { kind: "state", persist: false }, open: { kind: "navigate" } },
  variants: {
    narrow: "inputs above the results, 2-column result boxes, 200 px donut, schedule scrolls in its frame",
    regular: "same stacked layout with a larger monthly figure",
    wide: "inputs and results side by side (2 / 3 columns), schedule below (Expand dialog)",
  },
  limits: { maxBytes: 2 * 1024 },
  fallback(props, lang) {
    const start = startValues(props);
    const loan = start.price * (1 - start.downPct / 100);
    const monthly = monthlyInstalment(loan, start.rate, start.tenure);
    const text = FALLBACK[lang];
    const head = [props.title ?? text.head, props.subject].filter(Boolean).join(" — ");
    return `${head}: ${fillText(text.line, { price: formatRM(start.price), down: start.downPct, rate: start.rate.toFixed(2), years: start.tenure, monthly: formatRM(monthly) })}\n${LOAN_CALCULATOR_TEXT[lang].disclaimer}`;
  },
  replay(props) {
    const parts = [props.subject, props.rate !== undefined ? `${props.rate.toFixed(2)}%` : null, props.price !== undefined ? `price ${props.price}` : null, props.tenureYears ? `${props.tenureYears} yrs` : null].filter(Boolean);
    return clip(`loan calculator${parts.length ? ` (${parts.join(", ")})` : ""}`, GENUI_LIMITS.replayMaxChars);
  },
});
