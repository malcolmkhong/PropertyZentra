"use client";

/**
 * Position and size of the AI dock panel on desktop: first-open placement,
 * dragging by the header and resizing from any edge or corner. The geometry
 * is persisted by the dock store.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useDockStore, DOCK_MIN_W, DOCK_MIN_H, type DockGeometry } from "@/components/chat/dock-store";

type ResizeDirection = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

export function useDockGeometry(open: boolean) {
  const { geometry, setGeometry } = useDockStore();
  const [isDesktop, setIsDesktop] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; startGeometry: DockGeometry } | null>(null);
  const resizeRef = useRef<{ direction: string; startX: number; startY: number; startGeometry: DockGeometry } | null>(null);

  useEffect(() => {
    const update = () => setIsDesktop(window.innerWidth >= 640);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  /**
   * Keep the panel fully on screen: the minimum size gives way to a smaller window, and the
   * header (drag handle) always stays reachable.
   */
  const clampToViewport = useCallback((requested: DockGeometry): DockGeometry => {
    const w = Math.min(Math.max(DOCK_MIN_W, requested.w), window.innerWidth - 16);
    const h = Math.min(Math.max(DOCK_MIN_H, requested.h), window.innerHeight - 16);
    const x = Math.max(8, Math.min(requested.x, window.innerWidth - w - 8));
    const y = Math.max(8, Math.min(requested.y, window.innerHeight - h - 8));
    return { x, y, w, h };
  }, []);

  // default geometry on first open; afterwards pull the panel back when the window shrinks (F16)
  useEffect(() => {
    if (!open || !isDesktop) return;
    if (geometry.x === 0 && geometry.y === 0) {
      const w = Math.min(420, window.innerWidth - 32);
      const h = Math.min(580, window.innerHeight - 140);
      setGeometry({ x: Math.max(16, window.innerWidth - w - 20), y: Math.max(16, window.innerHeight - h - 90), w, h });
      return;
    }
    const keepOnScreen = () => {
      const clamped = clampToViewport(geometry);
      if (clamped.x !== geometry.x || clamped.y !== geometry.y || clamped.w !== geometry.w || clamped.h !== geometry.h) setGeometry(clamped);
    };
    keepOnScreen();
    window.addEventListener("resize", keepOnScreen);
    return () => window.removeEventListener("resize", keepOnScreen);
  }, [open, isDesktop, geometry, setGeometry, clampToViewport]);

  // --- drag by the header ---
  function onHeaderPointerDown(event: React.PointerEvent) {
    if (!isDesktop) return;
    const target = event.target as HTMLElement;
    // header panels (model list, usage details) are portals: their events bubble here through React but are not the header
    if (!event.currentTarget.contains(target)) return;
    if (target.closest("button, select, a, input")) return;
    dragRef.current = { startX: event.clientX, startY: event.clientY, startGeometry: geometry };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  }
  function onHeaderPointerMove(event: React.PointerEvent) {
    if (!dragRef.current) return;
    const deltaX = event.clientX - dragRef.current.startX;
    const deltaY = event.clientY - dragRef.current.startY;
    setGeometry(clampToViewport({ ...dragRef.current.startGeometry, x: dragRef.current.startGeometry.x + deltaX, y: dragRef.current.startGeometry.y + deltaY }));
  }
  function onHeaderPointerUp() {
    dragRef.current = null;
  }

  // --- resize from an edge or corner ---
  function onResizePointerDown(direction: ResizeDirection) {
    return (event: React.PointerEvent) => {
      event.stopPropagation();
      resizeRef.current = { direction, startX: event.clientX, startY: event.clientY, startGeometry: geometry };
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    };
  }
  function onResizePointerMove(event: React.PointerEvent) {
    const resize = resizeRef.current;
    if (!resize) return;
    const deltaX = event.clientX - resize.startX;
    const deltaY = event.clientY - resize.startY;
    let { x, y, w, h } = resize.startGeometry;
    if (resize.direction.includes("e")) w = resize.startGeometry.w + deltaX;
    if (resize.direction.includes("s")) h = resize.startGeometry.h + deltaY;
    if (resize.direction.includes("w")) { w = resize.startGeometry.w - deltaX; x = resize.startGeometry.x + deltaX; }
    if (resize.direction.includes("n")) { h = resize.startGeometry.h - deltaY; y = resize.startGeometry.y + deltaY; }
    setGeometry(clampToViewport({ x, y, w, h }));
  }
  function onResizePointerUp() {
    resizeRef.current = null;
  }

  return {
    isDesktop,
    geometry,
    headerHandlers: {
      onPointerDown: onHeaderPointerDown,
      onPointerMove: onHeaderPointerMove,
      onPointerUp: onHeaderPointerUp,
      onPointerCancel: onHeaderPointerUp,
    },
    resizeHandlers: (direction: ResizeDirection) => ({
      onPointerDown: onResizePointerDown(direction),
      onPointerMove: onResizePointerMove,
      onPointerUp: onResizePointerUp,
    }),
  };
}
