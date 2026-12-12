"use client";

/**
 * Sideways-scroll hint for wide content in the dock (F23): wraps ONE horizontally scrolling element
 * (its first child — a reply bubble with a wide table, a data table) and shades the edge that has
 * more content behind it, so a table that continues to the right does not look cut off.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/core/utils";

type Edges = { left: boolean; right: boolean };

export function ScrollHint({ children, className }: { children: React.ReactNode; className?: string }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edges>({ left: false, right: false });

  useEffect(() => {
    const scroller = wrapper.current?.firstElementChild;
    if (!(scroller instanceof HTMLElement)) return;
    const update = () => {
      const left = scroller.scrollLeft > 1;
      const right = scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1;
      setEdges((current) => (current.left === left && current.right === right ? current : { left, right }));
    };
    update();
    scroller.addEventListener("scroll", update, { passive: true });
    // the content grows while a reply is revealed, and the dock can be resized
    const resize = new ResizeObserver(update);
    resize.observe(scroller);
    const mutation = new MutationObserver(update);
    mutation.observe(scroller, { childList: true, subtree: true, characterData: true });
    return () => {
      scroller.removeEventListener("scroll", update);
      resize.disconnect();
      mutation.disconnect();
    };
  }, []);

  return (
    <div ref={wrapper} className={cn("relative w-fit min-w-0 max-w-full", className)}>
      {children}
      {edges.left && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-6 rounded-l-lg bg-gradient-to-r from-foreground/15 to-transparent" />
      )}
      {edges.right && (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-lg bg-gradient-to-l from-foreground/20 to-transparent" />
      )}
    </div>
  );
}
