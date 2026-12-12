"use client";

import { ListTree } from "lucide-react";
import { cn } from "@/lib/core/utils";

export type TocItem = { id: string; text: string };

/**
 * Sticky table of contents. Anchor links smooth-scroll to headings rendered
 * with matching ids by ArticleMarkdown.
 */
export function TableOfContents({ items, className }: { items: TocItem[]; className?: string }) {
  if (items.length === 0) return null;

  const navigate = (id: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const heading = document.getElementById(id);
    if (!heading) return;
    heading.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  };

  return (
    <nav aria-label="Table of contents" className={cn("rounded-lg border bg-card p-4 shadow-sm", className)}>
      <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <ListTree className="h-4 w-4 text-bronze" aria-hidden="true" />
        On this page
      </p>
      <ol className="space-y-1.5">
        {items.map((item, i) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={navigate(item.id)}
              className="flex gap-2 text-sm leading-snug text-muted-foreground transition-colors hover:text-bronze-dark"
            >
              <span className="w-5 shrink-0 text-right text-xs text-muted-foreground/70 tabular-nums">{i + 1}.</span>
              <span>{item.text}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
