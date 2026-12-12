"use client";

/**
 * Draws one GenUI block (GENUI-DESIGN.md §3.2–§3.4, §3.9): the component's lazy view for a ready
 * block, its skeleton while the tool step runs, and the block's plain-text fallback whenever the
 * view cannot be used — unknown component, a role that may not see it, an old version that cannot
 * be upgraded, props that fail the schema, an empty result, or a view that throws. Errors and Stop
 * remove the block (the "Thought process" step explains them). The root is a size container, so
 * views pick their narrow / regular / wide layout from the reply's width; Expand shows the wide one.
 */
import { Component, Suspense, lazy, useState, type ComponentType, type ErrorInfo, type ReactNode } from "react";
import { ArrowDown, Maximize2 } from "lucide-react";
import { Skeleton as SkeletonBox } from "@/components/ui/skeleton";
import { cn } from "@/lib/core/utils";
import type { ActorRole } from "@/lib/ai/assistants/types";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { genuiStrings } from "@/lib/genui/i18n";
import { componentAllowedFor, componentSpec } from "@/lib/genui/registry";
import type { AnyComponentSpec, BlockSkeletonProps, BlockViewProps, ComponentId, UiBlock } from "@/lib/genui/types";
import { hasBlockView, loadBlockView } from "./views";
import { BlockExpand } from "./block-expand";
import { useBlockEvent, type BlockEventHandlers } from "./use-block-event";

type LazyBlockView = {
  View: ComponentType<BlockViewProps<unknown, unknown>>;
  Skeleton: ComponentType<BlockSkeletonProps<unknown>>;
};

/** One lazy pair per component id, shared by every block of that component (the chunk loads once). */
const lazyViews = new Map<ComponentId, LazyBlockView>();

function lazyView(id: ComponentId): LazyBlockView | undefined {
  if (!hasBlockView(id)) return undefined;
  let views = lazyViews.get(id);
  if (!views) {
    const load = () => loadBlockView(id)!;
    views = {
      View: lazy(() => load().then((module) => ({ default: module.View }))),
      Skeleton: lazy(() => load().then((module) => ({ default: module.Skeleton }))),
    };
    lazyViews.set(id, views);
  }
  return views;
}

/** The block's props as its view expects them: upgraded from an older version, checked by the schema (partial while loading). */
function viewProps(spec: AnyComponentSpec, block: UiBlock): { ok: true; props: unknown } | { ok: false } {
  let props: unknown = block.props;
  if (block.version > spec.version) return { ok: false };
  if (block.version < spec.version) {
    props = spec.upgrade?.(props, block.version) ?? null;
    if (props === null) return { ok: false };
  }
  const checked = block.status === "loading" ? spec.props.partial().safeParse(props) : spec.props.safeParse(props);
  return checked.success ? { ok: true, props: checked.data } : { ok: false };
}

/** Space kept for a block whose view code is still loading (no layout jump when it arrives). */
function PlaceholderBox() {
  return <SkeletonBox data-block-placeholder className="h-24 w-full rounded-lg" />;
}

/** The block as plain text (also what Copy and the model's history use). */
function FallbackText({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null;
  return <p className={cn("whitespace-pre-wrap break-words text-sm text-muted-foreground", className)}>{text}</p>;
}

/** A view that throws shows the block's fallback instead of breaking the reply (reset when the block changes). */
class BlockErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("GenUI block view failed", error, info.componentStack);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export type BlockRendererProps = {
  block: UiBlock;
  /** the reader's language (chrome strings; the view's own labels) */
  lang: ChatLanguage;
  /** the assistant's actor role: a component it may not see shows its fallback text */
  role: ActorRole;
  isDesktop: boolean;
  /** the reply is still being written: no server actions yet (legacy blocks are always read-only) */
  readOnly: boolean;
  /** a later reply updated this block ("Updated below") */
  superseded?: boolean;
  handlers: BlockEventHandlers;
};

export function BlockRenderer({ block, lang, role, isDesktop, readOnly, superseded, handlers }: BlockRendererProps) {
  const strings = genuiStrings(lang);
  if (block.status === "error") return null;
  if (block.status === "cancelled") return <FallbackText text={strings.blockCancelled} className="text-xs" />;

  const spec = componentSpec(block.component);
  const views = spec && componentAllowedFor(spec, role) ? lazyView(block.component) : undefined;
  const checked = spec && views ? viewProps(spec, block) : ({ ok: false } as const);
  if (!spec || !views || !checked.ok) {
    return block.status === "loading" ? <PlaceholderBox /> : <FallbackText text={block.fallback} />;
  }
  if (block.status === "empty") return <FallbackText text={block.fallback || strings.nothingFound} />;

  if (block.status === "loading") {
    return (
      <div className="@container w-full min-w-0" data-block={block.alias} aria-busy="true" aria-label={strings.loading}>
        <Suspense fallback={<PlaceholderBox />}>
          <views.Skeleton props={checked.props as Partial<unknown>} lang={lang} />
        </Suspense>
      </div>
    );
  }

  return (
    <ReadyBlock
      block={block}
      spec={spec}
      views={views}
      props={checked.props}
      lang={lang}
      role={role}
      isDesktop={isDesktop}
      readOnly={readOnly || block.legacy === true}
      superseded={superseded}
      handlers={handlers}
    />
  );
}

function ReadyBlock({ block, spec, views, props, lang, role, isDesktop, readOnly, superseded, handlers }: Omit<BlockRendererProps, "block"> & {
  block: UiBlock;
  spec: AnyComponentSpec;
  views: LazyBlockView;
  props: unknown;
}) {
  const strings = genuiStrings(lang);
  const [expanded, setExpanded] = useState(false);
  const { onAction } = useBlockEvent(block, readOnly, handlers);
  const fallback = <FallbackText text={block.fallback || strings.blockFailed} />;
  const view = (wide: boolean) => (
    <BlockErrorBoundary key={`${block.rev}-${wide}`} fallback={fallback}>
      <Suspense fallback={<PlaceholderBox />}>
        <views.View block={block} props={props} state={block.state ?? null} lang={lang} role={role} expanded={wide} readOnly={readOnly} onAction={onAction} />
      </Suspense>
    </BlockErrorBoundary>
  );
  // old replies keep exactly their old look: no Expand button on legacy blocks
  const expandable = !block.legacy;
  const title = spec.title[lang];

  return (
    <section className="group/block relative @container w-full min-w-0" data-block={block.alias} data-component={block.component} aria-label={title}>
      {superseded && (
        <p className="mb-1 flex items-center gap-1 pr-9 text-[11px] text-muted-foreground max-sm:pr-12">
          <ArrowDown className="size-3" aria-hidden /> {strings.updatedBelow}
        </p>
      )}
      {view(false)}
      {expandable && (
        <>
          <button
            type="button"
            aria-label={`${strings.expand}: ${title}`}
            title={strings.expand}
            onClick={() => setExpanded(true)}
            className="absolute right-1 top-1 z-10 flex size-7 items-center justify-center rounded-md border bg-background/90 text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover/block:opacity-100 max-sm:size-11 max-sm:opacity-100 [@media(hover:none)]:opacity-100"
          >
            <Maximize2 className="size-3.5" />
          </button>
          {/* the dialog / drawer mounts the wide view only while open */}
          <BlockExpand isDesktop={isDesktop} open={expanded} onOpenChange={setExpanded} title={title} closeLabel={strings.close}>
            {view(true)}
          </BlockExpand>
        </>
      )}
    </section>
  );
}
