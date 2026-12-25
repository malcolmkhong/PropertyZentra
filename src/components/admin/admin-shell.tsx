/**
 * [INPUT]: depends on admin navigation config, notifications, sign-out helper and the ph-no-capture replay block class
 * [OUTPUT]: exports AdminShell, the admin console frame excluded from session replay
 * [POS]: admin route-group presentation; layouts enforce ADMIN access before rendering it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSignOutToHome } from "@/lib/auth/client/use-signout";
import { cn } from "@/lib/core/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { NotificationsBell } from "@/components/shared/notifications-bell";
import { AiIncidentBanner } from "./ai-incident-banner";
import {
  LayoutDashboard, Building2, Landmark, MapPin, ReceiptText, BarChart3, FileText, Newspaper,
  Bot, Database, Workflow, ClipboardCheck, ScrollText, Settings, ExternalLink, Menu, ChevronLeft,
  ChevronDown, Users, UserCheck, Inbox, ShieldCheck, KeyRound, Sparkles, Coins, MessagesSquare, Archive, Plug, UserX,
} from "lucide-react";

type AdminBadges = {
  pendingListings: number;
  pendingAgents: number;
  newEnquiries: number;
  pendingApprovals: number;
  aiErrors: number;
};
type NavLink = { label: string; href: string; icon: typeof LayoutDashboard; badge?: keyof AdminBadges; exact?: boolean };

const NAV_SECTIONS: { title: string; links: NavLink[] }[] = [
  {
    title: "Overview",
    links: [{ label: "Dashboard", href: "/admin", icon: LayoutDashboard, exact: true }],
  },
  {
    title: "Listings",
    links: [
      { label: "Properties", href: "/admin/properties", icon: Building2, badge: "pendingListings" },
      { label: "Projects", href: "/admin/projects", icon: Landmark },
      { label: "Areas", href: "/admin/areas", icon: MapPin },
    ],
  },
  {
    title: "Data",
    links: [
      { label: "Transactions", href: "/admin/transactions", icon: ReceiptText },
      { label: "Market Data", href: "/admin/market-data", icon: BarChart3 },
    ],
  },
  {
    title: "People",
    links: [
      { label: "Users", href: "/admin/users", icon: Users },
      { label: "Agents", href: "/admin/agents", icon: UserCheck, badge: "pendingAgents" },
    ],
  },
  {
    title: "Inbox",
    links: [{ label: "Enquiries", href: "/admin/enquiries", icon: Inbox, badge: "newEnquiries" }],
  },
  {
    title: "Content",
    links: [
      { label: "Blog", href: "/admin/blog", icon: FileText },
      { label: "News", href: "/admin/news", icon: Newspaper },
    ],
  },
  {
    title: "AI & Automation",
    links: [
      { label: "AI Overview", href: "/admin/ai", icon: Sparkles, badge: "aiErrors" },
      { label: "AI Providers", href: "/admin/ai/providers", icon: Plug },
      { label: "AI Models", href: "/admin/ai/models", icon: Bot },
      { label: "Memory Governance", href: "/admin/data/memory", icon: Database },
      { label: "Knowledge Base", href: "/admin/data/knowledge", icon: Database },
      { label: "Chat Summaries", href: "/admin/data/summaries", icon: Database },
      { label: "Chat Archives", href: "/admin/data/archive", icon: Archive },
      { label: "Consent Audit", href: "/admin/data/consent", icon: ShieldCheck },
      { label: "Deletion Requests", href: "/admin/data/deletion-requests", icon: UserX },
      { label: "Access Audit", href: "/admin/data/access-audit", icon: ShieldCheck },
      { label: "Datasets", href: "/admin/data/datasets", icon: Database },
      { label: "Owner Analytics", href: "/admin/data/analytics", icon: BarChart3 },
      { label: "AI Cost", href: "/admin/data/cost", icon: Coins },
      { label: "Copilot", href: "/admin/copilots", icon: Bot },
      { label: "Assistants", href: "/admin/assistants", icon: MessagesSquare },
      { label: "Research Sources", href: "/admin/sources", icon: Database },
      { label: "Workflows", href: "/admin/workflows", icon: Workflow },
      { label: "Approval Center", href: "/admin/approvals", icon: ClipboardCheck, badge: "pendingApprovals" },
    ],
  },
  {
    title: "System",
    links: [
      { label: "Credits & Billing", href: "/admin/credits", icon: Coins },
      { label: "API Keys", href: "/admin/api-keys", icon: KeyRound },
      { label: "System Logs", href: "/admin/logs", icon: ScrollText },
      { label: "Permissions", href: "/admin/permissions", icon: ShieldCheck },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

const ALL_NAV_LINKS = NAV_SECTIONS.flatMap((section) => section.links);

/** Whether `link` points at the current page (`exact` links match only their own path, others also their sub-pages). */
function isLinkActive(link: NavLink, pathname: string): boolean {
  return link.exact ? pathname === link.href : pathname === link.href || pathname.startsWith(link.href + "/");
}

