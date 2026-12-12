"use client";

import { labelize } from "@/lib/core/format";

/**
 * Pill tab bar that filters a list by status ("All", "New (3)", …), used by the agent and admin
 * list screens. Labels are the labelized tab codes; `counts` adds "(n)" per tab; `children`
 * renders extra pills after the tabs inside the same tab list.
 */
export function StatusTabs<Tab extends string>({
  tabs,
  active,
  onSelect,
  counts,
  ariaLabel,
  children,
}: {
  tabs: readonly Tab[];
  active: string;
  onSelect: (tab: Tab) => void;
  counts?: Record<string, number>;
  ariaLabel: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab}
          role="tab"
          aria-selected={active === tab}
          onClick={() => onSelect(tab)}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            active === tab ? "border-charcoal bg-charcoal text-white" : "border-border bg-card text-muted-foreground hover:bg-muted"
          }`}
        >
          {counts ? `${labelize(tab)} (${counts[tab] ?? 0})` : labelize(tab)}
        </button>
      ))}
      {children}
    </div>
  );
}
