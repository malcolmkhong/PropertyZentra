export type NavItem = { label: string; href: string };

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
];

export const POPULAR_AREA_LINKS: NavItem[] = [
  { label: "KLCC", href: "/areas/klcc" },
  { label: "Mont Kiara", href: "/areas/mont-kiara" },
  { label: "Bangsar", href: "/areas/bangsar" },
  { label: "Petaling Jaya", href: "/areas/petaling-jaya" },
  { label: "Subang Jaya", href: "/areas/subang-jaya" },
  { label: "Cyberjaya", href: "/areas/cyberjaya" },
];
