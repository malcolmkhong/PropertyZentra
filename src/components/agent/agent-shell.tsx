/**
 * [INPUT]: depends on agent navigation config, portal sidebar, notifications, sign-out helper and the ph-no-capture replay block class
 * [OUTPUT]: exports AgentShell, the agent portal frame excluded from session replay, with an AI Memory account link
 * [POS]: agent route-group presentation; layouts enforce approved-agent access before rendering it
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSignOutToHome } from "@/lib/auth/client/use-signout";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { NotificationsBell } from "@/components/shared/notifications-bell";
import { cn } from "@/lib/core/utils";
import { PortalNav, PortalSidebar, activePortalLabel, type PortalNavSection } from "@/components/shared/portal-sidebar";
import { PORTAL_CONTENT_MIN_HEIGHT, PORTAL_FRAME_ATTR, PORTAL_SIDEBAR_PLACEMENT } from "@/components/shared/portal-frame";
import { LayoutDashboard, Building2, Inbox, CalendarClock, UserCog, UsersRound, BarChart3, ExternalLink, Menu, LogOut, Coins, Shield, Settings2, BookOpen, BriefcaseBusiness, BookMarked, Search, Brain } from "lucide-react";

type AgentShellUser = {
  name: string;
  email: string;
  agency: string | null;
  tierBadge?: string | null;
};

type Badges = {
  newEnquiries: number;
  requestedViewings: number;
  pendingListings: number;
  newLeads: number;
};

/** The Agent Hub menu: groups, links and the count shown on each. */
function agentSections(badges: Badges): PortalNavSection[] {
  return [
    {
      title: "Overview",
      links: [
        { label: "Dashboard", href: "/agent", icon: LayoutDashboard, exact: true },
        { label: "Calendar", href: "/agent/calendar", icon: CalendarClock, count: badges.requestedViewings, aliases: ["/agent/appointments"] },
      ],
    },
    {
      title: "Listings",
      links: [
        { label: "My Listings", href: "/agent/listings", icon: Building2, count: badges.pendingListings },
        { label: "Performance", href: "/agent/performance", icon: BarChart3 },
      ],
    },
    {
      title: "Inbox",
      links: [
        { label: "Enquiries", href: "/agent/enquiries", icon: Inbox, count: badges.newEnquiries },
        { label: "Leads", href: "/agent/leads", icon: UsersRound, count: badges.newLeads },
      ],
    },
    {
      title: "Knowledge",
      links: [
        { label: "Rules & compliance", href: "/agent/knowledge?topic=rules", icon: Shield },
        { label: "Listing guides", href: "/agent/knowledge?topic=listings", icon: Building2 },
        { label: "Leads & enquiries", href: "/agent/knowledge?topic=leads", icon: UsersRound },
        { label: "Appointments", href: "/agent/knowledge?topic=appointments", icon: CalendarClock },
        { label: "Plans & billing", href: "/agent/knowledge?topic=plans", icon: Coins },
        { label: "Search articles", href: "/agent/knowledge", icon: Search },
      ],
    },
    {
      title: "Account",
      links: [
        { label: "Agent Profile", href: "/agent/profile", icon: UserCog },
        { label: "AI Memory", href: "/agent/memory", icon: Brain },
        { label: "My tier", href: "/agent/tier", icon: Coins },
        { label: "Help & support", href: "/agent/help", icon: Shield },
        { label: "Settings", href: "/agent/settings", icon: Settings2 },
      ],
    },
  ];
}

export function AgentShell({ user, badges, children }: { user: AgentShellUser; badges: Badges; children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const signOutHome = useSignOutToHome();
  const sections = agentSections(badges);
  const activeLabel = activePortalLabel(sections, pathname, "Agent Hub");

  // same frame as the member area (/account): a centred 1280 px page with the menu as a card on the left
  return (
    <div className="ph-no-capture min-h-screen bg-background">
      <div {...PORTAL_FRAME_ATTR} className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 lg:flex-row lg:px-8">
        <PortalSidebar
          label="Agent navigation"
          name={user.name}
          subtitle={user.agency || user.email}
          pill="Agent Hub"
          tierBadge={user.tierBadge ?? undefined}
          sections={sections}
          bellHref="/agent/notifications"
          showViewSite
          className={cn("hidden lg:flex", PORTAL_SIDEBAR_PLACEMENT)}
        />

        {/* phone / tablet menu */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-72 overflow-y-auto p-0">
            <SheetTitle className="border-b px-4 py-3 font-serif text-base">PropertyZentra Agent Hub</SheetTitle>
            <PortalNav sections={sections} label="Agent navigation" onNavigate={() => setMobileOpen(false)} />
            <div className="flex flex-col gap-0.5 border-t p-3">
              <Link href="/" onClick={() => setMobileOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-foreground/70 hover:bg-muted">
                <ExternalLink className="h-4 w-4" /> View site
              </Link>
              <button onClick={signOutHome} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-destructive hover:bg-destructive/5">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          </SheetContent>
        </Sheet>

        <div className={cn("flex min-w-0 flex-1 flex-col gap-4", PORTAL_CONTENT_MIN_HEIGHT)}>
          {/* page title row (the menu button and bell only on phones / tablets, where the menu card is hidden) */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open agent menu" onClick={() => setMobileOpen(true)}>
                <Menu className="h-5 w-5" />
              </Button>
              <h1 className="font-serif text-2xl font-semibold tracking-tight">{activeLabel}</h1>
            </div>
            <div className="lg:hidden">
              <NotificationsBell href="/agent/notifications" />
            </div>
          </div>
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      </div>
    </div>
  );
}
