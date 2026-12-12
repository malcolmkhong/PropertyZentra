"use client";

/** Desktop navigation bar with hover dropdown panels. */
import Link from "next/link";
import { NAV_GROUPS, NAV_FLAT_LINKS, type NavGroup } from "@/components/layout/nav-config";
import { NavigationMenu, NavigationMenuContent, NavigationMenuItem, NavigationMenuLink, NavigationMenuList, NavigationMenuTrigger } from "@/components/ui/navigation-menu";
import { ArrowRight, MapPin } from "lucide-react";
import { cn } from "@/lib/core/utils";

/* ------------------------------------------------------------------ */
/* Shared trigger / link styles                                        */
/* ------------------------------------------------------------------ */
const navTriggerCls =
  "relative h-9 rounded-md bg-transparent px-3 text-[13px] font-medium text-foreground/75 hover:bg-muted hover:text-foreground data-[state=open]:bg-muted data-[state=open]:text-foreground data-[state=open]:hover:bg-muted focus:bg-transparent focus-visible:ring-0 after:absolute after:inset-x-0 after:top-full after:h-2 after:content-['']";

const navTriggerActiveCls =
  "bg-accent text-accent-foreground hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-accent-foreground";

const navLinkCls =
  "flex-row h-9 w-max items-center rounded-md bg-transparent px-3 text-[13px] font-medium text-foreground/75 hover:bg-muted hover:text-foreground focus:bg-transparent focus-visible:ring-0";

const navLinkActiveCls = "bg-accent text-accent-foreground hover:bg-accent";

/* ------------------------------------------------------------------ */
/* Dropdown panel content                                              */
/* ------------------------------------------------------------------ */
function GroupPanel({ group }: { group: NavGroup }) {
  return (
    <NavigationMenuContent className={cn("p-3", group.width)}>
      <NavigationMenuLink asChild>
        <Link
          href={group.overview.href}
          className="group/ov flex flex-row items-center gap-3 rounded-md border border-bronze/20 bg-bronze-50/70 p-2.5 text-sm transition-colors hover:bg-bronze-50 focus-visible:ring-0"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bronze/15 text-bronze-dark">
            <group.overview.icon className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold leading-none text-foreground">
              {group.overview.label}
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              {group.overview.description}
            </span>
          </span>
          <ArrowRight
            className="size-4 shrink-0 text-bronze transition-transform duration-200 group-hover/ov:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </NavigationMenuLink>

      {group.links.length > 0 && (
        <ul className="mt-1.5 space-y-0.5">
          {group.links.map((link) => (
            <li key={link.href}>
              <NavigationMenuLink asChild>
                <Link
                  href={link.href}
                  className="group/row flex flex-row items-center gap-3 rounded-md p-2 text-sm hover:bg-muted focus-visible:ring-0"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground transition-colors group-hover/row:bg-bronze-50 group-hover/row:text-bronze-dark">
                    <link.icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium leading-none text-foreground">
                      {link.label}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {link.description}
                    </span>
                  </span>
                </Link>
              </NavigationMenuLink>
            </li>
          ))}
        </ul>
      )}

      {group.quickLinks && (
        <div className="mt-2 border-t border-border/60 pt-2.5">
          <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
            Popular areas
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1">
            {group.quickLinks.map((quickLink) => (
              <NavigationMenuLink key={quickLink.href} asChild>
                <Link
                  href={quickLink.href}
                  className="flex flex-row items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-foreground/80 hover:bg-muted hover:text-foreground focus-visible:ring-0"
                >
                  <MapPin className="size-3.5 shrink-0 text-bronze" aria-hidden="true" />
                  {quickLink.label}
                </Link>
              </NavigationMenuLink>
            ))}
          </div>
        </div>
      )}
    </NavigationMenuContent>
  );
}

/** Desktop navigation — Home, hover dropdowns per nav group, then the flat links. */
export function DesktopNav({ isActive }: { isActive: (prefix: string) => boolean }) {
  const isGroupActive = (group: NavGroup) => group.match.some((p) => isActive(p));
  return (
    <NavigationMenu
      viewport={false}
      delayDuration={100}
      skipDelayDuration={200}
      className="hidden lg:flex flex-1 justify-start"
      aria-label="Main navigation"
    >
      <NavigationMenuList className="justify-start gap-0.5">
        <NavigationMenuItem>
          <NavigationMenuLink
            asChild
            className={cn(navLinkCls, isActive("/") && navLinkActiveCls)}
          >
            <Link href="/">Home</Link>
          </NavigationMenuLink>
        </NavigationMenuItem>

        {NAV_GROUPS.map((group) => (
          <NavigationMenuItem key={group.label}>
            <NavigationMenuTrigger
              className={cn(navTriggerCls, isGroupActive(group) && navTriggerActiveCls)}
            >
              {group.label}
            </NavigationMenuTrigger>
            <GroupPanel group={group} />
          </NavigationMenuItem>
        ))}

        {/* flat single-destination links (after "Company") */}
        {NAV_FLAT_LINKS.map((link) => (
          <NavigationMenuItem key={link.href}>
            <NavigationMenuLink
              asChild
              className={cn(navLinkCls, isActive(link.href) && navLinkActiveCls)}
            >
              <Link href={link.href}>{link.label}</Link>
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}
