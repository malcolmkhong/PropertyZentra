import Link from "next/link";
import { Logo } from "./logo";
import { POPULAR_AREA_LINKS, MAIN_NAV } from "./nav-config";
import { Phone, Mail, MapPin } from "lucide-react";

export function SiteFooter() {
  const uniquePlatform = [
    { label: "Buy Property", href: "/properties" },
    { label: "Explore Areas", href: "/areas" },
    { label: "Projects", href: "/projects" },
    { label: "Compare Properties", href: "/compare" },
  ];
  const intelligenceLinks = [
    { label: "Market Intelligence", href: "/market-intelligence" },
    { label: "Home Loan", href: "/home-loan" },
    { label: "Banking Comparison", href: "/banking" },
    { label: "Investment Tools", href: "/investment" },
  ];
  const contentLinks = [
    { label: "Property News", href: "/news" },
    { label: "Blog & Knowledge Hub", href: "/blog" },
    { label: "About Us", href: "/about-us" },
    { label: "Contact Us", href: "/contact-us" },
  ];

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
              <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5 text-bronze-light" /> hello@rumahiq.my</p>
              <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bronze-light" /> Level 20, Menara Ativo, Jalan Kia Peng, 50450 Kuala Lumpur</p>
            </div>
          </div>

          <nav aria-label="Platform" className="text-sm">
            <h3 className="font-serif text-sm font-semibold uppercase tracking-wider text-bronze-light">Platform</h3>
            <ul className="mt-4 space-y-2.5">
              {uniquePlatform.map((l) => (
                <li key={l.href}><Link href={l.href} className="text-white/65 transition-colors hover:text-white">{l.label}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Intelligence" className="text-sm">
            <h3 className="font-serif text-sm font-semibold uppercase tracking-wider text-bronze-light">Intelligence</h3>
            <ul className="mt-4 space-y-2.5">
              {intelligenceLinks.map((l) => (
                <li key={l.href}><Link href={l.href} className="text-white/65 transition-colors hover:text-white">{l.label}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Content" className="text-sm">
            <h3 className="font-serif text-sm font-semibold uppercase tracking-wider text-bronze-light">Content</h3>
            <ul className="mt-4 space-y-2.5">
              {contentLinks.map((l) => (
                <li key={l.href}><Link href={l.href} className="text-white/65 transition-colors hover:text-white">{l.label}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Popular areas" className="text-sm">
            <h3 className="font-serif text-sm font-semibold uppercase tracking-wider text-bronze-light">Popular Areas</h3>
            <ul className="mt-4 space-y-2.5">
              {POPULAR_AREA_LINKS.map((l) => (
                <li key={l.href}><Link href={l.href} className="text-white/65 transition-colors hover:text-white">{l.label}</Link></li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 border-t border-white/10 pt-6">
          <p className="text-xs leading-relaxed text-white/45">
            RumahIQ is an independent property intelligence platform. Listing particulars, indicative bank rates and market statistics are provided for research and convenience — always verify details with agents, banks and official sources such as NAPIC/JPPH before any transaction.
          </p>
          <div className="mt-4 flex flex-col items-start justify-between gap-3 text-xs text-white/55 sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} RumahIQ. All rights reserved.</p>
            <div className="flex flex-wrap gap-x-5 gap-y-1">
              <Link href="/about-us" className="hover:text-white">About</Link>
              <Link href="/contact-us" className="hover:text-white">Contact</Link>
              <Link href="/blog" className="hover:text-white">Knowledge Hub</Link>
              <Link href="/sitemap.xml" className="hover:text-white">Sitemap</Link>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
