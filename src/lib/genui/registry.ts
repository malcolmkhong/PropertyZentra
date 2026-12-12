/**
 * GenUI component registry (GENUI-DESIGN.md §3.2) — the index of approved components. Pure and
 * React-free: the engine, the store and the interactions API import it on the server; the dock
 * imports it for roles, fallbacks and `upgrade()`. Views live in src/components/genui/views.ts.
 *
 * LEAD-OWNED after phase 0, append-only: block agents send their one-line entry as a Request.
 * Adding a component: docs/AI-GENUI.md "How to add a component".
 */
import type { ActorRole } from "@/lib/ai/assistants/types";
import { UI_SHOW_TOOL, type AnyComponentSpec, type ComponentId, type ComponentSource } from "@/lib/genui/types";
import { dataTableSpec } from "@/components/genui/blocks/data-table/spec";
import { listingCardsSpec } from "@/components/genui/blocks/listing-cards/spec";
import { mediaGallerySpec } from "@/components/genui/blocks/media-gallery/spec";
import { actionCardSpec } from "@/components/genui/blocks/action-card/spec";
import { bankRatesSpec } from "@/components/genui/blocks/bank-rates/spec";
import { loanCalculatorSpec } from "@/components/genui/blocks/loan-calculator/spec";
import { marketTrendSpec } from "@/components/genui/blocks/market-trend/spec";
import { marketKpisSpec } from "@/components/genui/blocks/market-kpis/spec";
import { areaCompareSpec } from "@/components/genui/blocks/area-compare/spec";
import { listingDetailSpec } from "@/components/genui/blocks/listing-detail/spec";
import { listingCompareSpec } from "@/components/genui/blocks/listing-compare/spec";
import { recordListSpec } from "@/components/genui/blocks/record-list/spec";
import { actionFormSpec } from "@/components/genui/blocks/action-form/spec";
import { followUpsSpec } from "@/components/genui/blocks/follow-ups/spec";
import { runProgressSpec } from "@/components/genui/blocks/run-progress/spec";
import { mapMarkersSpec } from "@/components/genui/blocks/map-markers/spec";
import { fileDownloadSpec } from "@/components/genui/blocks/file-download/spec";
import { slotPickerSpec } from "@/components/genui/blocks/slot-picker/spec";
import { sourceListSpec } from "@/components/genui/blocks/source-list/spec";

/** Every approved component, one line each (import its spec from src/components/genui/blocks/<id>/spec.ts). */
export const COMPONENT_SPECS: readonly AnyComponentSpec[] = [
  dataTableSpec,
  listingCardsSpec,
  mediaGallerySpec,
  actionCardSpec,
  bankRatesSpec,
  loanCalculatorSpec,
  marketTrendSpec,
  marketKpisSpec,
  areaCompareSpec,
  listingDetailSpec,
  listingCompareSpec,
  recordListSpec,
  actionFormSpec,
  followUpsSpec,
  runProgressSpec,
  mapMarkersSpec,
  fileDownloadSpec,
  slotPickerSpec,
  sourceListSpec,
  // append below
];

const SPECS_BY_ID: ReadonlyMap<ComponentId, AnyComponentSpec> = new Map(COMPONENT_SPECS.map((spec) => [spec.id, spec]));

export function componentSpec(id: string): AnyComponentSpec | undefined {
  return SPECS_BY_ID.get(id);
}

/** The component may be shown to this actor role (the renderer shows the fallback text otherwise). */
export function componentAllowedFor(spec: AnyComponentSpec, role: ActorRole): boolean {
  return spec.roles.includes(role);
}

/** The binding of `tool` in the spec, when the spec can present that tool for this role. */
export function componentSource(spec: AnyComponentSpec, tool: string, role: ActorRole): ComponentSource<unknown, unknown> | undefined {
  if (!componentAllowedFor(spec, role)) return undefined;
  return spec.sources.find((source) => source.tool === tool && (!source.roles || source.roles.includes(role)));
}

/** Components that can present `tool` for this role (candidates for a model's `view.component`). */
export function componentsForTool(tool: string, role: ActorRole): AnyComponentSpec[] {
  return COMPONENT_SPECS.filter((spec) => componentSource(spec, tool, role) !== undefined);
}

/** The component shown automatically for `tool` (its `default` source), if any. Tables without one → data-table (present.ts). */
export function defaultComponentForTool(tool: string, role: ActorRole): AnyComponentSpec | undefined {
  return COMPONENT_SPECS.find((spec) => componentSource(spec, tool, role)?.default === true);
}

/**
 * Components reachable by an assistant: a source tool among its enabled tools and its actor role
 * allowed (§4.2). Feeds the prompt section and the dock; switching a tool off removes its components.
 */
export function componentsForAssistant(role: ActorRole, enabledTools: readonly string[]): AnyComponentSpec[] {
  const enabled = new Set([...enabledTools, UI_SHOW_TOOL]); // model-only components need no data tool
  return COMPONENT_SPECS.filter((spec) => spec.sources.some((source) => enabled.has(source.tool) && componentSource(spec, source.tool, role) !== undefined));
}
