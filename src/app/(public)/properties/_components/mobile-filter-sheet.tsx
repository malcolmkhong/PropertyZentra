"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { AreaOption } from "./filter-panel";
import { FilterPanel } from "./filter-panel";
import type { FilterValues } from "./filter-nav";

/** Collapsible filter sheet for small screens (sidebar is hidden below lg). */
export function MobileFilterSheet({
  areas,
  states,
  values,
  activeCount,
}: {
  areas: AreaOption[];
  states: string[];
  values: FilterValues;
  activeCount: number;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="w-full lg:hidden" aria-expanded={open}>
          <SlidersHorizontal className="mr-2 h-4 w-4" aria-hidden />
          Filters
          {activeCount > 0 && (
            <span className="ml-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-bronze px-1.5 text-xs font-semibold text-white">
              {activeCount}
            </span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-84 flex-col gap-0 overflow-hidden p-0 sm:w-96">
        <SheetHeader className="border-b px-4 py-4">
          <SheetTitle className="text-base">Refine search</SheetTitle>
          <SheetDescription className="text-xs">
            Filter {areas.length} areas across {states.length} states.
          </SheetDescription>
        </SheetHeader>
        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-5">
          <FilterPanel areas={areas} states={states} values={values} />
        </div>
        <SheetFooter className="border-t px-4 py-3">
          <Button className="w-full" onClick={() => setOpen(false)}>
            View results
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
