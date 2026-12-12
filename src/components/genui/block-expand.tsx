"use client";

/**
 * "Expand" of a GenUI block (GENUI-DESIGN.md §3.3, §3.9): the same view at the "wide" size in a
 * Dialog on desktop, or a nested Drawer above the dock's bottom sheet on a phone (the pattern of the
 * dock's header panels, src/components/chat/dock-popover.tsx). The content box is a size container,
 * so the view's container queries pick the wide layout.
 */
import { Drawer as DrawerPrimitive } from "vaul";
import { X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { FOCUS_SCOPE } from "@/components/chat/dock-styles";
import { cn } from "@/lib/core/utils";

export function BlockExpand({ isDesktop, open, onOpenChange, title, closeLabel, children }: {
  isDesktop: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** the component's title in the reader's language */
  title: string;
  closeLabel: string;
  children: React.ReactNode;
}) {
  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          className="flex max-h-[88vh] w-[min(960px,calc(100vw-4rem))] max-w-none flex-col gap-3 p-4 sm:max-w-none"
        >
          <div className="flex items-center justify-between gap-3">
            <DialogTitle className="text-base">{title}</DialogTitle>
            <DialogClose
              aria-label={closeLabel}
              className="flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="size-4" />
            </DialogClose>
          </div>
          <div className={cn("@container min-h-0 overflow-y-auto", FOCUS_SCOPE)}>{children}</div>
        </DialogContent>
      </Dialog>
    );
  }
  return (
    <DrawerPrimitive.NestedRoot open={open} onOpenChange={onOpenChange}>
      <DrawerContent aria-describedby={undefined} className="max-h-[92dvh] pb-[env(safe-area-inset-bottom)]">
        <DrawerHeader className="pb-1 text-left">
          <DrawerTitle className="font-sans text-base tracking-normal">{title}</DrawerTitle>
        </DrawerHeader>
        <div className={cn("@container min-h-0 overflow-y-auto px-4 pb-4", FOCUS_SCOPE)}>{children}</div>
      </DrawerContent>
    </DrawerPrimitive.NestedRoot>
  );
}
