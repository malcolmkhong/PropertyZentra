"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { NAV_GROUPS, NAV_FLAT_LINKS, type NavGroup } from "./nav-config";
import { Logo } from "./logo";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  NavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
} from "@/components/ui/navigation-menu";
import { Badge } from "@/components/ui/badge";
import {
  ArrowRight,
  Building2,
  ChevronDown,
  Heart,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  BookmarkCheck,
  Search,
  User as UserIcon,
  Bell,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSignOutToHome } from "@/lib/use-signout";
import { LOGIN_METHODS } from "@/lib/permissions";

/* ------------------------------------------------------------------ */
/* Hover-open dropdown hook (grace period so pointer can travel)      */
/* ------------------------------------------------------------------ */
function useHoverDropdown(closeDelay = 150) {
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const enter = useCallback(() => {
    clearTimer();
    setOpen(true);
  }, [clearTimer]);

  const leave = useCallback(() => {
    clearTimer();
    closeTimer.current = setTimeout(() => setOpen(false), closeDelay);
  }, [clearTimer, closeDelay]);

  useEffect(() => clearTimer, [clearTimer]);

  return { open, setOpen, enter, leave };
}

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
            {group.quickLinks.map((q) => (
              <NavigationMenuLink key={q.href} asChild>
                <Link
                  href={q.href}
                  className="flex flex-row items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium text-foreground/80 hover:bg-muted hover:text-foreground focus-visible:ring-0"
                >
                  <MapPin className="size-3.5 shrink-0 text-bronze" aria-hidden="true" />
                  {q.label}
                </Link>
              </NavigationMenuLink>
            ))}
          </div>
        </div>
      )}
    </NavigationMenuContent>
  );
}

