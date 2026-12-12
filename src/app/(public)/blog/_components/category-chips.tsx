import { CategoryChips } from "@/components/public/category-chips";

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

export function BlogCategoryChips({ active }: { active?: string }) {
  return (
    <CategoryChips
      categories={BLOG_CATEGORIES.map((category) => ({ value: category, label: category }))}
      active={active}
      basePath="/blog"
      ariaLabel="Filter articles by category"
    />
  );
}