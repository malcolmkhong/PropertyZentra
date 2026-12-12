"use client";

/** Bank comparison: sticky bottom panel comparing up to three ticked products side by side. */
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatRM } from "@/lib/core/format";
import { useDockBottomOffset } from "@/hooks/use-dock-bottom-offset";
import { monthlyInstalment } from "@/components/finance/loan-math";
import { EXAMPLE_LOAN, EXAMPLE_TENURE, MAX_COMPARE, rateLabel, type ProductView } from "./bank-types";

export function BankComparePanel({ compared, onClear }: { compared: ProductView[]; onClear: () => void }) {
  const panelRef = useDockBottomOffset<HTMLDivElement>();
  return (
    <div ref={panelRef} className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 shadow-[0_-4px_16px_rgba(37,43,48,0.10)] backdrop-blur supports-[backdrop-filter]:bg-card/90">
      <div className="mx-auto max-w-7xl px-4 py-3 lg:px-8">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium">
            Compare ({compared.length}/{MAX_COMPARE})
            {compared.length < 2 && (
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                select at least one more product to compare side by side
              </span>
            )}
          </p>
          <Button variant="ghost" size="sm" className="min-h-9 gap-1.5" onClick={onClear}>
            <X className="h-3.5 w-3.5" />
            Clear
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr>
                <th className="w-28 py-1.5 pr-3 text-left text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Product
                </th>
                {compared.map((p) => (
                  <th key={p.id} className="px-3 py-1.5 text-left font-medium">
                    {p.bankName} — {p.productName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-t">
                <td className="py-1.5 pr-3 text-muted-foreground">Rate p.a.</td>
                {compared.map((p) => (
                  <td key={p.id} className="px-3 py-1.5 tabular-nums">
                    {rateLabel(p)}
                  </td>
                ))}
              </tr>
              <tr className="border-t">
                <td className="py-1.5 pr-3 text-muted-foreground">Margin</td>
                {compared.map((p) => (
                  <td key={p.id} className="px-3 py-1.5 tabular-nums">
                    {p.margin}%
                  </td>
                ))}
              </tr>
              <tr className="border-t">
                <td className="py-1.5 pr-3 text-muted-foreground">Max tenure</td>
                {compared.map((p) => (
                  <td key={p.id} className="px-3 py-1.5 tabular-nums">
                    {p.maxTenure} yrs
                  </td>
                ))}
              </tr>
              <tr className="border-t">
                <td className="py-1.5 pr-3 text-muted-foreground">Lock-in</td>
                {compared.map((p) => (
                  <td key={p.id} className="px-3 py-1.5 tabular-nums">
                    {p.lockInYears != null ? `${p.lockInYears} yrs` : "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-t">
                <td className="py-1.5 pr-3 text-muted-foreground">
                  RM500k / 35 yrs monthly
                </td>
                {compared.map((p) => (
                  <td key={p.id} className="px-3 py-1.5 font-semibold tabular-nums text-bronze-dark">
                    {formatRM(monthlyInstalment(EXAMPLE_LOAN, p.rateFrom, EXAMPLE_TENURE))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
