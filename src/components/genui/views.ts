"use client";
/**
 * GenUI view index (GENUI-DESIGN.md §3.2, §3.10) — client only: one lazy loader per component id,
 * so a view's code (charts, maps, carousels) loads only when a reply shows that component. The
 * specs (roles, fallback, upgrade) come from the React-free registry, src/lib/genui/registry.ts.
 *
 * LEAD-OWNED after phase 0, append-only: block agents send their one-line entry as a Request.
 */
import type { ComponentType } from "react";
import type { BlockSkeletonProps, BlockViewProps, ComponentId } from "@/lib/genui/types";

/** What src/components/genui/blocks/<id>/view.tsx exports. */
export type BlockViewModule = {
  View: ComponentType<BlockViewProps<any, any>>;
  Skeleton: ComponentType<BlockSkeletonProps<any>>;
};

type BlockViewLoader = () => Promise<BlockViewModule>;

/** One line per component: "<id>": () => import("./blocks/<id>/view"), */
const BLOCK_VIEW_LOADERS: Readonly<Record<ComponentId, BlockViewLoader>> = {
  "data-table": () => import("./blocks/data-table/view"),
  "listing-cards": () => import("./blocks/listing-cards/view"),
  "media-gallery": () => import("./blocks/media-gallery/view"),
  "action-card": () => import("./blocks/action-card/view"),
  "bank-rates": () => import("./blocks/bank-rates/view"),
  "loan-calculator": () => import("./blocks/loan-calculator/view"),
  "market-trend": () => import("./blocks/market-trend/view"),
  "market-kpis": () => import("./blocks/market-kpis/view"),
  "area-compare": () => import("./blocks/area-compare/view"),
  "listing-detail": () => import("./blocks/listing-detail/view"),
  "listing-compare": () => import("./blocks/listing-compare/view"),
  "record-list": () => import("./blocks/record-list/view"),
  "action-form": () => import("./blocks/action-form/view"),
  "follow-ups": () => import("./blocks/follow-ups/view"),
  "run-progress": () => import("./blocks/run-progress/view"),
  "map-markers": () => import("./blocks/map-markers/view"),
  "file-download": () => import("./blocks/file-download/view"),
  "slot-picker": () => import("./blocks/slot-picker/view"),
  "source-list": () => import("./blocks/source-list/view"),
  // append below
};

const loaded = new Map<ComponentId, Promise<BlockViewModule>>();

export function hasBlockView(id: ComponentId): boolean {
  return Object.hasOwn(BLOCK_VIEW_LOADERS, id);
}

/** The view module of a component, loaded once and shared; undefined for an unknown id (render the fallback). */
export function loadBlockView(id: ComponentId): Promise<BlockViewModule> | undefined {
  if (!hasBlockView(id)) return undefined;
  let pending = loaded.get(id);
  if (!pending) {
    pending = BLOCK_VIEW_LOADERS[id]();
    pending.catch(() => loaded.delete(id)); // a failed chunk load may be retried
    loaded.set(id, pending);
  }
  return pending;
}