function AdminNav({
  pathname,
  badges,
  onNavigate,
}: {
  pathname: string;
  badges: AdminBadges;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Admin navigation" className="flex flex-col gap-1 p-3">
      {NAV_SECTIONS.map((section) => {
        const sectionActive = section.links.some((link) => isLinkActive(link, pathname));
        return (
          <details key={section.title} open className="group">
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center justify-between rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition-colors",
                sectionActive ? "text-bronze-dark" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {section.title}
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-0.5 pt-1">
              {section.links.map((link) => {
                const active = isLinkActive(link, pathname);
                const count = link.badge ? badges[link.badge] : 0;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active ? "bg-charcoal text-white" : "text-foreground/75 hover:bg-muted"
                    )}
                  >
                    <link.icon className={cn("h-4 w-4", active && "text-bronze-light")} />
                    <span className="flex-1 truncate">{link.label}</span>
                    {count > 0 && (
                      <span
                        className={cn(
                          "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                          active ? "bg-bronze text-charcoal" : "bg-bronze-100 text-bronze-dark"
                        )}
                      >
                        {count > 99 ? "99+" : count}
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

export function AdminShell({
  user,
  badges,
  children,
}: {
  user: { name: string; email: string };
  badges: AdminBadges;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const signOutToHome = useSignOutToHome();

  const activeLabel = ALL_NAV_LINKS.find((link) => isLinkActive(link, pathname))?.label ?? "Admin";

  return (
    <div className="ph-no-capture flex min-h-screen bg-background">
      {/* desktop sidebar */}
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col border-r bg-card lg:flex",
          collapsed ? "w-[68px]" : "w-60"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b px-3">
          {!collapsed && (
            <div className="leading-none">
              <p className="font-serif text-base font-semibold">PropertyZentra</p>
              <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-bronze-dark">Admin Console</p>
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={() => setCollapsed((wasCollapsed) => !wasCollapsed)} aria-label="Toggle sidebar">
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {collapsed ? (
            <nav aria-label="Admin navigation" className="flex flex-col gap-0.5 p-2">
              {ALL_NAV_LINKS.map((link) => {
                const active = isLinkActive(link, pathname);
                const count = link.badge ? badges[link.badge] : 0;
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    title={link.label}
                    className={cn(
                      "relative flex items-center justify-center rounded-md p-2.5 transition-colors",
                      active ? "bg-charcoal text-white" : "text-foreground/70 hover:bg-muted"
                    )}
                  >
                    <link.icon className="h-4 w-4" />
                    {count > 0 && (
                      <span className="absolute right-1 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-bronze px-1 text-[9px] font-bold text-white">
                        {count > 9 ? "9+" : count}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          ) : (
            <AdminNav pathname={pathname} badges={badges} />
          )}
        </div>
        <div className="border-t p-3">
          <Link href="/" className={cn("flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-foreground/70 hover:bg-muted", collapsed && "justify-center px-0")}>
            <ExternalLink className="h-4 w-4" /> {!collapsed && "View site"}
          </Link>
        </div>
      </aside>

      {/* mobile sidebar */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 overflow-y-auto p-0">
          <SheetTitle className="border-b px-4 py-3 font-serif text-base">PropertyZentra Admin</SheetTitle>
          <AdminNav pathname={pathname} badges={badges} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* topbar */}
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open admin menu" onClick={() => setMobileOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="font-serif text-lg font-semibold">{activeLabel}</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="hidden items-center gap-1.5 text-muted-foreground hover:text-foreground sm:flex">
              <ExternalLink className="h-3.5 w-3.5" /> View site
            </Link>
            <Link
              href="/admin/enquiries"
              className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Open enquiry inbox"
            >
              <Inbox className="h-4 w-4" />
              {badges.newEnquiries > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-bronze px-1 text-[9px] font-bold text-white">
                  {badges.newEnquiries > 9 ? "9+" : badges.newEnquiries}
                </span>
              )}
            </Link>
            <NotificationsBell href="/admin/notifications" />
            <div className="hidden h-6 w-px bg-border sm:block" />
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-xs font-medium">{user.name}</p>
              <p className="text-[10px] text-muted-foreground">{user.email}</p>
            </div>
            <button
              onClick={signOutToHome}
              className="rounded-md px-2 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/5"
              aria-label="Sign out"
            >
              Sign out
            </button>
          </div>
        </header>
        {/* red, on every admin page while the AI assistant is down (G14) */}
        <AiIncidentBanner />
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
