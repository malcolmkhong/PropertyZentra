"use client";

/**
 * bank-rates view: the home-loan products in the look of the /banking comparison (Conventional /
 * Islamic badges, rate p.a., margin, max tenure). Tabs per financing type when the result has both;
 * the lowest starting rate of the tab is marked. Narrow container: a stacked list; regular: a table;
 * wide / Expand: margin and tenure columns and every row. "Calculate" opens the site's loan
 * calculator under the list, prefilled with that product's rate (no AI). The tab, the open
 * calculator and its inputs (debounced) are saved with the block (`state`).
 */
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calculator, X } from "lucide-react";
import LoanCalculator from "@/components/finance/loan-calculator";
import type { LoanInputs } from "@/components/finance/loan-math";
import { LOAN_CALCULATOR_TEXT } from "@/components/finance/loan-calculator-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fillText } from "@/lib/chat/chat-i18n";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import {
  BANK_RATES_TEXT,
  BANK_RATE_TABS,
  itemsOfTab,
  lowestRate,
  productCountText,
  rateText,
  type BankRateItem,
  type BankRateTab,
  type BankRatesProps,
  type BankRatesState,
  type LoanType,
} from "./spec";

/** Products before "Show all" (the Expand dialog shows every one). */
const FIRST_ROWS = 6;
/** Calculator inputs are saved this long after the last change. */
const SAVE_INPUTS_MS = 800;

const itemKey = (item: BankRateItem) => item.id ?? `${item.bank}|${item.product}`;

/** The /banking badges: Islamic in bronze, Conventional in charcoal. */
function TypeBadge({ type, label }: { type: LoanType; label: string }) {
  return type === "ISLAMIC" ? (
    <Badge variant="outline" className="border-bronze-light bg-bronze-50 text-bronze-dark">{label}</Badge>
  ) : (
    <Badge className="bg-charcoal text-white hover:bg-charcoal">{label}</Badge>
  );
}

function LowestBadge({ label }: { label: string }) {
  return <Badge variant="outline" className="border-emerald-300 bg-emerald-50 px-1.5 text-[10px] text-emerald-800">{label}</Badge>;
}

type RowsProps = {
  items: BankRateItem[];
  lowest: number | null;
  open: string | undefined;
  lang: BlockViewProps["lang"];
  onCalculate: (item: BankRateItem) => void;
};

function CalculateButton({ item, open, lang, onCalculate, className }: Omit<RowsProps, "items" | "lowest"> & { item: BankRateItem; className?: string }) {
  const text = BANK_RATES_TEXT[lang];
  const active = open === itemKey(item);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-pressed={active}
      aria-label={`${active ? text.hideCalculator : text.calculate}: ${item.bank} ${item.product}`}
      onClick={() => onCalculate(item)}
      className={cn("h-8 gap-1 px-2 text-xs text-bronze-dark hover:text-bronze-dark max-sm:h-11", active && "bg-muted", className)}
    >
      <Calculator className="size-3.5" aria-hidden />
      {active ? text.hideCalculator : text.calculate}
    </Button>
  );
}

