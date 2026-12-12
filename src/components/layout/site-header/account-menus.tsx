"use client";

/** Header dropdowns: the signed-in account menu and the guest sign-in portal picker (open on hover). */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Building2, ChevronDown, Heart, LayoutDashboard, LogOut, BookmarkCheck, User as UserIcon, Bell } from "lucide-react";
import { useSignOutToHome } from "@/lib/auth/client/use-signout";
import { LOGIN_METHODS } from "@/lib/auth/permissions";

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
/* Account hover dropdown                                              */
/* ------------------------------------------------------------------ */
export function AccountMenu({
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
export const LOGIN_ICONS = { user: UserIcon, agent: Building2, admin: LayoutDashboard } as const;

export function LoginMethodsMenu() {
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
        {LOGIN_METHODS.map((method) => {
          const Icon = LOGIN_ICONS[method.key];
          return (
            <DropdownMenuItem asChild key={method.key} className="cursor-pointer rounded-md p-2.5">
              <Link href={`/login?portal=${method.key}`} className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
                  <Icon className="h-4 w-4 text-bronze" aria-hidden="true" />
                </span>
                <span className="min-w-0 leading-tight">
                  <span className="block text-sm font-medium">{method.label}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {method.description}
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
