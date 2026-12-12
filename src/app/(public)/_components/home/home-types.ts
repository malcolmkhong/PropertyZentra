/** Homepage shared types, constants, option lists and small pure helpers. */
import type { Project } from "@prisma/client";
import { BarChart3, Building2, Calculator, Landmark, MapPin, TrendingUp } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const PROPERTY_INCLUDE = {
  area: { select: { name: true } },
  project: { select: { name: true } },
} as const;

export type ProjectWithArea = Project & { area: { name: string; slug: string } | null };

export type HeroStat = { label: string; value: number };

export const QUICK_LINKS = [
  { href: "/areas", label: "Explore areas" },
  { href: "/market-intelligence", label: "Market prices" },
  { href: "/banking", label: "Compare loans" },
] as const;

export const FEATURES: { href: string; icon: LucideIcon; title: string; desc: string }[] = [
  {
    href: "/properties",
    icon: Building2,
    title: "Buy property",
    desc: "Verified subsale listings with price history, psf evidence and direct agent contact.",
  },
  {
    href: "/areas",
    icon: MapPin,
    title: "Explore areas",
    desc: "Area guides covering median prices, rental yields, transit and amenities.",
  },
  {
    href: "/market-intelligence",
    icon: BarChart3,
    title: "Market intelligence",
    desc: "National, state and area price trends built on transaction records.",
  },
  {
    href: "/home-loan",
    icon: Calculator,
    title: "Home loan tools",
    desc: "Affordability, repayment and DSR checks before you make an offer.",
  },
  {
    href: "/banking",
    icon: Landmark,
    title: "Banking comparison",
    desc: "Indicative rates, financing margins and lock-in periods across Malaysian banks.",
  },
  {
    href: "/investment",
    icon: TrendingUp,
    title: "Investment calculators",
    desc: "Rental yield, ROI and cash-flow projections for every listing.",
  },
];

export const POPULAR_AREA_SLUGS = ["klcc", "mont-kiara", "bangsar", "petaling-jaya", "subang-jaya", "cyberjaya"];
