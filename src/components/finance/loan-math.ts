/**
 * Shared loan / acquisition-cost maths for the PropertyZentra financing calculators.
 * Pure functions — safe for both server and client use (the chat's loan-calculator block spec uses them too).
 */

/** Monthly periodic rate from an annual % rate. */
export function monthlyRate(annualRatePct: number): number {
  return annualRatePct / 100 / 12;
}

/**
 * Standard amortised instalment:
 *   M = P * i / (1 - (1 + i)^-n)
 * where i = monthly rate, n = number of monthly payments.
 */
export function monthlyInstalment(principal: number, annualRatePct: number, years: number): number {
  const i = monthlyRate(annualRatePct);
  const n = Math.round(years * 12);
  if (principal <= 0 || n <= 0) return 0;
  if (i === 0) return principal / n;
  return (principal * i) / (1 - Math.pow(1 + i, -n));
}

export type AmortYear = {
  year: number;
  principalPaid: number;
  interestPaid: number;
  balance: number;
  annualPayment: number;
};

/** Year-by-year amortisation schedule built from the monthly schedule. */
export function yearlySchedule(principal: number, annualRatePct: number, years: number): AmortYear[] {
  const i = monthlyRate(annualRatePct);
  const n = Math.round(years * 12);
  const m = monthlyInstalment(principal, annualRatePct, years);
  const rows: AmortYear[] = [];
  let balance = principal;

  for (let y = 1; y <= Math.ceil(years); y++) {
    let principalPaid = 0;
    let interestPaid = 0;
    for (let k = 0; k < 12 && (y - 1) * 12 + k < n; k++) {
      const interest = balance * i;
      const principalPart = Math.min(Math.max(m - interest, 0), balance);
      interestPaid += interest;
      principalPaid += principalPart;
      balance -= principalPart;
    }
    rows.push({
      year: y,
      principalPaid,
      interestPaid,
      balance: Math.max(balance, 0),
      annualPayment: principalPaid + interestPaid,
    });
  }
  return rows;
}

/**
 * Memorandum of Transfer (MOT) stamp duty, Malaysian residential tiers:
 * 1% on the first RM100k, 2% on RM100k-500k, 3% on RM500k-1m, 4% above RM1m.
 */
export function motStampDuty(price: number): number {
  const bands: [number, number][] = [
    [100_000, 0.01],
    [400_000, 0.02], // RM100k -> RM500k band
    [500_000, 0.03], // RM500k -> RM1m band
  ];
  let duty = 0;
  let remaining = Math.max(price, 0);
  for (const [band, rate] of bands) {
    const portion = Math.min(remaining, band);
    duty += portion * rate;
    remaining -= portion;
    if (remaining <= 0) return duty;
  }
  return duty + remaining * 0.04;
}

/**
 * SPA legal fees on the (traditional, now-negotiable) Bar Council scale:
 * 1% on the first RM500k, 0.8% on RM500k-2m, 0.6% above RM2m.
 */
export function spaLegalFees(price: number): number {
  const bands: [number, number][] = [
    [500_000, 0.01],
    [1_500_000, 0.008], // RM500k -> RM2m band
  ];
  let fee = 0;
  let remaining = Math.max(price, 0);
  for (const [band, rate] of bands) {
    const portion = Math.min(remaining, band);
    fee += portion * rate;
    remaining -= portion;
    if (remaining <= 0) return fee;
  }
  return fee + remaining * 0.006;
}

/** Loan agreement stamp duty: 0.5% of the loan amount. */
export function loanStampDuty(loanAmount: number): number {
  return Math.max(loanAmount, 0) * 0.005;
}

/**
 * Maximum loan principal supported by a given monthly instalment budget:
 *   P = M * (1 - (1 + i)^-n) / i
 */
export function principalForInstalment(instalment: number, annualRatePct: number, years: number): number {
  const i = monthlyRate(annualRatePct);
  const n = Math.round(years * 12);
  if (instalment <= 0 || n <= 0) return 0;
  if (i === 0) return instalment * n;
  return (instalment * (1 - Math.pow(1 + i, -n))) / i;
}

// ---------------------------------------------------------------- calculator inputs

/** What the reader can change. */
export type LoanInputs = { price: number; downPct: number; rate: number; tenure: number };

/** The /home-loan page's starting values. */
export const DEFAULT_LOAN_INPUTS: LoanInputs = { price: 650000, downPct: 10, rate: 4.0, tenure: 35 };

/** Slider ranges (a prefilled rate or tenure outside them widens the range). */
export const LOAN_RANGES = { downPct: [0, 50], rate: [2.5, 6], tenure: [5, 35] } as const;
const finite = (value: number | undefined, fallback: number) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/** Starting values: the given ones where valid, else the page's defaults. */
export function loanStartValues(initial?: Partial<LoanInputs>): LoanInputs {
  return {
    price: Math.max(0, finite(initial?.price, DEFAULT_LOAN_INPUTS.price)),
    downPct: Math.min(LOAN_RANGES.downPct[1], Math.max(LOAN_RANGES.downPct[0], finite(initial?.downPct, DEFAULT_LOAN_INPUTS.downPct))),
    rate: Math.max(0, finite(initial?.rate, DEFAULT_LOAN_INPUTS.rate)),
    tenure: Math.max(1, Math.round(finite(initial?.tenure, DEFAULT_LOAN_INPUTS.tenure))),
  };
}
