import { CategoryChips } from "@/components/public/category-chips";

export const NEWS_CATEGORIES: { value: string; label: string }[] = [
  { value: "MARKET", label: "Market" },
  { value: "POLICY", label: "Policy" },
  { value: "FINANCING", label: "Financing" },
  { value: "INFRASTRUCTURE", label: "Infrastructure" },
  { value: "INDUSTRY", label: "Industry" },
  { value: "LEGAL", label: "Legal" },
];

export function newsCategoryLabel(value: string): string {
  return NEWS_CATEGORIES.find((category) => category.value === value)?.label ?? value;
}

export function NewsCategoryChips({ active }: { active?: string }) {
  return <CategoryChips categories={NEWS_CATEGORIES} active={active} basePath="/news" ariaLabel="Filter news by category" />;
}