"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSignOutToHome } from "@/lib/use-signout";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import {
  LayoutDashboard,
  Building2,
  Inbox,
  CalendarClock,
  UserCog,
  UsersRound,
  BarChart3,
  Bell,
  ExternalLink,
  Menu,
  ChevronLeft,
  ChevronDown,
} from "lucide-react";

type AgentShellUser = {
  name: string;
  email: string;
  agency: string | null;
};

type Badges = {
  newEnquiries: number;
  requestedViewings: number;
  pendingListings: number;
  newLeads: number;
};

const SECTIONS: {
  title: string;
  links: { label: string; href: string; icon: typeof LayoutDashboard; badge?: keyof Badges; exact?: boolean }[];
}[] = [
  {
    title: "Overview",
    links: [{ label: "Dashboard", href: "/agent", icon: LayoutDashboard, exact: true }],
  },
  {
    title: "Listings",
    links: [
      { label: "My Listings", href: "/agent/listings", icon: Building2, badge: "pendingListings" },
      { label: "Performance", href: "/agent/performance", icon: BarChart3 },
    ],
  },
  {
    title: "Inbox",
    links: [
      { label: "Enquiries", href: "/agent/enquiries", icon: Inbox, badge: "newEnquiries" },
      { label: "Viewings", href: "/agent/appointments", icon: CalendarClock, badge: "requestedViewings" },
      { label: "Leads", href: "/agent/leads", icon: UsersRound, badge: "newLeads" },
    ],
  },
  {
    title: "Account",
    links: [{ label: "Agent Profile", href: "/agent/profile", icon: UserCog }],
  },
];

function useUnreadNotifications() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/notifications?unread=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d?.unreadCount != null) setUnread(d.unreadCount);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return unread;
}

function AgentNav({
  pathname,
  badges,
  onNavigate,
  label,
}: {
  pathname: string;
  badges: Badges;
  onNavigate?: () => void;
  label: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-col gap-1 p-3">
      {SECTIONS.map((s) => {
        const sectionActive = s.links.some((l) =>
          l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(l.href + "/")
        );
        return (
          <details key={s.title} open className="group">
            <summary
              className={cn(
                "flex cursor-pointer list-none items-center justify-between rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition-colors",
                sectionActive ? "text-bronze-dark" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {s.title}
              <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="flex flex-col gap-0.5 pt-1">
              {s.links.map((l) => {
                const active = l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(l.href + "/");
                const count = l.badge ? badges[l.badge] : 0;
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                      active ? "bg-charcoal text-white" : "text-foreground/75 hover:bg-muted"
                    )}
                  >
                    <l.icon className={cn("h-4 w-4", active && "text-bronze-light")} />
                    <span className="flex-1 truncate">{l.label}</span>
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

export function AgentShell({ user, badges, children }: { user: AgentShellUser; badges: Badges; children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const unread = useUnreadNotifications();
  const signOutHome = useSignOutToHome();

  const activeLabel =
    SECTIONS.flatMap((s) => s.links).find((l) => (l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(l.href + "/")))
      ?.label ?? "Agent Hub";

  return (
    <div className="flex min-h-screen bg-background">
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
              <p className="font-serif text-base font-semibold">RumahIQ</p>
              <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-bronze-dark">Agent Hub</p>
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={() => setCollapsed((c) => !c)} aria-label="Toggle sidebar">
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          {collapsed ? (
            <nav aria-label="Agent navigation" className="flex flex-col gap-0.5 p-2">
              {SECTIONS.flatMap((s) => s.links).map((l) => {
                const active = pathname === l.href || pathname.startsWith(l.href + "/");
                const count = l.badge ? badges[l.badge] : 0;
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    title={l.label}
                    className={cn(
                      "relative flex items-center justify-center rounded-md p-2.5 transition-colors",
                      active ? "bg-charcoal text-white" : "text-foreground/70 hover:bg-muted"
                    )}
                  >
                    <l.icon className="h-4 w-4" />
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
            <AgentNav pathname={pathname} badges={badges} label="Agent navigation" />
          )}
        </div>
        <div className="border-t p-3">
          {collapsed ? (
            <Link href="/" className="flex items-center justify-center rounded-md px-2.5 py-2 text-foreground/70 hover:bg-muted" aria-label="View site">
              <ExternalLink className="h-4 w-4" />
            </Link>
          ) : (
            <Link href="/" className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-foreground/70 hover:bg-muted">
              <ExternalLink className="h-4 w-4" /> View site
            </Link>
          )}
        </div>
      </aside>

      {/* mobile sidebar */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 overflow-y-auto p-0">
          <SheetTitle className="border-b px-4 py-3 font-serif text-base">RumahIQ Agent Hub</SheetTitle>
          <AgentNav pathname={pathname} badges={badges} onNavigate={() => setMobileOpen(false)} label="Agent navigation" />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* topbar */}
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open agent menu" onClick={() => setMobileOpen(true)}>
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="font-serif text-lg font-semibold">{activeLabel}</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="hidden items-center gap-1.5 text-muted-foreground hover:text-foreground sm:flex">
              <ExternalLink className="h-3.5 w-3.5" /> View site
            </Link>
            <Link
              href="/agent/notifications"
              className="relative rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
            >
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-bronze px-1 text-[9px] font-bold text-white">
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </Link>
            <div className="hidden h-6 w-px bg-border sm:block" />
            <div className="hidden text-right leading-tight sm:block">
              <p className="text-xs font-medium">{user.name}</p>
              <p className="text-[10px] text-muted-foreground">{user.agency || user.email}</p>
            </div>
            <button
              onClick={signOutHome}
              className="rounded-md px-2 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/5"
              aria-label="Sign out"
            >
              Sign out
            </button>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
