/** Seeds sample transactions, market statistics, BNM rate records and banks with loan products. */
import { db, rand, between, round, monthsAgo, daysAgo } from "./helpers";
import type { AreaSeed, AreaRows } from "./places";

export async function seedTransactions(areas: AreaSeed[], areaRows: AreaRows) {
  // ================= TRANSACTIONS (sample) =================
  const txTypes = ["CONDOMINIUM", "TERRACE", "SEMI_DETACHED", "BUNGALOW", "APARTMENT"];
  for (const a of areas) {
    for (let t = 0; t < 11; t++) {
      const type = txTypes[t % txTypes.length];
      const size = type.includes("CONDO") || type === "APARTMENT" ? round(between(650, 1400), 10) : round(between(1300, 2600), 10);
      const psf = round(a.medianPsf * between(0.85, 1.15), 1);
      const price = round(psf * size, 1000);
      await db.transaction.create({
        data: {
          date: monthsAgo(Math.floor(t * 2.1)), price, psf, size, propertyType: type,
          tenure: rand() > 0.3 ? "FREEHOLD" : "LEASEHOLD", bedrooms: size > 1200 ? 4 : 3,
          address: `${a.name}, ${a.city}`, projectName: null, areaId: areaRows[a.slug].id,
          state: a.state, source: "NAPIC (sample)", verified: false, isSample: true,
        },
      });
    }
  }
}

export async function seedMarketStatistics(areas: AreaSeed[]) {
  // ================= MARKET STATISTICS (sample) =================
  const stat = async (period: string, scope: string, scopeValue: string, medianPrice: number, medianPsf: number, volume: number, yoy?: number) =>
    db.marketStatistic.upsert({
      where: { period_scope_scopeValue: { period, scope, scopeValue } },
      create: { period, scope, scopeValue, medianPrice: round(medianPrice, 500), avgPrice: round(medianPrice * 1.08, 500), medianPsf: round(medianPsf, 1), volume, yoyChange: yoy ?? null, source: "NAPIC (sample)", verified: false },
      update: {},
    });
  // National 24 months
  for (let m = 23; m >= 0; m--) {
    const base = 448000 + (23 - m) * 2900 + Math.sin(m / 3) * 4000;
    const period = monthsAgo(m).toISOString().slice(0, 7);
    await stat(period, "NATIONAL", "Malaysia", base, 415 + (23 - m) * 0.6, Math.round(30500 + Math.sin(m / 2.4) * 5200 + (23 - m) * 190));
  }
  // yoy for latest national
  const nat = await db.marketStatistic.findMany({ where: { scope: "NATIONAL" }, orderBy: { period: "desc" } });
  for (const s of nat) {
    const yoy = nat.find((x) => x.period === `${parseInt(s.period) - 1}${s.period.slice(4)}`);
    if (yoy) await db.marketStatistic.update({ where: { id: s.id }, data: { yoyChange: Math.round(((s.medianPrice - yoy.medianPrice) / yoy.medianPrice) * 1000) / 10 } });
  }
  // States (12 months)
  for (const [st, psf, price] of [["Kuala Lumpur", 745, 780000], ["Selangor", 425, 560000], ["Johor", 330, 420000], ["Penang", 480, 590000]] as const) {
    for (let m = 11; m >= 0; m--) {
      const period = monthsAgo(m).toISOString().slice(0, 7);
      await stat(period, "STATE", st, price + (11 - m) * (price * 0.0022), psf + (11 - m) * (psf * 0.0024), Math.round(between(2400, 5200)));
    }
  }
  // Areas (12 months) from current medianPsf
  for (const a of areas) {
    const cur = a.medianPsf;
    for (let m = 11; m >= 0; m--) {
      const psf = cur * (1 - (11 - m) * (a.yoy / 100) / 12);
      const period = monthsAgo(m).toISOString().slice(0, 7);
      await stat(period, "AREA", a.slug, psf * 980, psf, Math.max(6, Math.round(a.vol / 12 * between(0.7, 1.3))));
    }
  }
  // Types (12 months)
  for (const [type, psf, price] of [["CONDOMINIUM", 520, 640000], ["APARTMENT", 330, 350000], ["TERRACE", 420, 780000], ["SEMI_DETACHED", 460, 1450000], ["BUNGALOW", 480, 3200000]] as const) {
    for (let m = 11; m >= 0; m--) {
      const period = monthsAgo(m).toISOString().slice(0, 7);
      await stat(period, "TYPE", type, price + (11 - m) * (price * 0.0016), psf + (11 - m) * (psf * 0.0018), Math.round(between(1800, 7400)));
    }
  }
}

