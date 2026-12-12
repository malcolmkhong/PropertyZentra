import Link from "next/link";
import { cn } from "@/lib/core/utils";

/**
 * Category filter chips (blog, news) rendered as server-side links: a leading "All" chip,
 * then one chip per category linking to `${basePath}?category=<value>`.
 */
export function CategoryChips({
  categories,
  active,
  basePath,
  ariaLabel,
}: {
  categories: { value: string; label: string }[];
  active?: string;
  basePath: string;
  ariaLabel: string;
}) {
  const chips = [{ value: "", label: "All" }, ...categories];
  return (
    <nav aria-label={ariaLabel} className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex w-max items-center gap-2 sm:w-auto sm:flex-wrap">
        {chips.map((chip) => {
          const isActive = active ? chip.value === active : !chip.value;
          const href = chip.value ? `${basePath}?category=${encodeURIComponent(chip.value)}` : basePath;
          return (
            <Link
              key={chip.value || "all"}
              href={href}
              aria-current={isActive ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors sm:min-h-9",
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
