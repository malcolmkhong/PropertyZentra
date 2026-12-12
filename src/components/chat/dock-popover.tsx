"use client";

/**
 * A header panel of the dock (model selector, chat usage): a Popover on desktop and a bottom
 * Drawer on a phone (DESIGN D2 — no hover on touch screens). On a phone the dock itself is a
 * drawer, so the panel opens as a nested drawer above it.
 */
import { Drawer as DrawerPrimitive } from "vaul";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { cn } from "@/lib/core/utils";

export function DockPopover({
  isDesktop,
  open,
  onOpenChange,
  trigger,
  title,
  className,
  children,
}: {
  isDesktop: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** the button that opens the panel (rendered as is) */
  trigger: React.ReactElement;
  /** heading of the phone drawer (the popover has none) */
  title: string;
  className?: string;
  children: React.ReactNode;
}) {
  if (isDesktop) {
    return (
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent align="start" className={cn("w-80 p-0", className)}>{children}</PopoverContent>
      </Popover>
    );
  }
  return (
    <DrawerPrimitive.NestedRoot open={open} onOpenChange={onOpenChange}>
      <DrawerPrimitive.Trigger asChild>{trigger}</DrawerPrimitive.Trigger>
      <DrawerContent className="pb-[env(safe-area-inset-bottom)]">
        <DrawerHeader className="pb-1 text-left">
          <DrawerTitle className="font-sans text-base tracking-normal">{title}</DrawerTitle>
        </DrawerHeader>
        <div className={cn("overflow-y-auto pb-3", className)}>{children}</div>
      </DrawerContent>
    </DrawerPrimitive.NestedRoot>
  );
}
