"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { formatRM } from "@/lib/format";

/** Shared shell for investment calculators: card, assumptions and related link. */
export function CalcCard({
  children,
  assumptions,
}: {
  children: ReactNode;
  assumptions: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm sm:p-6">
      {children}
      <div className="mt-5 space-y-1.5 border-t pt-4">
        <p className="text-xs text-muted-foreground">{assumptions}</p>
        <p className="text-xs font-medium text-bronze-dark">For indication only — actual returns depend on the property and market.</p>
        <Link
          href="/market-intelligence"
          className="inline-flex items-center gap-1 text-xs font-medium text-bronze-dark hover:underline"
        >
          Related: benchmark transacted prices and psf in Market Intelligence
          <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}

/** RM-prefixed numeric input. */
export function PriceInput({
  id,
  label,
  value,
  onChange,
  step = 10000,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  step?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm text-muted-foreground">
        {label}
      </label>
      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
          RM
        </span>
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          step={step}
          className="min-h-11 pl-11"
          value={value}
          onChange={(e) => onChange(Math.max(0, e.target.valueAsNumber || 0))}
        />
      </div>
    </div>
  );
}

/** One labelled result line. */
export function ResultRow({ label, value, tone }: { label: string; value: string; tone?: "bronze" }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={
          tone === "bronze"
            ? "font-serif text-lg font-semibold tabular-nums text-bronze-dark"
            : "font-semibold tabular-nums"
        }
      >
        {value}
      </span>
    </div>
  );
}
