"use client";

/** Mobile navigation sheet. */
import { useState } from "react";
import Link from "next/link";
import { NAV_GROUPS, NAV_FLAT_LINKS } from "@/components/layout/nav-config";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { LogOut, MapPin, Menu } from "lucide-react";
import { cn } from "@/lib/core/utils";
import { useSignOutToHome } from "@/lib/auth/client/use-signout";
import { LOGIN_METHODS } from "@/lib/auth/permissions";
import { LOGIN_ICONS } from "./account-menus";

type HeaderUser = { name?: string | null; email?: string | null } | undefined;

/** Mobile menu — slide-in sheet with every nav group and the account / sign-in actions. */
export function MobileMenu({ user, isAdmin, isAgent, isActive }: { user: HeaderUser; isAdmin: boolean; isAgent: boolean; isActive: (prefix: string) => boolean }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const signOutHome = useSignOutToHome();
  return (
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
                    {group.quickLinks.map((quickLink) => (
                      <Link
                        key={quickLink.href}
                        href={quickLink.href}
                        onClick={() => setMobileOpen(false)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/50 px-2.5 py-1 text-xs text-foreground/75 transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <MapPin className="size-3 text-bronze" aria-hidden="true" />
                        {quickLink.label}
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
                  {LOGIN_METHODS.map((method) => {
                    const Icon = LOGIN_ICONS[method.key];
                    return (
                      <Button
                        asChild
                        key={method.key}
                        variant="outline"
                        size="sm"
                        className="flex-col gap-0.5 px-1 text-[11px] text-muted-foreground"
                        onClick={() => setMobileOpen(false)}
                      >
                        <Link href={`/login?portal=${method.key}`}>
                          <Icon className="size-3.5 text-bronze" aria-hidden="true" />
                          {method.label.replace(" Login", "")}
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
  );
}
