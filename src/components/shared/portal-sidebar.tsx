"use client";

/**
 * The side menu card shared by the member area (/account) and the Agent Hub (/agent): the person
 * (name, subtitle, pill, optional notifications bell), link groups under small headings that fold,
 * counts on links, and View site / Sign out at the bottom. On desktop the arrow shrinks the card to
 * a strip of icons. PortalNav (the link groups alone) is also used inside the Agent Hub phone menu.
 */
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronLeft, ExternalLink, LogOut, type LucideIcon } from "lucide-react";
import { useSignOutToHome } from "@/lib/auth/client/use-signout";
import { cn } from "@/lib/core/utils";
import { Button } from "@/components/ui/button";
import { NotificationsBell } from "@/components/shared/notifications-bell";

export type PortalNavLink = { label: string; href: string; icon: LucideIcon; exact?: boolean; count?: number; aliases?: string[] };
export type PortalNavSection = { title: string; links: PortalNavLink[] };

/** A link is active on its own page and (unless `exact`) on every page below it. */
export function isPortalLinkActive(link: { href: string; exact?: boolean; aliases?: string[] }, pathname: string): boolean {
  const matches = (href: string) => link.exact ? pathname === href : pathname === href || pathname.startsWith(href + "/");
  return matches(link.href) || (link.aliases ?? []).some(matches);
}

/** The label of the link that is active on this page (for a page title), or `fallback`. */
export function activePortalLabel(sections: PortalNavSection[], pathname: string, fallback: string): string {
  return sections.flatMap((section) => section.links).find((link) => isPortalLinkActive(link, pathname))?.label ?? fallback;
}

const countText = (count: number, max: number) => (count > max ? `${max}+` : String(count));

/** The link groups: a heading per group (click folds it), the active link highlighted, counts on the right. */
export function PortalNav({ sections, label, onNavigate }: { sections: PortalNavSection[]; label: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex flex-col gap-1 p-3">
      {sections.map((section) => {
        const sectionActive = section.links.some((link) => isPortalLinkActive(link, pathname));
        return (
          <details key={section.title} open className="group">
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center justify-between rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition-colors",
                sectionActive ? "text-bronze-dark" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {section.title}
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-0.5 pt-1">
              {section.links.map((link) => {
                const active = isPortalLinkActive(link, pathname);
                const count = link.count ?? 0;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active ? "bg-charcoal text-white" : "text-foreground/75 hover:bg-muted",
                    )}
                  >
                    <link.icon className={cn("h-4 w-4", active && "text-bronze-light")} />
                    <span className="flex-1 truncate">{link.label}</span>
                    {count > 0 && (
                      <span
                        className={cn(
                          "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                          active ? "bg-bronze text-charcoal" : "bg-bronze-100 text-bronze-dark",
                        )}
                      >
                        {countText(count, 99)}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </details>
        );
      })}
    </nav>
  );
}

/** The links as icons only (the folded card). */
function PortalIconNav({ sections, label }: { sections: PortalNavSection[]; label: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex flex-col gap-0.5 p-2">
      {sections.flatMap((section) => section.links).map((link) => {
        const active = isPortalLinkActive(link, pathname);
        const count = link.count ?? 0;
        return (
          <Link
            key={link.href}
            href={link.href}
            title={link.label}
            aria-label={link.label}
            aria-current={active ? "page" : undefined}
            className={cn("relative flex items-center justify-center rounded-md p-2.5 transition-colors", active ? "bg-charcoal text-white" : "text-foreground/70 hover:bg-muted")}
          >
            <link.icon className="h-4 w-4" />
            {count > 0 && (
              <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-bronze px-1 text-[9px] font-bold text-white">
                {countText(count, 9)}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export type PortalSidebarProps = {
  /** accessible name of the navigation ("Account navigation") */
  label: string;
  name: string;
  subtitle: string;
  /** small pill under the subtitle ("Agent Hub", "Member") */
  pill: string;
  /** optional tier badge from Tier Management (e.g. Basic / Pro / Advanced) */
  tierBadge?: string;
  sections: PortalNavSection[];
  /** notifications page for the bell in the card header (no bell when absent) */
  bellHref?: string;
  /** a "View site" link above Sign out */
  showViewSite?: boolean;
  /** placement classes from the layout (visibility + PORTAL_SIDEBAR_PLACEMENT from portal-frame.ts) */
  className?: string;
};

export function PortalSidebar({ label, name, subtitle, pill, tierBadge, sections, bellHref, showViewSite = false, className }: PortalSidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const signOutHome = useSignOutToHome();
  const footerItem = (extra: string) => cn("flex items-center rounded-md py-2 text-sm font-medium", collapsed ? "justify-center px-2.5" : "gap-2 px-2.5", extra);

  return (
    <aside className={cn("w-full shrink-0 flex-col self-start rounded-lg border bg-card shadow-sm", collapsed ? "lg:w-[68px]" : "lg:w-64", className)}>
      <div className={cn("flex items-start border-b", collapsed ? "flex-col items-center gap-2 p-2" : "justify-between gap-2 p-4")}>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate font-serif text-base font-semibold">{name}</p>
            <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
            <span className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-block rounded-full bg-bronze-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">{pill}</span>
              {tierBadge && (
                <span className="inline-block rounded-full border border-bronze-light bg-surface px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">
                  {tierBadge}
                </span>
              )}
            </span>
          </div>
        )}
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          {bellHref && <NotificationsBell href={bellHref} />}
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex"
            onClick={() => setCollapsed((wasCollapsed) => !wasCollapsed)}
            aria-label={collapsed ? "Show menu labels" : "Shrink menu to icons"}
            aria-expanded={!collapsed}
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
          </Button>
        </div>
      </div>
      {/* the links scroll inside the card when it is taller than the window; header and Sign out stay put */}
      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
        {collapsed ? <PortalIconNav sections={sections} label={label} /> : <PortalNav sections={sections} label={label} />}
      </div>
      <div className="flex flex-col gap-0.5 border-t p-2">
        {showViewSite && (
          <Link href="/" className={footerItem("text-foreground/70 hover:bg-muted")} aria-label={collapsed ? "View site" : undefined}>
            <ExternalLink className="h-4 w-4" /> {!collapsed && "View site"}
          </Link>
        )}
        <button type="button" onClick={signOutHome} className={footerItem("text-destructive hover:bg-destructive/5")} aria-label="Sign out">
          <LogOut className="h-4 w-4" /> {!collapsed && "Sign out"}
        </button>
      </div>
    </aside>
  );
}
