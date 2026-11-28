import type { RateRecord } from "@prisma/client";
import type { FinancingGuide } from "./financing-guides";

/** Builds the 9 financing guides; interpolates live BNM OPR/SBR from the latest RateRecord. */
export function buildFinancingGuides(rate: RateRecord | null): FinancingGuide[] {
  const rateDate = rate ? rate.date.toLocaleDateString("en-MY", { day: "numeric", month: "short", year: "numeric" }) : null;
  const opr = rate?.opr;
  const sbr = rate?.sbr;

  const sbrGuide: FinancingGuide = {
    title: "SBR and OPR — how policy rates set your home loan price",
    paragraphs: [
      "The Overnight Policy Rate (OPR) is the interest rate Bank Negara Malaysia charges overnight interbank lending; it anchors the cost of funds across the banking system. The Standardised Base Rate (SBR), effective 1 August 2022, is the common reference rate for new retail floating-rate loans, replacing BLR/BR. Housing loans are quoted as SBR plus a fixed spread set by each bank.",
      rate && opr != null && sbr != null && rateDate
        ? `As of ${rateDate}, the Monetary Policy Committee's latest decision was: ${rate.note}. Current levels: OPR ${opr.toFixed(2)}%, SBR ${sbr.toFixed(2)}%. A quoted effective rate of, say, 4.00% p.a. therefore implies a spread of roughly ${(4.0 - sbr).toFixed(2)}% above the SBR.`
        : "Current OPR/SBR levels are not available in the database right now — check Bank Negara Malaysia's website for the latest Monetary Policy Committee decision.",
      "The MPC meets roughly six times a year. When the OPR (and with it the SBR) moves, variable-rate instalments reprice within the loan's reference cycle — most banks reset monthly. Over a 35-year tenure, even a 0.25% policy move shifts a RM500k loan's instalment by roughly RM68 per month.",
    ],
  };

  return [
    {
      title: "How Malaysian home loans work",
      paragraphs: [
        "Malaysian housing loans are reducing-balance term loans. You borrow a margin of the purchase price — up to 90% for your first two residential properties under Bank Negara Malaysia's Responsible Financing guidelines, and a maximum of 70% for the third and subsequent — and repay in fixed monthly instalments over up to 35 years or until age 70, whichever is earlier.",
        "Each instalment covers the month's interest first; the remainder reduces the principal, so the interest portion shrinks every month. Early years are interest-heavy, which is why the amortisation schedule above shows small principal reductions initially.",
        "For completed (subsale) properties, the bank disburses the loan in a lump sum to the seller's solicitors once the SPA and the charge are stamped and registered. Banks lend against the lower of purchase price or panel valuation, so an undervaluation can force you to top up cash. The property is charged to the bank as security, and settling early within the lock-in period usually costs a 2-3% recovery fee on the redeemed amount.",
      ],
    },
    {
      title: "Fixed vs floating rates",
      paragraphs: [
        "A floating-rate loan prices off a reference rate (SBR plus spread, or BR/BLR for older loans). When Bank Negara moves the OPR or SBR, your effective rate and instalment change — upwards or downwards.",
        "A fixed-rate package locks the rate for the fixed period — commonly 1 to 3 promotional years, or the full tenure for some Islamic fixed profit-rate products. You pay for certainty with a slightly higher initial rate and usually less flexibility.",
        "Floating suits borrowers who expect rates to fall or who want flexi/redraw features; fixed suits tight monthly budgets. Fixed-then-floating hybrids (e.g., 2-year teaser fixed) are common — check what the revert rate is, not just the teaser.",
      ],
    },
    sbrGuide,
    {
      title: "Conventional vs Islamic financing",
      paragraphs: [
        "Conventional loans charge interest on an outstanding principal. Islamic home financing uses Shariah contracts: Bai Bithaman Ajil (deferred sale at cost plus profit), Tawarruq (commodity-based cost-plus sale) and Musyarakah Mutanaqisah (diminishing partnership, used in HouzKEY-style products).",
        "Profit rates are marketed exactly like interest rates (e.g., 3.90% p.a.) and monthly payments are computed on the same amortised maths, so affordability works out the same either way.",
        "Real differences sit in the legal structure (sale versus loan), treatment of late payments (charity-based compensation versus punitive compounding), documentation (financing agreement versus loan agreement), and historical stamp duty relief on Islamic financing documents. Choose on pricing, flexibility and personal or religious preference — both are fully regulated under the Islamic Financial Services Act 2013.",
      ],
    },
    {
      title: "MRTA vs MLTA",
      paragraphs: [
        "MRTA (Mortgage Reducing Term Assurance) is takaful/life cover whose sum insured declines in step with your loan balance. Premiums are typically financed into the loan, making it the cheaper option, and the bank is the beneficiary — it exists to settle the mortgage if you die or become totally permanently disabled.",
        "MLTA (Mortgage Level Term Assurance) keeps coverage level for the whole term, is more expensive, lets you nominate your family as beneficiaries (payout exceeds the outstanding loan if you have paid extra premium), and often carries a savings or investment element.",
        "Banks require one of these before disbursement. If the premium is financed into the loan, remember it increases the principal and total interest — compare the effective monthly cost, not just the quoted premium.",
      ],
    },
    {
      title: "Refinancing",
      paragraphs: [
        "Refinancing replaces your existing mortgage with a new one — to capture a lower rate, extend the tenure, or cash out equity (up to about 80-90% of market value less the outstanding balance).",
        "Costs stack up: loan agreement stamp duty of 0.5% of the new loan, legal fees, valuation fees, and a 2-3% exit penalty if you settle the old loan during its lock-in. A refinance typically breaks even after 2-3 years, so compute the payback period before moving.",
        "Check your lock-in expiry first. If you are inside the lock-in window, penalties can outweigh the savings. Compare effective rates including all fees — headline rates alone are misleading.",
      ],
    },
    {
      title: "First-time homebuyer financing and stamp duty exemptions",
      paragraphs: [
        "First-time buyers can access higher margins under certain schemes (for example Skim Rumah Pertamaku supports up to 100%+ financing including some transaction costs for eligible incomes below RM5,000 solo or RM10,000 joint) and rent-to-own programmes. Standard bank margins for first two properties remain up to 90%.",
        "Stamp duty relief: as announced in Budget 2021 and extended through SPAs signed up to end-2025, first-time buyers purchasing a residential home priced up to RM500,000 receive a full exemption on MOT (instrument of transfer) stamp duty, plus full exemption on loan agreement stamp duty for homes up to RM300,000. Exemption eligibility and deadlines change between budgets — confirm the current rules with your lawyer or the LHDN stamp duty calculator before relying on them.",
        "Prepare financing early: run the DSR check above, keep 3 months' payslips, latest EPF statements, 6 months' bank statements and your EA/BE form ready, and get a pre-assessment before paying any earnest deposit.",
      ],
    },
    {
      title: "Common loan rejection reasons",
      paragraphs: [
        "Borrower-side: DSR above the bank's cap (income-tiered, typically 65-75%), probation or unstable income, self-employment without 6+ months of consistent records, and adverse CCRIS/CTOS profiles — missed repayments, high credit card utilisation, litigation or bankruptcy references.",
        "Property-side: valuation below purchase price (the bank lends on the lower figure, forcing a cash top-up), short remaining leasehold, aged or defective buildings, projects or titles under blacklists, and non-standard land matters such as encumbrances.",
        "Fixes: settle or reduce revolving credit, add a co-borrower to lengthen the assessed tenure, increase the down payment, or target a more financeable property. Get an in-principle assessment before paying the 2-3% earnest deposit — earnest money is often forfeited when financing fails.",
      ],
    },
    {
      title: "Bank application process, step by step",
      paragraphs: [
        "Typical subsale sequence: (1) agree price and pay the earnest deposit (2-3%) with a receipt; (2) execute the SPA with your lawyer, usually within 30 days of the option; (3) submit loan applications with IC copies, 3 months' payslips, EPF statements, 6 months' bank statements and income tax/EA documents; (4) the bank orders a panel valuation; (5) Letter of Offer issued and signed; (6) loan agreement and charge prepared, stamped and registered; (7) disbursement to the seller's solicitors.",
        "From SPA to full disbursement takes about 3 months when financing is clean, with extensions granted for loan processing. For under-construction properties, banks disburse progressively on certified stages and charge progressive interest.",
        "Practical tips: apply to 2-3 banks in the same short window and disclose both applications; a margin of 85-90% is standard while 100% is exceptional; and keep the settlement timeline in the SPA aligned with realistic bank processing times.",
      ],
    },
  ];
}
