import {
  BookOpen,
  Building2,
  Calculator,
  Info,
  Landmark,
  Mail,
  Map,
  MapPin,
  Newspaper,
  Percent,
  Scale,
  Search,
  TrendingUp,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { label: string; href: string };

/** Full flat list — kept for footer / sitemap reuse */
export const MAIN_NAV: NavItem[] = [
  { label: "Home", href: "/" },
  { label: "Buy Property", href: "/properties" },
  { label: "Explore Areas", href: "/areas" },
  { label: "Projects", href: "/projects" },
  { label: "Market Intelligence", href: "/market-intelligence" },
  { label: "Home Loan", href: "/home-loan" },
  { label: "Banking", href: "/banking" },
  { label: "Investment Tools", href: "/investment" },
  { label: "News", href: "/news" },
  { label: "Blog", href: "/blog" },
  { label: "About Us", href: "/about-us" },
  { label: "Contact Us", href: "/contact-us" },
  { label: "Find Agents", href: "/agents" },
];

export const POPULAR_AREA_LINKS: NavItem[] = [
  { label: "KLCC", href: "/areas/klcc" },
  { label: "Mont Kiara", href: "/areas/mont-kiara" },
  { label: "Bangsar", href: "/areas/bangsar" },
  { label: "Petaling Jaya", href: "/areas/petaling-jaya" },
  { label: "Subang Jaya", href: "/areas/subang-jaya" },
  { label: "Cyberjaya", href: "/areas/cyberjaya" },
];

/**
 * Flat top-level links rendered AFTER all groups (after "Company") in the
 * compact header. Kept separate from NAV_GROUPS because they are single
 * destinations — no dropdown needed.
 */
export const NAV_FLAT_LINKS: (NavItem & { icon: LucideIcon })[] = [
  {
    label: "Find Agents",
    href: "/agents",
    icon: UsersRound,
  },
];

export type NavLink = NavItem & {
  description: string;
  icon: LucideIcon;
};

export type NavGroup = {
  /** Top-level trigger label shown in the compact header */
  label: string;
  /** Route prefixes that mark the trigger as active */
  match: string[];
  /** Highlighted "overview" card — the group's main landing page */
  overview: NavLink;
  /** Remaining links inside the dropdown */
  links: NavLink[];
  /** Optional 2-column quick-link chips (e.g. popular areas) */
  quickLinks?: NavItem[];
  /** Dropdown panel width (Tailwind class) — md: variant overrides the built-in md:w-auto */
  width: string;
};

/**
 * Grouped navigation for the compact header.
 * Top-level triggers open hover dropdowns (desktop); the mobile sheet
 * renders the same groups as collapsible sections.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Buy",
    match: ["/properties", "/projects", "/compare"],
    overview: {
      label: "Buy Property",
      href: "/properties",
      description: "Search verified subsale listings",
      icon: Search,
    },
    links: [
      {
        label: "Projects / Condominiums",
        href: "/projects",
        description: "Browse condominium projects by area",
        icon: Building2,
      },
      {
        label: "Compare Properties",
        href: "/compare",
        description: "Compare shortlisted listings side by side",
        icon: Scale,
      },
    ],
    width: "md:w-[320px]",
  },
  {
    label: "Areas",
    match: ["/areas"],
    overview: {
      label: "Explore Areas",
      href: "/areas",
      description: "Interactive maps & neighbourhood data",
      icon: Map,
    },
    links: [],
    quickLinks: POPULAR_AREA_LINKS,
    width: "md:w-[340px]",
  },
  {
    label: "Market",
    match: ["/market-intelligence", "/news", "/blog"],
    overview: {
      label: "Market Intelligence",
      href: "/market-intelligence",
      description: "Price trends, volumes & top areas",
      icon: TrendingUp,
    },
    links: [
      {
        label: "Property News",
        href: "/news",
        description: "Latest Malaysian market headlines",
        icon: Newspaper,
      },
      {
        label: "Knowledge Hub",
        href: "/blog",
        description: "Guides on buying, loans & investing",
        icon: BookOpen,
      },
    ],
    width: "md:w-[320px]",
  },
  {
    label: "Finance",
    match: ["/home-loan", "/banking", "/investment"],
    overview: {
      label: "Home Loan",
      href: "/home-loan",
      description: "Repayment, affordability & DSR checks",
      icon: Calculator,
    },
    links: [
      {
        label: "Banking Comparison",
        href: "/banking",
        description: "Indicative rates across Malaysian banks",
        icon: Landmark,
      },
      {
        label: "Investment Tools",
        href: "/investment",
        description: "Yield, cash flow & buy-vs-rent analysis",
        icon: Percent,
      },
    ],
    width: "md:w-[320px]",
  },
  {
    label: "Company",
    match: ["/about-us", "/contact-us"],
    overview: {
      label: "About Us",
      href: "/about-us",
      description: "Our mission, data sources & team",
      icon: Info,
    },
    links: [
      {
        label: "Contact Us",
        href: "/contact-us",
        description: "Talk to our property specialists",
        icon: Mail,
      },
    ],
    width: "md:w-[300px]",
  },
];