/* ------------------------------------------------------------------ */
/* Account hover dropdown                                              */
/* ------------------------------------------------------------------ */
function AccountMenu({
  name,
  email,
  isAdmin,
  isAgent,
}: {
  name?: string | null;
  email?: string | null;
  isAdmin: boolean;
  isAgent: boolean;
}) {
  const { open, setOpen, enter, leave } = useHoverDropdown();
  const signOutHome = useSignOutToHome();
  const initials = (name ?? "U")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <div className="flex" onMouseEnter={enter} onMouseLeave={leave}>
        <DropdownMenuTrigger asChild>
          <button
            className="flex h-9 items-center gap-1.5 rounded-md px-1.5 transition-colors hover:bg-muted"
            aria-label="Open account menu"
          >
            <Avatar className="size-7">
              <AvatarFallback className="bg-charcoal text-[10px] font-semibold text-white">
                {initials}
              </AvatarFallback>
            </Avatar>
            <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
      </div>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-56"
        onMouseEnter={enter}
        onMouseLeave={leave}
      >
        <DropdownMenuLabel>
          <div className="text-sm font-medium">{name}</div>
          <div className="text-xs font-normal text-muted-foreground">{email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/account"><UserIcon className="mr-2 h-4 w-4" /> Account Overview</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/saved-properties"><Heart className="mr-2 h-4 w-4" /> Saved Properties</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/saved-searches"><BookmarkCheck className="mr-2 h-4 w-4" /> Saved Searches</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/account/alerts"><Bell className="mr-2 h-4 w-4" /> Price Alerts</Link>
        </DropdownMenuItem>
        {isAdmin && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/admin" className="font-medium text-bronze-dark">
                <LayoutDashboard className="mr-2 h-4 w-4" /> Admin Console
              </Link>
            </DropdownMenuItem>
          </>
        )}
        {isAgent && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/agent" className="font-medium text-bronze-dark">
                <Building2 className="mr-2 h-4 w-4" /> Agent Hub
              </Link>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOutHome}>
          <LogOut className="mr-2 h-4 w-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */
/* Guest login-method dropdown (User / Agent / Admin)                  */
/* ------------------------------------------------------------------ */
const LOGIN_ICONS = { user: UserIcon, agent: Building2, admin: LayoutDashboard } as const;

function LoginMethodsMenu() {
  const { open, setOpen, enter, leave } = useHoverDropdown();

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <div className="flex" onMouseEnter={enter} onMouseLeave={leave}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-9 gap-1 px-3 text-[13px]"
            aria-label="Sign in — choose a portal"
          >
            Sign in
            <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </div>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-72 p-1.5"
        onMouseEnter={enter}
        onMouseLeave={leave}
      >
        <DropdownMenuLabel className="px-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
          Choose login method
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {LOGIN_METHODS.map((m) => {
          const Icon = LOGIN_ICONS[m.key];
          return (
            <DropdownMenuItem asChild key={m.key} className="cursor-pointer rounded-md p-2.5">
              <Link href={`/login?portal=${m.key}`} className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
                  <Icon className="h-4 w-4 text-bronze" aria-hidden="true" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-sm font-medium">{m.label}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {m.description}
                  </span>
                </span>
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */
export function SiteHeader() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [mobileOpen, setMobileOpen] = useState(false);
  const signOutHome = useSignOutToHome();
  const user = session?.user;
  const isAdmin = user?.role === "ADMIN";
  const isAgent = user?.role === "AGENT";

  const isActive = (prefix: string) =>
    prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(prefix + "/");

  const isGroupActive = (group: NavGroup) => group.match.some((p) => isActive(p));

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/90">
      {/* single compact bar */}
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 lg:px-8">
        <Logo />

        {/* desktop nav — hover dropdowns */}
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

        {/* right-side actions */}
        <div className="ml-auto flex items-center gap-1.5 lg:ml-0">
          <Button
            asChild
            variant="ghost"
            size="icon"
            className="hidden h-9 w-9 text-foreground/75 hover:text-foreground md:inline-flex"
            aria-label="Search properties"
          >
            <Link href="/properties">
              <Search className="size-4" />
            </Link>
          </Button>

          {status === "loading" ? (
            <div className="hidden h-9 w-9 animate-pulse rounded-md bg-muted md:block" aria-hidden="true" />
          ) : user ? (
            <div className="hidden md:block">
              <AccountMenu name={user.name} email={user.email} isAdmin={isAdmin} isAgent={isAgent} />
            </div>
          ) : (
            <>
              <div className="hidden md:block">
                <LoginMethodsMenu />
              </div>
              <Button
                asChild
                size="sm"
                className="hidden h-9 bg-bronze px-3.5 text-[13px] text-white hover:bg-bronze-dark md:inline-flex"
              >
                <Link href="/register">Register</Link>
              </Button>
            </>
          )}

          {/* mobile menu */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild className="lg:hidden">
              <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Open menu">
                <Menu className="size-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-80 flex-col overflow-y-auto p-0">
              <SheetHeader className="border-b p-4">
                <SheetTitle asChild>
                  <div><Logo /></div>
                </SheetTitle>
              </SheetHeader>
              <div className="flex flex-1 flex-col">
                <nav aria-label="Mobile navigation" className="flex flex-col gap-3 p-3">
                  <Link
                    href="/"
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium",
                      isActive("/") ? "bg-accent text-accent-foreground" : "text-foreground/80 hover:bg-muted"
                    )}
                  >
                    Home
                  </Link>
                  {NAV_GROUPS.map((group) => (
                    <div key={group.label}>
                      <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        {group.label}
                      </p>
                      <Link
                        href={group.overview.href}
                        onClick={() => setMobileOpen(false)}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium",
                          isActive(group.overview.href)
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground/80 hover:bg-muted"
                        )}
                      >
                        <group.overview.icon className="size-4 text-bronze" aria-hidden="true" />
                        {group.overview.label}
                      </Link>
                      {group.links.map((link) => (
                        <Link
                          key={link.href}
                          href={link.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm",
                            isActive(link.href)
                              ? "bg-accent text-accent-foreground"
                              : "text-foreground/70 hover:bg-muted"
                          )}
                        >
                          <link.icon className="size-4 text-muted-foreground" aria-hidden="true" />
                          {link.label}
                        </Link>
                      ))}
                      {group.quickLinks && (
                        <div className="flex flex-wrap gap-1.5 px-3 pt-1.5">
                          {group.quickLinks.map((q) => (
                            <Link
                              key={q.href}
                              href={q.href}
                              onClick={() => setMobileOpen(false)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-2.5 py-1 text-xs text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
                            >
                              <MapPin className="size-3 text-bronze" aria-hidden="true" />
                              {q.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}

              {/* flat single-destination links (after "Company") */}
              {NAV_FLAT_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium",
                    isActive(link.href)
                      ? "bg-accent text-accent-foreground"
                      : "text-foreground/80 hover:bg-muted"
                  )}
                >
                  <link.icon className="size-4 text-bronze" aria-hidden="true" />
                  {link.label}
                </Link>
              ))}
            </nav>
                <div className="mt-auto border-t p-4">
                  {user ? (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">{user.name} · {user.email}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <Button asChild variant="outline" size="sm" onClick={() => setMobileOpen(false)}>
                          <Link href="/account">My Account</Link>
                        </Button>
                        {isAdmin && (
                          <Button asChild size="sm" className="bg-charcoal" onClick={() => setMobileOpen(false)}>
                            <Link href="/admin">Admin</Link>
                          </Button>
                        )}
                        {isAgent && (
                          <Button asChild size="sm" className="bg-charcoal" onClick={() => setMobileOpen(false)}>
                            <Link href="/agent">Agent Hub</Link>
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          className="col-span-2"
                          onClick={() => { setMobileOpen(false); signOutHome(); }}
                        >
                          <LogOut className="mr-1.5 h-4 w-4" /> Sign out
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <Button asChild variant="outline" onClick={() => setMobileOpen(false)}>
                          <Link href="/login">Sign in</Link>
                        </Button>
                        <Button asChild className="bg-bronze hover:bg-bronze-dark" onClick={() => setMobileOpen(false)}>
                          <Link href="/register">Register</Link>
                        </Button>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {LOGIN_METHODS.map((m) => {
                          const Icon = LOGIN_ICONS[m.key];
                          return (
                            <Button
                              asChild
                              key={m.key}
                              variant="outline"
                              size="sm"
                              className="flex-col gap-0.5 px-1 text-[11px] text-muted-foreground"
                              onClick={() => setMobileOpen(false)}
                            >
                              <Link href={`/login?portal=${m.key}`}>
                                <Icon className="size-3.5 text-bronze" aria-hidden="true" />
                                {m.label.replace(" Login", "")}
                              </Link>
                            </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {isAdmin && (
        <div className="border-t border-bronze/20 bg-bronze-50/60">
          <div className="mx-auto flex h-7 max-w-7xl items-center gap-2 px-4 text-[11px] text-bronze-dark lg:px-8">
            <Badge variant="outline" className="h-4 border-bronze/40 px-1 py-0 text-[9px] uppercase tracking-wide text-bronze-dark">
              Admin
            </Badge>
            <span>Administrator session — management tools enabled</span>
          </div>
        </div>
      )}
    </header>
  );
}
