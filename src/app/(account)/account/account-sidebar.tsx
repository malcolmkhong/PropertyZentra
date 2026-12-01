"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSignOutToHome } from "@/lib/use-signout";
import { User, Heart, BookmarkCheck, Bell, LogOut, LayoutDashboard, Inbox, CalendarClock, Building2, Coins } from "lucide-react";
import { cn } from "@/lib/utils";

const LINKS = [
  { label: "Account Overview", href: "/account", icon: User, exact: true },
  { label: "Saved Properties", href: "/account/saved-properties", icon: Heart },
  { label: "Saved Searches", href: "/account/saved-searches", icon: BookmarkCheck },
  { label: "Price Alerts", href: "/account/alerts", icon: Bell },
  { label: "My Enquiries", href: "/account/enquiries", icon: Inbox },
  { label: "Viewing Requests", href: "/account/viewings", icon: CalendarClock },
  { label: "Notifications", href: "/account/notifications", icon: Bell },
  { label: "AI Credits", href: "/account/credits", icon: Coins },
];

export function AccountSidebar({ name, email, role, agentStatus }: { name: string; email: string; role: string; agentStatus?: string }) {
  const pathname = usePathname();
  const signOutHome = useSignOutToHome();
  return (
    <div className="rounded-lg border bg-card shadow-sm">
      <div className="border-b p-4">
        <p className="font-serif text-base font-semibold">{name}</p>
        <p className="text-xs text-muted-foreground">{email}</p>
        <span className="mt-2 inline-block rounded-full bg-bronze-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-bronze-dark">
          {role}
        </span>
      </div>
      <nav aria-label="Account navigation" className="flex flex-col p-2 lg:sticky lg:top-32">
        {LINKS.map((l) => {
          const active = l.exact ? pathname === l.href : pathname === l.href || pathname.startsWith(l.href + "/");
          return (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition-colors",
                active ? "bg-accent text-accent-foreground" : "text-foreground/75 hover:bg-muted"
              )}
            >
              <l.icon className="h-4 w-4" /> {l.label}
            </Link>
          );
        })}
        {role === "ADMIN" && (
          <Link href="/admin" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-bronze-dark hover:bg-bronze-50">
            <LayoutDashboard className="h-4 w-4" /> Admin Console
          </Link>
        )}
        {role === "AGENT" && agentStatus === "APPROVED" && (
          <Link href="/agent" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-bronze-dark hover:bg-bronze-50">
            <Building2 className="h-4 w-4" /> Agent Hub
          </Link>
        )}
        <button
          onClick={signOutHome}
          className="mt-1 flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/5"
        >
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </nav>
    </div>
  );
}
