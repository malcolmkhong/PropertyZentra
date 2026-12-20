"use client";

/**
 * action-card view: the existing confirmation card (src/components/chat/action-card, owned by the
 * confirmation flow and used unchanged). It reads its live status and decisions from the dock
 * (DockProvider), so it renders only inside the assistant dock. The dock keeps showing the cards
 * of meta.tools where they always were; this view draws the cards that exist only as blocks.
 */
import { ActionCards } from "@/components/chat/action-card";
import type { BlockSkeletonProps, BlockViewProps } from "@/lib/genui/types";
import type { ActionCardProps } from "./spec";

export function View({ props }: BlockViewProps<ActionCardProps>) {
  return (
    <div className="pr-9 max-sm:pr-12">
      <ActionCards proposals={[props.proposal]} />
    </div>
  );
}

export function Skeleton(_: BlockSkeletonProps<ActionCardProps>) {
  return (
    <div aria-busy className="flex w-full flex-col gap-2 rounded-lg border border-l-[3px] border-l-bronze bg-card p-3">
      <div className="h-4 w-3/5 animate-pulse rounded bg-muted" />
      <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
      <div className="h-8 w-28 animate-pulse rounded bg-muted" />
    </div>
  );
}
