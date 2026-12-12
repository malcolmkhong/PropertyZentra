"use client";

/**
 * Fixed bottom bars (compare bars, mobile action bars) register their height here so the AI dock
 * launcher sits above them instead of covering them (DESIGN D2). While a bar is mounted its live
 * height is written to the CSS variable `--dock-bottom-offset` on <html>; the launcher reads it.
 *
 *   const barRef = useDockBottomOffset<HTMLDivElement>();
 *   <div ref={barRef} className="fixed inset-x-0 bottom-0 …">
 */
import { useCallback } from "react";

export const DOCK_BOTTOM_OFFSET_VAR = "--dock-bottom-offset";

export function useDockBottomOffset<T extends HTMLElement>() {
  return useCallback((bar: T | null) => {
    if (!bar) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty(DOCK_BOTTOM_OFFSET_VAR, `${bar.offsetHeight}px`));
    observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty(DOCK_BOTTOM_OFFSET_VAR);
    };
  }, []);
}
