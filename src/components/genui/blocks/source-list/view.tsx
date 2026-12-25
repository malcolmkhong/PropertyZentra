"use client";

/**
 * [INPUT]: depends on SourceListProps from ./spec and BlockViewProps
 * [OUTPUT]: exports View and Skeleton for source-list citations including version and date
 * [POS]: client renderer of the source-list GenUI block
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { FileText } from "lucide-react";
import type { BlockViewProps } from "@/lib/genui/types";
import type { SourceListProps } from "./spec";

export function View({ props, lang }: BlockViewProps<SourceListProps>) {
  return (
    <section aria-label={lang === "ms" ? "Sumber" : lang === "zh" ? "来源" : "Sources"} className="@container flex w-full min-w-0 flex-wrap gap-2 pr-9 max-sm:pr-12">
      {props.sources.map((source) => (
        <span key={source.sourceNumber} className="inline-flex min-w-0 items-center gap-1.5 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs">
          <FileText className="size-3.5 shrink-0 text-bronze-dark" aria-hidden />
          <span className="font-medium">[S{source.sourceNumber}]</span>
          <span className="truncate">{source.title}</span>
          <span className="text-muted-foreground">v{source.version}</span>
          {source.date && <time dateTime={source.date} className="shrink-0 text-[11px] text-muted-foreground">{source.date.slice(0, 10)}</time>}
        </span>
      ))}
    </section>
  );
}

export function Skeleton() {
  return <div aria-busy className="h-8 w-2/3 animate-pulse rounded-md bg-muted/60" />;
}
