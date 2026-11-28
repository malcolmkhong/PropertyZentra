import Link from "next/link";
import { cn } from "@/lib/utils";

/** Exact category strings used by seeded BlogPost rows. */
export const BLOG_CATEGORIES = [
  "Malaysia Property Market",
  "Subsale Buying Guides",
  "Selling Property Guides",
  "Home Loan & Banking",
  "Property Investment",
  "Legal & Property Ownership",
  "Condominium Reviews",
  "Area & Location Guides",
  "Home Renovation",
  "Property Management",
  "First-Time Homebuyers",
];

/**
 * Category filter chips rendered as server-side links (URL-preserving, no client JS).
 */
export function BlogCategoryChips({ active }: { active?: string }) {
  const chips = ["", ...BLOG_CATEGORIES];
  return (
    <nav aria-label="Filter articles by category" className="no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex w-max items-center gap-2 sm:w-auto sm:flex-wrap">
        {chips.map((chip) => {
          const isActive = active ? chip === active : !chip;
          const href = chip ? `/blog?category=${encodeURIComponent(chip)}` : "/blog";
          return (
            <Link
              key={chip || "all"}
              href={href}
              aria-current={isActive ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors sm:min-h-9",
                isActive
                  ? "border-charcoal bg-charcoal text-white"
                  : "border-border bg-card text-muted-foreground hover:border-charcoal-light hover:text-foreground"
              )}
            >
              {chip || "All"}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
