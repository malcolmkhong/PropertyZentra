/**
 * [INPUT]: depends on PortalSidebar, portal frame helpers, account section config and the ph-no-capture replay block class
 * [OUTPUT]: exports AccountShell, the member area frame excluded from session replay
 * [POS]: shared account route presentation; layouts load data and render this shell
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
"use client";

/**
 * Member area shell (/account): the page frame with the member menu card on the left (the shared
 * PortalSidebar) and the page on the right. Mirrors the Agent Hub shell (components/agent/agent-shell.tsx);
 * the route layout only loads the data.
 */
import { User, Heart, BookmarkCheck, Bell, LayoutDashboard, Inbox, CalendarClock, Building2, Coins, BellRing, Brain, Shield, Settings2, ShieldCheck, FileDown } from "lucide-react";
import { cn } from "@/lib/core/utils";
import { PortalSidebar, type PortalNavSection } from "@/components/shared/portal-sidebar";
import { PORTAL_CONTENT_MIN_HEIGHT, PORTAL_FRAME_ATTR, PORTAL_SIDEBAR_PLACEMENT } from "@/components/shared/portal-frame";

/** Counts on the member menu (enquiries with a new agent reply, upcoming viewings, unread notifications). */
export type AccountBadges = { enquiryReplies: number; upcomingViewings: number; unreadNotifications: number };

type AccountShellUser = { name: string; email: string; role: string; agentStatus?: string; tierBadge?: string | null };

const ROLE_PILL: Record<string, string> = { USER: "Member", AGENT: "Agent", ADMIN: "Admin" };

/** The member menu: groups, links and the count shown on each (the Agent Hub / Admin link only for those roles). */
function accountSections(role: string, agentStatus: string | undefined, badges: AccountBadges): PortalNavSection[] {
  const portal =
    role === "ADMIN"
      ? [{ label: "Admin Console", href: "/admin", icon: LayoutDashboard }]
      : role === "AGENT" && agentStatus === "APPROVED"
        ? [{ label: "Agent Hub", href: "/agent", icon: Building2 }]
        : [];
  return [
    {
      title: "Overview",
      links: [
        { label: "Account Overview", href: "/account", icon: User, exact: true },
        { label: "Calendar", href: "/account/calendar", icon: CalendarClock, count: badges.upcomingViewings, aliases: ["/account/viewings"] },
      ],
    },
    {
      title: "Saved",
      links: [
        { label: "Saved Properties", href: "/account/saved-properties", icon: Heart },
        { label: "Saved Searches", href: "/account/saved-searches", icon: BookmarkCheck },
        { label: "Saved Areas", href: "/account/saved-areas", icon: BookmarkCheck },
        { label: "Price Alerts", href: "/account/alerts", icon: BellRing },
      ],
    },
    {
      title: "Inbox",
      links: [
        { label: "My Enquiries", href: "/account/enquiries", icon: Inbox, count: badges.enquiryReplies },
        { label: "Notifications", href: "/account/notifications", icon: Bell, count: badges.unreadNotifications },
      ],
    },
    {
      title: "Account",
      links: [
        { label: "My tier", href: "/account/tier", icon: Coins },
        { label: "Credits", href: "/account/credits", icon: Coins },
        ...(role === "AGENT" && agentStatus === "APPROVED" ? [] : [{ label: agentStatus === "PENDING" ? "Agent application (pending)" : "Become an Agent", href: "/account/agent-application", icon: ShieldCheck }]),
        { label: "AI memory", href: "/account/home-search", icon: Brain },
        { label: "AI & data consent", href: "/account/consent", icon: ShieldCheck },
        { label: "My data rights", href: "/account/data-rights", icon: FileDown },
        { label: "Help & support", href: "/account/help", icon: Shield },
        { label: "Settings", href: "/account/settings", icon: Settings2 },
        ...portal,
      ],
    },
  ];
}

export function AccountShell({ user, badges, children }: { user: AccountShellUser; badges: AccountBadges; children: React.ReactNode }) {
  return (
    <div {...PORTAL_FRAME_ATTR} className="ph-no-capture mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 lg:flex-row lg:px-8">
      <PortalSidebar
        label="Account navigation"
        name={user.name}
        subtitle={user.email}
        pill={ROLE_PILL[user.role] ?? user.role}
        tierBadge={user.tierBadge ?? undefined}
        sections={accountSections(user.role, user.agentStatus, badges)}
        className={cn("flex", PORTAL_SIDEBAR_PLACEMENT)}
      />
      <div className={cn("min-w-0 flex-1", PORTAL_CONTENT_MIN_HEIGHT)}>{children}</div>
    </div>
  );
}
