/**
 * Labels of the loan calculator (src/components/finance/loan-calculator.tsx) per reader language.
 * The /home-loan page uses English (its text is unchanged); the chat's `loan-calculator` block
 * passes the dock language. Pure: no React, so the block spec can use it for its fallback text.
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

export type LoanCalculatorText = {
  price: string;
  downPayment: string;
  rate: string;
  tenure: string;
  /** "{n} years" */
  years: string;
  monthly: string;
  /** "{n}" = number of payments */
  formula: string;
  loanAmount: string;
  totalRepayment: string;
  totalInterest: string;
  interestShare: string;
  principal: string;
  /** "{n}" = tenure in years */
  donutTitle: string;
  schedule: string;
  year: string;
  principalPaid: string;
  interestPaid: string;
  balance: string;
  showFirst: string;
  /** "{n}" = years in the schedule */
  showAll: string;
  assumptions: string;
  disclaimer: string;
};

export const LOAN_CALCULATOR_TEXT: Record<ChatLanguage, LoanCalculatorText> = {
  en: {
    price: "Property price",
    downPayment: "Down payment",
    rate: "Interest / profit rate (p.a.)",
    tenure: "Tenure",
    years: "{n} years",
    monthly: "Monthly instalment",
    formula: "M = P x i / (1 - (1 + i)^-n), i = monthly rate, n = {n} payments",
    loanAmount: "Loan amount",
    totalRepayment: "Total repayment",
    totalInterest: "Total interest",
    interestShare: "Interest share",
    principal: "Principal",
    donutTitle: "Principal vs interest over {n} years",
    schedule: "Yearly amortisation schedule",
    year: "Year",
    principalPaid: "Principal paid",
    interestPaid: "Interest paid",
    balance: "Balance",
    showFirst: "Show first 5 years",
    showAll: "Show all {n} years",
    assumptions:
      "Assumes a standard reducing-balance amortised loan with monthly rests; excludes MRTA/MLTA premiums, legal fees, stamp duty and recurring charges. First-time buyer stamp duty reliefs are not applied.",
    disclaimer: "For indication only — confirm actual rates and offers with lenders.",
  },
  zh: {
    price: "房产价格",
    downPayment: "首付",
    rate: "年利率 / 盈利率",
    tenure: "贷款年限",
    years: "{n} 年",
    monthly: "每月供款",
    formula: "M = P x i / (1 - (1 + i)^-n)，i = 月利率，n = {n} 期",
    loanAmount: "贷款金额",
    totalRepayment: "还款总额",
    totalInterest: "利息总额",
    interestShare: "利息占比",
    principal: "本金",
    donutTitle: "{n} 年内本金与利息",
    schedule: "逐年还款计划",
    year: "年",
    principalPaid: "已还本金",
    interestPaid: "已付利息",
    balance: "余额",
    showFirst: "只看前 5 年",
    showAll: "显示全部 {n} 年",
    assumptions: "按每月结息的等额本息贷款计算；不含 MRTA/MLTA 保费、律师费、印花税及其他费用，也未计首购族印花税减免。",
    disclaimer: "仅供参考——实际利率和条件请向银行确认。",
  },
  ms: {
    price: "Harga hartanah",
    downPayment: "Bayaran pendahuluan",
    rate: "Kadar faedah / keuntungan (setahun)",
    tenure: "Tempoh",
    years: "{n} tahun",
    monthly: "Ansuran bulanan",
    formula: "M = P x i / (1 - (1 + i)^-n), i = kadar bulanan, n = {n} bayaran",
    loanAmount: "Jumlah pinjaman",
    totalRepayment: "Jumlah bayaran balik",
    totalInterest: "Jumlah faedah",
    interestShare: "Bahagian faedah",
    principal: "Prinsipal",
    donutTitle: "Prinsipal berbanding faedah dalam {n} tahun",
    schedule: "Jadual pelunasan tahunan",
    year: "Tahun",
    principalPaid: "Prinsipal dibayar",
    interestPaid: "Faedah dibayar",
    balance: "Baki",
    showFirst: "Tunjuk 5 tahun pertama",
    showAll: "Tunjuk semua {n} tahun",
    assumptions:
      "Andaian pinjaman baki berkurangan dengan rehat bulanan; tidak termasuk premium MRTA/MLTA, yuran guaman, duti setem dan caj berulang. Pelepasan duti setem pembeli rumah pertama tidak dikira.",
    disclaimer: "Untuk panduan sahaja — sahkan kadar dan tawaran sebenar dengan bank.",
  },
};