/** Narrow container: one stacked row per product. */
function ProductList({ items, lowest, open, lang, onCalculate }: RowsProps) {
  const text = BANK_RATES_TEXT[lang];
  return (
    <ul className="divide-y rounded-lg border bg-card @[420px]:hidden">
      {items.map((item) => {
        const isLowest = lowest !== null && item.rateFrom === lowest;
        return (
          <li key={itemKey(item)} className={cn("flex items-start justify-between gap-2 px-3 py-2", isLowest && "bg-bronze-50/60")}>
            <div className="min-w-0">
              <p className="text-sm font-medium leading-snug">{item.bank}</p>
              <p className="text-xs leading-snug text-muted-foreground">{item.product}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <TypeBadge type={item.type} label={text.types[item.type]} />
                {isLowest && <LowestBadge label={text.lowest} />}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="whitespace-nowrap text-sm font-semibold tabular-nums">{rateText(item)}</span>
              {item.margin !== undefined && <span className="text-[11px] text-muted-foreground">{text.margin} {item.margin}%</span>}
              <CalculateButton item={item} open={open} lang={lang} onCalculate={onCalculate} className="-mr-2" />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Regular / wide container: the /banking table look (margin and tenure from 600 px). */
function ProductTable({ items, lowest, open, lang, onCalculate }: RowsProps) {
  const text = BANK_RATES_TEXT[lang];
  const hasMargin = items.some((item) => item.margin !== undefined);
  const hasTenure = items.some((item) => item.maxTenure !== undefined);
  const wideOnly = "hidden @[600px]:table-cell";
  return (
    <div className="hidden overflow-x-auto rounded-lg border bg-card @[420px]:block">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow className="hover:bg-muted">
            <TableHead className="text-xs uppercase tracking-wide">{text.bank}</TableHead>
            <TableHead className="text-xs uppercase tracking-wide">{text.product}</TableHead>
            <TableHead className="text-xs uppercase tracking-wide">{text.type}</TableHead>
            <TableHead className="text-xs uppercase tracking-wide">{text.rate}</TableHead>
            {hasMargin && <TableHead className={cn(wideOnly, "text-right text-xs uppercase tracking-wide")}>{text.margin}</TableHead>}
            {hasTenure && <TableHead className={cn(wideOnly, "text-right text-xs uppercase tracking-wide")}>{text.tenure}</TableHead>}
            <TableHead className="w-0"><span className="sr-only">{text.calculate}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const isLowest = lowest !== null && item.rateFrom === lowest;
            return (
              <TableRow key={itemKey(item)} className={cn(isLowest && "bg-bronze-50/60 hover:bg-bronze-50")}>
                <TableCell className="max-w-[140px] whitespace-normal font-medium">{item.bank}</TableCell>
                <TableCell className="max-w-[180px] whitespace-normal">{item.product}</TableCell>
                <TableCell><TypeBadge type={item.type} label={text.types[item.type]} /></TableCell>
                <TableCell className="whitespace-nowrap font-medium tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    {rateText(item)}
                    {isLowest && <LowestBadge label={text.lowest} />}
                  </span>
                </TableCell>
                {hasMargin && <TableCell className={cn(wideOnly, "text-right tabular-nums")}>{item.margin !== undefined ? `${item.margin}%` : "—"}</TableCell>}
                {hasTenure && <TableCell className={cn(wideOnly, "text-right tabular-nums")}>{item.maxTenure !== undefined ? fillText(text.years, { n: item.maxTenure }) : "—"}</TableCell>}
                <TableCell className="py-1 text-right">
                  <CalculateButton item={item} open={open} lang={lang} onCalculate={onCalculate} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

export function View({ block, props, state, lang, expanded, onAction }: BlockViewProps<BankRatesProps, BankRatesState>) {
  const text = BANK_RATES_TEXT[lang];
  const types = new Set(props.items.map((item) => item.type));
  const tabs = types.size > 1 ? BANK_RATE_TABS : (["ALL"] as const);
  const startTab = state?.tab ?? props.tab ?? "ALL";
  const [tab, setTab] = useState<BankRateTab>((tabs as readonly BankRateTab[]).includes(startTab) ? startTab : "ALL");
  const [open, setOpen] = useState<string | undefined>(state?.calc || undefined);
  const [showAll, setShowAll] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(saveTimer.current), []);

  if (props.items.length === 0) return <p className="text-xs text-muted-foreground">{text.none}</p>;

  const shown = itemsOfTab(props.items, tab);
  const lowest = lowestRate(shown);
  const visible = expanded || showAll ? shown : shown.slice(0, FIRST_ROWS);
  const calcItem = open ? props.items.find((item) => itemKey(item) === open) : undefined;

  const chooseTab = (value: string) => {
    const next = (BANK_RATE_TABS as readonly string[]).includes(value) ? (value as BankRateTab) : "ALL";
    setTab(next);
    void onAction("tab", { tab: next });
  };
  const toggleCalculator = (item: BankRateItem) => {
    const next = open === itemKey(item) ? undefined : itemKey(item);
    clearTimeout(saveTimer.current);
    setOpen(next);
    void onAction("calculate", { calc: next ?? "" });
  };
  const saveInputs = (inputs: LoanInputs) => {
    if (!open) return;
    const key = open;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void onAction("inputs", { inputs: { for: key, ...inputs } }), SAVE_INPUTS_MS);
  };
  const savedInputs = state?.inputs && state.inputs.for === open ? state.inputs : undefined;
  const rows = { items: visible, lowest, open, lang, onCalculate: toggleCalculator };
  const filters = [props.filterType ? text.types[props.filterType] : null, props.filterBank].filter(Boolean).join(" · ");

  return (
    <section aria-label={props.title ?? productCountText(props, lang)} className="@container flex w-full min-w-0 flex-col gap-2">
      <p className="pr-9 text-xs text-muted-foreground max-sm:pr-12">
        {props.title ? `${props.title} · ` : ""}{productCountText(props, lang)}{filters ? ` · ${filters}` : ""}
      </p>
      {tabs.length > 1 && (
        <Tabs value={tab} onValueChange={chooseTab}>
          <TabsList className="h-11 w-full @[420px]:h-9 @[420px]:w-fit">
            {tabs.map((value) => (
              <TabsTrigger key={value} value={value} className="px-3 text-xs">
                {text.tabs[value]}
                <span className="tabular-nums text-muted-foreground">{itemsOfTab(props.items, value).length}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <ProductList {...rows} />
      <ProductTable {...rows} />
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        {!expanded && shown.length > FIRST_ROWS ? (
          <button type="button" onClick={() => setShowAll((current) => !current)} className="h-8 rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
            {showAll ? text.showFewer : fillText(text.showAll, { n: shown.length })}
          </button>
        ) : <span />}
        <Link href="/banking" className="inline-flex h-8 items-center gap-1 rounded-md px-1.5 font-medium text-bronze-dark hover:bg-muted max-sm:h-11">
          {text.compareAll}
          <ArrowRight className="size-3" aria-hidden />
        </Link>
      </div>
      {calcItem && (
        <div className="flex flex-col gap-2 rounded-lg border border-bronze-100 bg-bronze-50/40 p-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium">{fillText(text.calculatorFor, { rate: calcItem.rateFrom.toFixed(2), name: `${calcItem.bank} ${calcItem.product}` })}</p>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 max-sm:size-11" aria-label={text.hideCalculator} onClick={() => toggleCalculator(calcItem)}>
              <X className="size-4" aria-hidden />
            </Button>
          </div>
          <LoanCalculator
            key={open}
            compact
            initial={savedInputs ? { price: savedInputs.price, downPct: savedInputs.downPct, rate: savedInputs.rate, tenure: savedInputs.tenure } : { rate: calcItem.rateFrom, ...(calcItem.maxTenure !== undefined ? { tenure: Math.min(35, calcItem.maxTenure) } : {}) }}
            onInputsChange={saveInputs}
            text={LOAN_CALCULATOR_TEXT[lang]}
            idPrefix={`${block.id}-calc`}
          />
        </div>
      )}
    </section>
  );
}

export function Skeleton({ props }: BlockSkeletonProps<BankRatesProps>) {
  const rows = Math.min(props.expected ?? 4, FIRST_ROWS);
  return (
    <div aria-busy className="flex w-full flex-col gap-2">
      <div className="h-3 w-28 animate-pulse rounded bg-muted" />
      <div className="h-9 w-56 animate-pulse rounded-lg bg-muted" />
      <div className="overflow-hidden rounded-lg border">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="flex items-center justify-between gap-3 border-b px-3 py-2.5 last:border-0">
            <div className="flex w-1/2 flex-col gap-1.5">
              <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-2.5 w-1/2 animate-pulse rounded bg-muted" />
            </div>
            <div className="h-3 w-20 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
