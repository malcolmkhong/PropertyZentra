/**
 * Reads one fixture of this folder as a presenter input. Fixtures are real executor output captured
 * on a DB copy: `{ tool, args, role, result }` (executed) or `{ tool, args, role, outcome, action }`
 * (a prepared change).
 */
import { readFileSync } from "fs";
import path from "path";
import { createElement, type ComponentType } from "react";
import { renderToString } from "react-dom/server";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import type { AnyComponentSpec, BlockSkeletonProps, BlockViewProps, PresentInput, UiBlock } from "@/lib/genui/types";
import { withBlockProviders } from "./render-context";

export function fixtureInput(name: string, language: ChatLanguage = "en"): PresentInput {
  const raw = JSON.parse(readFileSync(path.join(import.meta.dir, `${name}.json`), "utf8"));
  const proposed = raw.outcome === "PROPOSED" || raw.outcome === "PENDING_APPROVAL";
  return {
    tool: raw.tool,
    args: raw.args ?? {},
    role: raw.role ?? "USER",
    language,
    outcome: proposed ? raw.outcome : "EXECUTED",
    ...(proposed ? { action: raw.action } : { result: raw.result }),
  };
}

/** The props the spec's source for this tool presents (and validates) from a fixture. */
export function presentFixture<P>(spec: AnyComponentSpec, input: PresentInput, options: Record<string, unknown> = {}) {
  const source = spec.sources.find((candidate) => candidate.tool === input.tool || candidate.tool === "*");
  if (!source) throw new Error(`${spec.id} has no source for ${input.tool}`);
  const out = source.present(input, options);
  return out ? { props: spec.props.parse(out.props) as P, empty: out.empty === true } : null;
}

export function testBlock<P>(spec: AnyComponentSpec, props: P, extra: Partial<UiBlock<P>> = {}): UiBlock<P> {
  return { id: "blk_test", alias: "b1", component: spec.id, version: spec.version, rev: 1, seq: 0, status: "ready", owner: { kind: "turn", step: 0 }, props, fallback: spec.fallback(props, "en"), ...extra };
}

/** Server-renders a block view inside the providers the dock gives it. */
export function renderView<P>(View: ComponentType<BlockViewProps<P, any>>, block: UiBlock<P>, over: Partial<BlockViewProps<P, any>> = {}): string {
  const props: BlockViewProps<P, any> = { block, props: block.props, state: null, lang: "en", role: "USER", expanded: false, readOnly: false, onAction: async () => ({ ok: true }), ...over };
  return renderToString(withBlockProviders(createElement(View, props), props.lang, props.role));
}

export function renderSkeleton<P>(Skeleton: ComponentType<BlockSkeletonProps<P>>, props: Partial<P>): string {
  return renderToString(createElement(Skeleton, { props, lang: "en" }));
}
