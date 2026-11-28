import Link from "next/link";
import { cn } from "@/lib/utils";

export const NEWS_CATEGORIES: { value: string; label: string }[] = [
  { value: "MARKET", label: "Market" },
  { value: "POLICY", label: "Policy" },
  { value: "FINANCING", label: "Financing" },
  { value: "INFRASTRUCTURE", label: "Infrastructure" },
  { value: "INDUSTRY", label: "Industry" },
  { value: "LEGAL", label: "Legal" },
];

export function newsCategoryLabel(value: string): string {
  return NEWS_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}

/**
 * Category filter chips rendered as server-side links (URL-preserving, no client JS).
 */
export function NewsCategoryChips({ active }: { active?: string }) {
  const chips = [{ value: "", label: "All" }, ...NEWS_CATEGORIES];
  return (
    <nav aria-label="Filter news by category" className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex w-max items-center gap-2 sm:w-auto sm:flex-wrap">
        {chips.map((chip) => {
          const isActive = active ? chip.value === active : !chip.value;
          const href = chip.value ? `/news?category=${chip.value}` : "/news";
          return (
            <Link
              key={chip.value || "all"}
              href={href}
              aria-current={isActive ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors sm:min-h-9",
                isActive
                  ? "border-charcoal bg-charcoal text-white"
                  : "border-border bg-card text-muted-foreground hover:border-charcoal-light hover:text-foreground"
              )}
            >
              {chip.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
