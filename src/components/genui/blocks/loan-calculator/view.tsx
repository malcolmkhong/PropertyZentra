"use client";

/**
 * loan-calculator view: the site's loan calculator (src/components/finance/loan-calculator.tsx) in
 * its compact, container-query layout, prefilled from the block (a bank's rate or a listing's
 * price) and labelled in the dock language. The reader's changes stay in the browser.
 */
import Link from "next/link";
import LoanCalculator from "@/components/finance/loan-calculator";
import { LOAN_CALCULATOR_TEXT } from "@/components/finance/loan-calculator-text";
import type { BlockViewProps } from "@/lib/genui/types";
import { cn } from "@/lib/core/utils";
import { startValues, type LoanCalculatorProps, type LoanCalculatorState } from "./spec";

export function View({ block, props, lang }: BlockViewProps<LoanCalculatorProps, LoanCalculatorState>) {
  const start = startValues(props);
  return (
    <section aria-label={props.title ?? LOAN_CALCULATOR_TEXT[lang].monthly} className={cn("flex w-full min-w-0 flex-col gap-2", !props.title && !props.subject && "max-sm:pt-10")}>
      {(props.title || props.subject) && (
        <p className="pr-9 text-xs text-muted-foreground max-sm:pr-12">
          {props.title ? <span className="font-medium text-foreground">{props.title}</span> : null}
          {props.title && props.subject ? " · " : ""}
          {props.subject && (props.href ? (
            <Link href={props.href} className="font-medium text-bronze-dark hover:underline">{props.subject}</Link>
          ) : props.subject)}
        </p>
      )}
      <LoanCalculator
        compact
        initial={start}
        text={LOAN_CALCULATOR_TEXT[lang]}
        idPrefix={`${block.id}-loan`}
      />
    </section>
  );
}

/** No skeleton props: the calculator has a fixed shape. */
export function Skeleton(): React.ReactElement {
  return (
    <div aria-busy className="flex w-full flex-col gap-3 rounded-lg border p-3">
      <div className="h-3 w-32 animate-pulse rounded bg-muted" />
      <div className="h-11 animate-pulse rounded-md bg-muted" />
      <div className="h-24 animate-pulse rounded-lg bg-muted" />
      <div className="grid grid-cols-2 gap-2">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />)}
      </div>
      <div className="h-[200px] animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
