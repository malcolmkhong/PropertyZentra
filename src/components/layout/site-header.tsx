"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { MAIN_NAV } from "./nav-config";
import { Logo } from "./logo";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Menu, Phone, Mail, User as UserIcon, LayoutDashboard, Heart, Bell, Search, LogOut, BookmarkCheck } from "lucide-react";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const [open, setOpen] = useState(false);
  const user = session?.user;
  const isAdmin = user?.role === "ADMIN";

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/90">
      {/* utility bar */}
      <div className="hidden border-b border-border/60 bg-charcoal text-white md:block">
        <div className="mx-auto flex h-9 max-w-7xl items-center justify-between px-4 lg:px-8">
          <div className="flex items-center gap-5 text-xs text-white/80">
            <span className="inline-flex items-center gap-1.5"><Phone className="h-3 w-3 text-bronze-light" /> +603-2711 8888</span>
            <span className="inline-flex items-center gap-1.5"><Mail className="h-3 w-3 text-bronze-light" /> hello@rumahiq.my</span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            {status === "loading" ? (
              <span className="text-white/50">…</span>
            ) : user ? (
              <>
                <span className="hidden text-white/70 lg:inline">Signed in as <span className="text-white">{user.name}</span></span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-white hover:bg-white/10">
                      <UserIcon className="h-3.5 w-3.5 text-bronze-light" />
                      <span>My Account</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuLabel>
                      <div className="text-sm font-medium">{user.name}</div>
                      <div className="text-xs font-normal text-muted-foreground">{user.email}</div>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild><Link href="/account"><UserIcon className="mr-2 h-4 w-4" /> Account Overview</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/account/saved-properties"><Heart className="mr-2 h-4 w-4" /> Saved Properties</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/account/saved-searches"><BookmarkCheck className="mr-2 h-4 w-4" /> Saved Searches</Link></DropdownMenuItem>
                    <DropdownMenuItem asChild><Link href="/account/alerts"><Bell className="mr-2 h-4 w-4" /> Price Alerts</Link></DropdownMenuItem>
                    {isAdmin && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem asChild>
                          <Link href="/admin" className="text-bronze-dark font-medium"><LayoutDashboard className="mr-2 h-4 w-4" /> Admin Dashboard</Link>
                        </DropdownMenuItem>
                      </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => signOut({ callbackUrl: "/" })}><LogOut className="mr-2 h-4 w-4" /> Sign out</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <>
                <Link href="/login" className="text-white/80 hover:text-white">Sign in</Link>
                <Link href="/register" className="rounded-sm bg-bronze px-3 py-1 font-medium text-white hover:bg-bronze-dark">
                  Create account
                </Link>
              </>
            )}
          </div>
        </div>
      </div>

      {/* main bar */}
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 lg:px-8">
        <Logo />

        {/* desktop nav */}
        <nav aria-label="Main navigation" className="no-scrollbar hidden flex-1 items-center gap-1 overflow-x-auto lg:flex xl:justify-center">
          {MAIN_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "whitespace-nowrap rounded-sm px-2.5 py-2 text-[13px] font-medium transition-colors",
                isActive(item.href)
                  ? "bg-accent text-accent-foreground"
                  : "text-foreground/75 hover:bg-muted hover:text-foreground"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 lg:ml-0">
          <Button asChild variant="outline" size="sm" className="hidden border-bronze/40 text-bronze-dark hover:bg-bronze-50 hover:text-bronze-dark md:inline-flex">
            <Link href="/properties"><Search className="mr-1.5 h-4 w-4" /> Search</Link>
          </Button>
          {user?.role === "ADMIN" && (
            <Button asChild size="sm" className="hidden bg-charcoal hover:bg-charcoal-light md:inline-flex">
              <Link href="/admin"><LayoutDashboard className="mr-1.5 h-4 w-4" /> Admin</Link>
            </Button>
          )}
          {/* mobile menu */}
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild className="lg:hidden">
              <Button variant="outline" size="icon" aria-label="Open menu"><Menu className="h-5 w-5" /></Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-80 flex-col overflow-y-auto p-0">
              <SheetHeader className="border-b p-4">
                <SheetTitle asChild><div><Logo /></div></SheetTitle>
              </SheetHeader>
              <div className="flex flex-1 flex-col">
                <nav aria-label="Mobile navigation" className="flex flex-col p-3">
                  {MAIN_NAV.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "rounded-sm px-3 py-2.5 text-sm font-medium",
                        isActive(item.href) ? "bg-accent text-accent-foreground" : "text-foreground/80 hover:bg-muted"
                      )}
                    >
                      {item.label}
                    </Link>
                  ))}
                </nav>
                <div className="mt-auto border-t p-4">
                  {user ? (
                    <div className="space-y-2">
                      <p className="text-xs text-muted-foreground">{user.name} · {user.email}</p>
                      <div className="grid grid-cols-2 gap-2">
                        <Button asChild variant="outline" size="sm" onClick={() => setOpen(false)}><Link href="/account">My Account</Link></Button>
                        {isAdmin && <Button asChild size="sm" className="bg-charcoal" onClick={() => setOpen(false)}><Link href="/admin">Admin</Link></Button>}
                        <Button variant="outline" size="sm" className="col-span-2" onClick={() => { setOpen(false); signOut({ callbackUrl: "/" }); }}>
                          <LogOut className="mr-1.5 h-4 w-4" /> Sign out
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Button asChild variant="outline" onClick={() => setOpen(false)}><Link href="/login">Sign in</Link></Button>
                      <Button asChild className="bg-bronze hover:bg-bronze-dark" onClick={() => setOpen(false)}><Link href="/register">Register</Link></Button>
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
            <Badge variant="outline" className="h-4 border-bronze/40 px-1 py-0 text-[9px] uppercase tracking-wide text-bronze-dark">Admin</Badge>
            <span>Administrator session — management tools enabled</span>
          </div>
        </div>
      )}
    </header>
  );
}
