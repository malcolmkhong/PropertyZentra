/**
 * [INPUT]: depends on Next.js Link, Logo, nav config, contact icons and ConsentSettingsLink
 * [OUTPUT]: exports SiteFooter with platform columns, contact details, legal/utility links and the privacy choices control
 * [POS]: public layout footer; the public entry point for consent settings alongside navigation
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import Link from "next/link";
import { Logo } from "./logo";
import { POPULAR_AREA_LINKS, type NavItem } from "./nav-config";
import { ConsentSettingsLink } from "./consent-settings-link";
import { Phone, Mail, MapPin } from "lucide-react";

/** Footer link columns, left to right. */
const FOOTER_COLUMNS: { title: string; ariaLabel?: string; links: NavItem[] }[] = [
  {
    title: "Platform",
    links: [
      { label: "Buy Property", href: "/properties" },
      { label: "Explore Areas", href: "/areas" },
      { label: "Projects", href: "/projects" },
      { label: "Compare Properties", href: "/compare" },
    ],
  },
  {
    title: "Intelligence",
    links: [
      { label: "Market Intelligence", href: "/market-intelligence" },
      { label: "Home Loan", href: "/home-loan" },
      { label: "Banking Comparison", href: "/banking" },
      { label: "Investment Tools", href: "/investment" },
    ],
  },
  {
    title: "Content",
    links: [
      { label: "Property News", href: "/news" },
      { label: "Blog & Knowledge Hub", href: "/blog" },
      { label: "About Us", href: "/about-us" },
      { label: "Contact Us", href: "/contact-us" },
    ],
  },
  { title: "Popular Areas", ariaLabel: "Popular areas", links: POPULAR_AREA_LINKS },
];

export function SiteFooter() {
  return (
    <footer className="mt-auto bg-charcoal text-white">
      <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <Logo dark />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/65">
              Malaysian subsale property intelligence — listings, transacted-price research, area guides and financing tools in one platform.
            </p>
            <div className="mt-5 space-y-2 text-sm text-white/70">
              <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-bronze-light" /> +603-2711 8888</p>
              <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-bronze-light" /> hello@propertyzentra.my</p>
              <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze-light" /> Level 20, Menara Ativo, Jalan Kia Peng, 50450 Kuala Lumpur</p>
            </div>
          </div>

          {FOOTER_COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.ariaLabel ?? column.title} className="text-sm">
              <h3 className="font-serif text-sm font-semibold uppercase tracking-wider text-bronze-light">{column.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={link.href}><Link href={link.href} className="text-white/65 transition-colors hover:text-white">{link.label}</Link></li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-10 border-t border-white/10 pt-6">
          <p className="text-xs leading-relaxed text-white/45">
            PropertyZentra is an independent property intelligence platform. Listing particulars, indicative bank rates and market statistics are provided for research and convenience — always verify details with agents, banks and official sources such as NAPIC/JPPH before any transaction.
          </p>
          <div className="mt-4 flex flex-col items-start justify-between gap-3 text-xs text-white/55 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} PropertyZentra. All rights reserved.</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <Link href="/about-us" className="hover:text-white">About</Link>
              <Link href="/contact-us" className="hover:text-white">Contact</Link>
              <Link href="/blog" className="hover:text-white">Knowledge Hub</Link>
              <ConsentSettingsLink />
              <Link href="/sitemap.xml" className="hover:text-white">Sitemap</Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
