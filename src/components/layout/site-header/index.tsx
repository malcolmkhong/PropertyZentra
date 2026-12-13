"use client";

/** Public site header: logo, desktop navigation, account / sign-in actions and the mobile menu. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/lib/auth/client/use-session";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search } from "lucide-react";
import { AccountMenu, LoginMethodsMenu } from "./account-menus";
import { DesktopNav } from "./desktop-nav";
import { MobileMenu } from "./mobile-menu";

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */
export function SiteHeader() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const user = session?.user;
  const isAdmin = user?.role === "ADMIN";
  const isAgent = user?.role === "AGENT";

  const isActive = (prefix: string) =>
    prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(prefix + "/");

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/90">
      {/* single compact bar */}
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 lg:px-8">
        <Logo />

        <DesktopNav isActive={isActive} />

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
          <MobileMenu user={user} isAdmin={isAdmin} isAgent={isAgent} isActive={isActive} />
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