export async function seedRateRecords() {
  // ================= RATE RECORDS (BNM OPR / SBR) =================
  const rates: [string, number, number, string][] = [
    ["2024-01-24", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-03-06", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-05-01", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-06-19", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-07-24", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-09-26", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2024-11-06", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2025-01-22", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2025-03-06", 3.0, 2.75, "MPC maintained OPR at 3.00%"],
    ["2025-04-29", 2.75, 2.5, "MPC reduced OPR to 2.75%"],
    ["2025-07-09", 2.75, 2.5, "MPC maintained OPR at 2.75%"],
    ["2025-09-04", 2.75, 2.5, "MPC maintained OPR at 2.75%"],
    ["2025-11-06", 2.75, 2.5, "MPC maintained OPR at 2.75%"],
  ];
  for (const [d, opr, sbr, note] of rates) {
    await db.rateRecord.create({ data: { date: new Date(d), opr, sbr, note, source: "Bank Negara Malaysia" } });
  }
}

export async function seedBanks() {
  // ================= BANKS & LOAN PRODUCTS =================
  const banks: { name: string; code: string; site: string; blr: number | null; bench: string; desc: string; products: { name: string; type: string; from: number; to: number; margin: number; tenure: number; lockIn: number; elig: string; feats: string[] }[] }[] = [
    { name: "Maybank", code: "MAYBANK", site: "https://www.maybank2u.com.my", blr: 6.88, bench: "SBR + spread", desc: "Malaysia's largest bank by assets; wide home loan suite including Islamic HouzKEY financing.", products: [
      { name: "Maybank Home Loan", type: "CONVENTIONAL", from: 3.88, to: 4.28, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65 at application; DSR max ~70% (tiered by income)", feats: ["Flexi redraw with Maybank2u link", "MRTA/MLTA financing available", "Max tenure to age 70"] },
      { name: "HouzKEY (Islamic)", type: "ISLAMIC", from: 3.95, to: 4.35, margin: 100, tenure: 35, lockIn: 5, elig: "First/second residential property; Musyarakah Mutanaqisah structure", feats: ["Up to 100% margin for eligible buyers", "Ownership via Musyarakah Mutanaqisah", "No early settlement penalty after lock-in"] },
    ] },
    { name: "CIMB Bank", code: "CIMB", site: "https://www.cimb.com.my", blr: 6.85, bench: "SBR + spread", desc: "Comprehensive conventional and Islamic home financing with STEP and ARABESQUE product lines.", products: [
      { name: "CIMB HomeSTEP-i (Islamic)", type: "ISLAMIC", from: 3.79, to: 4.15, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-70 at maturity; DSR max 65-75% by income band", feats: ["COMO savings link", "Free refinancing within lock-in (T&C)", "Joint applicant support"] },
      { name: "CIMB Home Flexi Loan", type: "CONVENTIONAL", from: 3.85, to: 4.25, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65; minimum income RM24,000/year? (RM2,000/mth)", feats: ["FlexiLink current account redraw", "Under-construction and subsale eligible", "Max tenure to age 70"] },
    ] },
    { name: "Public Bank", code: "PBB", site: "https://www.pbebank.com", blr: 6.82, bench: "SBR + spread", desc: "Strong mortgage book among Malaysian banks; efficient processing for subsale transactions.", products: [
      { name: "Public Bank Home Loan", type: "CONVENTIONAL", from: 3.78, to: 4.18, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-60 at application; DSR max 70%", feats: ["Priority processing for completed properties", "Free fire insurance first year? (t&c)", "Progressive interest for under-construction"] },
      { name: "Public Islamic Home Financing-i", type: "ISLAMIC", from: 3.82, to: 4.20, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65; Shariah-compliant Bai Bithaman Ajil structure", feats: ["Fixed profit rate option", "Refinance package available", "Partial prepayment allowed"] },
    ] },
    { name: "RHB Bank", code: "RHB", site: "https://www.rhbgroup.com", blr: 6.88, bench: "SBR + spread", desc: "RHB Home Plus with cashback? (cash back) and flexi features for refinancing customers.", products: [
      { name: "RHB Home Plus", type: "CONVENTIONAL", from: 3.85, to: 4.35, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-60; income min RM3,000/month", feats: ["Flexi-extra redraw facility", "Zest-i Islamic variant available", "Combo loan for higher eligibility"] },
    ] },
    { name: "Hong Leong Bank", code: "HLB", site: "https://www.hlb.com.my", blr: 6.87, bench: "SBR + spread", desc: "Digital-forward mortgage processing with HLB Home? (HomeZ) flexi options.", products: [
      { name: "HLB Mortgage Plus", type: "CONVENTIONAL", from: 3.82, to: 4.30, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65 at maturity; DSR max 70% (higher for income >RM10k)", feats: ["Next-day e-approval (indicative)", "Overpayment redraw anytime", "Islamic i-Home variant"] },
    ] },
    { name: "AmBank", code: "AMBANK", site: "https://www.ambank.com.my", blr: 6.90, bench: "SBR + spread", desc: "AmHome flexi packages with competitive first-2-year rates.", products: [
      { name: "AmHome Flexi", type: "CONVENTIONAL", from: 3.75, to: 4.25, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65; DSR max 65-75% (tiered)", feats: ["Introductory fixed 2 years? (t&c)", "AmHome Multi-Property for up to 2 properties", "AmHome-i Islamic option available"] },
    ] },
    { name: "Alliance Bank", code: "ALLIANCE", site: "https://www.alliancebank.com.my", blr: 6.85, bench: "SBR + spread", desc: "Alliance Bank Home? (First Home) packages targeted at first-time buyers.", products: [
      { name: "Alliance Home Loan", type: "CONVENTIONAL", from: 3.80, to: 4.20, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-60; minimum annual income RM36,000", feats: ["First-home bundle rate discount", "Max margin 90% (MRTA-backed 95%? t&c)", "Fast-track subsale assessment"] },
    ] },
    { name: "Bank Islam", code: "BIMB", site: "https://www.bankislam.com", blr: null, bench: "SBR-based profit rate", desc: "Malaysia's pioneer Islamic bank; Syariah-compliant home financing (BBA/Tawarruq).", products: [
      { name: "Bank Islam Home Financing-i", type: "ISLAMIC", from: 3.70, to: 4.10, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65 at maturity; Malaysians with fixed income", feats: ["Fully Shariah-compliant Tawarruq", "Joint financing with siblings/parents", "Government servant special rates (T&C)"] },
    ] },
    { name: "HSBC Malaysia", code: "HSBC", site: "https://www.hsbc.com.my", blr: 6.85, bench: "SBR + spread", desc: "Premier banking mortgages with preferential rates for Premier customers.", products: [
      { name: "HSBC Home Loan", type: "CONVENTIONAL", from: 3.70, to: 4.10, margin: 90, tenure: 35, lockIn: 3, elig: "Age 18-65 at maturity; Premier customers get best tier", feats: ["Premier rate tiers", "AmanahMP Islamic option", "Cross-border Premier support"] },
    ] },
    { name: "Standard Chartered Malaysia", code: "SCB", site: "https://www.sc.com/my", blr: 6.88, bench: "SBR + spread", desc: "Priority banking mortgages with structured rate options.", products: [
      { name: "SC Home Loan", type: "CONVENTIONAL", from: 3.72, to: 4.15, margin: 90, tenure: 35, lockIn: 3, elig: "Age 21-65; Priority Banking preferred", feats: ["Fixed-then-floating packages", "Saadiqah Islamic financing", "Refinance top-up facility"] },
    ] },
  ];
  for (let bi = 0; bi < banks.length; bi++) {
    const bank = banks[bi];
    const row = await db.bank.create({
      data: { name: bank.name, code: bank.code, website: bank.site, blr: bank.blr, benchmark: bank.bench, description: bank.desc, lastVerified: daysAgo(6 + bi) },
    });
    for (let pi = 0; pi < bank.products.length; pi++) {
      const product = bank.products[pi];
      await db.loanProduct.create({
        data: {
          bankId: row.id, name: product.name, type: product.type, rateFrom: product.from, rateTo: product.to,
          margin: product.margin, maxTenure: product.tenure, minLoanAmount: 50000, maxLoanAmount: 5000000,
          lockInYears: product.lockIn,
          fees: JSON.stringify([{ label: "Stamp duty on loan agreement", value: "0.5% of loan" }, { label: "Mortgage reducing term assurance (MRTA)", value: "Optional, financeable" }, { label: "Valuation fee", value: "Per bank panel rate" }]),
          eligibility: product.elig,
          features: JSON.stringify(product.feats),
          sourceUrl: bank.site, lastVerified: daysAgo(6 + bi), active: true,
        },
      });
    }
  }
}
