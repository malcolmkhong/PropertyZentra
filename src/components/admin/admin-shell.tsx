"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  LayoutDashboard, Building2, Landmark, MapPin, ReceiptText, BarChart3, FileText, Newspaper,
  Bot, Database, Workflow, ClipboardCheck, ScrollText, Settings, ExternalLink, Menu, ChevronLeft,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";

const NAV_SECTIONS: { title: string; links: { label: string; href: string; icon: typeof LayoutDashboard; exact?: boolean }[] }[] = [
  {
    title: "Overview",
    links: [{ label: "Dashboard", href: "/admin", icon: LayoutDashboard, exact: true }],
  },
  {
    title: "Listings",
    links: [
      { label: "Properties", href: "/admin/properties", icon: Building2 },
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
    title: "Content",
    links: [
      { label: "Blog", href: "/admin/blog", icon: FileText },
      { label: "News", href: "/admin/news", icon: Newspaper },
    ],
  },
  {
    title: "AI & Automation",
    links: [
      { label: "AI Agents", href: "/admin/ai-agents", icon: Bot },
      { label: "Research Sources", href: "/admin/sources", icon: Database },
      { label: "Workflows", href: "/admin/workflows", icon: Workflow },
      { label: "Approval Center", href: "/admin/approvals", icon: ClipboardCheck },
    ],
  },
  {
    title: "System",
    links: [
      { label: "System Logs", href: "/admin/logs", icon: ScrollText },
      { label: "Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

function SidebarNav({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin navigation" className="flex flex-col gap-4 p-3">
      {NAV_SECTIONS.map((s) => (
        <div key={s.title}>
          <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{s.title}</p>
          <div className="flex flex-col gap-0.5">
            {s.links.map((l) => {
              const active = l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(l.href + "/");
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
                  <l.icon className={cn("h-4 w-4", active && "text-bronze-light")} /> {l.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function AdminShell({ user, children }: { user: { name: string; email: string }; children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeLabel =
    NAV_SECTIONS.flatMap((s) => s.links).find((l) => (l.exact ? pathname === l.href : pathname.startsWith(l.href)))?.label ?? "Admin";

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
              <p className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.18em] text-bronze-dark">Admin Console</p>
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={() => setCollapsed((c) => !c)} aria-label="Toggle sidebar">
            <ChevronLeft className={cn("h-4 w-4 transition-transform", collapsed && "rotate-180")} />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto scrollbar-thin">
          <SidebarNav pathname={pathname} />
        </div>
        <div className="border-t p-3">
          <Link href="/" className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-foreground/70 hover:bg-muted">
            <ExternalLink className="h-4 w-4" /> {!collapsed && "View site"}
          </Link>
        </div>
      </aside>

      {/* mobile sidebar */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetTrigger asChild className="lg:hidden">
          <Button variant="outline" size="icon" className="m-2 lg:hidden" aria-label="Open admin menu">
            <Menu className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-72 overflow-y-auto p-0">
          <SheetTitle className="border-b px-4 py-3 font-serif text-base">RumahIQ Admin</SheetTitle>
          <SidebarNav pathname={pathname} onNavigate={() => setMobileOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* topbar */}
        <header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="lg:hidden"><Menu className="hidden" /></span>
            <h1 className="font-serif text-lg font-semibold">{activeLabel}</h1>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <Link href="/" className="hidden items-center gap-1.5 text-muted-foreground hover:text-foreground sm:flex">
              <ExternalLink className="h-3.5 w-3.5" /> View site
            </Link>
            <div className="hidden h-6 w-px bg-border sm:block" />
            <div className="text-right leading-tight">
              <p className="text-xs font-medium">{user.name}</p>
              <p className="text-[10px] text-muted-foreground">{user.email}</p>
            </div>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-bronze-50 font-serif text-sm font-semibold text-bronze-dark">
              {user.name.charAt(0)}
            </span>
          </div>
        </header>
        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
