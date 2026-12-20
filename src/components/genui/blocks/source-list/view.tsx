"use client";

/** source-list view: compact citations from approved KB results. */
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
        </span>
      ))}
    </section>
  );
}

export function Skeleton() {
  return <div aria-busy className="h-8 w-2/3 animate-pulse rounded-md bg-muted/60" />;
}
