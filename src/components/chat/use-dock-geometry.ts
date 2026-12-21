"use client";

/**
 * Position and size of the AI dock panel on desktop: first-open placement
 * (520×720 px), dragging by the header and resizing from any edge or corner
 * within the 360×460–760×860 bounds (further clamped to the viewport). The saved
 * geometry is the user's preference; viewport clamping is derived from the
 * live viewport, so a temporarily smaller window does not shrink the dock.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  useDockStore,
  DOCK_MIN_W,
  DOCK_MIN_H,
  DOCK_MAX_W,
  DOCK_MAX_H,
  type DockGeometry,
} from "@/components/chat/dock-store";

type ResizeDirection = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const VIEWPORT_MARGIN = 8;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function sizeBounds(viewportWidth: number, viewportHeight: number) {
  const viewportMaxWidth = Math.max(1, viewportWidth - VIEWPORT_MARGIN * 2);
  const viewportMaxHeight = Math.max(1, viewportHeight - VIEWPORT_MARGIN * 2);
  const minWidth = Math.min(DOCK_MIN_W, viewportMaxWidth);
  const minHeight = Math.min(DOCK_MIN_H, viewportMaxHeight);
  const maxWidth = Math.max(minWidth, Math.min(DOCK_MAX_W, viewportMaxWidth));
  const maxHeight = Math.max(minHeight, Math.min(DOCK_MAX_H, viewportMaxHeight));
  return { minWidth, minHeight, maxWidth, maxHeight };
}

function subscribeViewport(callback: () => void) {
  window.addEventListener("resize", callback);
  return () => window.removeEventListener("resize", callback);
}

function viewportSnapshot(): string {
  return `${window.innerWidth}x${window.innerHeight}`;
}

function clampToViewport(requested: DockGeometry, viewportWidth: number, viewportHeight: number): DockGeometry {
  const { minWidth, minHeight, maxWidth, maxHeight } = sizeBounds(viewportWidth, viewportHeight);
  const w = clamp(requested.w, minWidth, maxWidth);
  const h = clamp(requested.h, minHeight, maxHeight);
  const x = clamp(requested.x, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, viewportWidth - w - VIEWPORT_MARGIN));
  const y = clamp(requested.y, VIEWPORT_MARGIN, Math.max(VIEWPORT_MARGIN, viewportHeight - h - VIEWPORT_MARGIN));
  return { x, y, w, h };
}

function defaultGeometry(viewportWidth: number, viewportHeight: number): DockGeometry {
  const w = Math.min(520, viewportWidth - 32);
  const h = Math.min(720, viewportHeight - 140);
  return clampToViewport({
    x: Math.max(16, viewportWidth - w - 20),
    y: Math.max(16, viewportHeight - h - 90),
    w,
    h,
  }, viewportWidth, viewportHeight);
}

function clampResize(start: DockGeometry, direction: ResizeDirection, deltaX: number, deltaY: number, viewportWidth: number, viewportHeight: number): DockGeometry {
  const { minWidth, minHeight, maxWidth, maxHeight } = sizeBounds(viewportWidth, viewportHeight);
  const left = start.x;
  const top = start.y;
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let nextLeft = left;
  let nextTop = top;
  let nextRight = right;
  let nextBottom = bottom;
  if (direction.includes("e")) nextRight = clamp(right + deltaX, left + minWidth, Math.min(left + maxWidth, viewportWidth - VIEWPORT_MARGIN));
  if (direction.includes("w")) nextLeft = clamp(left + deltaX, Math.max(right - maxWidth, VIEWPORT_MARGIN), right - minWidth);
  if (direction.includes("s")) nextBottom = clamp(bottom + deltaY, top + minHeight, Math.min(top + maxHeight, viewportHeight - VIEWPORT_MARGIN));
  if (direction.includes("n")) nextTop = clamp(top + deltaY, Math.max(bottom - maxHeight, VIEWPORT_MARGIN), bottom - minHeight);
  return { x: nextLeft, y: nextTop, w: nextRight - nextLeft, h: nextBottom - nextTop };
}

export function useDockGeometry(open: boolean) {
  const { geometry: savedGeometry, setGeometry } = useDockStore();
  const viewportKey = useSyncExternalStore(subscribeViewport, viewportSnapshot, () => "1280x900");
  const [viewportWidth, viewportHeight] = viewportKey.split("x").map(Number);
  const isDesktop = viewportWidth >= 640;

  const [liveGeometry, setLiveGeometryState] = useState<DockGeometry | null>(null);
  const liveGeometryRef = useRef<DockGeometry | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; startGeometry: DockGeometry } | null>(null);
  const resizeRef = useRef<{ direction: ResizeDirection; startX: number; startY: number; startGeometry: DockGeometry } | null>(null);

  const setLiveGeometry = useCallback((next: DockGeometry) => {
    liveGeometryRef.current = next;
    setLiveGeometryState(next);
  }, []);

  const geometry = useMemo(() => {
    if (liveGeometry) return liveGeometry;
    const width = viewportWidth > 0 ? viewportWidth : 1280;
    const height = viewportHeight > 0 ? viewportHeight : 900;
    return savedGeometry.x === 0 && savedGeometry.y === 0
      ? defaultGeometry(width, height)
      : clampToViewport(savedGeometry, width, height);
  }, [liveGeometry, savedGeometry, viewportWidth, viewportHeight]);

  // Persist the first-open default once the dock opens on desktop.
  useEffect(() => {
    if (!open || !isDesktop) return;
    if (savedGeometry.x === 0 && savedGeometry.y === 0) {
      setGeometry(defaultGeometry(window.innerWidth, window.innerHeight));
    }
  }, [open, isDesktop, savedGeometry, setGeometry]);

  const commitLiveGeometry = useCallback(() => {
    const next = liveGeometryRef.current;
    if (!next) return;
    liveGeometryRef.current = null;
    setLiveGeometryState(null);
    setGeometry(next);
  }, [setGeometry]);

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
    setLiveGeometry(clampToViewport({
      ...dragRef.current.startGeometry,
      x: dragRef.current.startGeometry.x + deltaX,
      y: dragRef.current.startGeometry.y + deltaY,
    }, window.innerWidth, window.innerHeight));
  }
  function onHeaderPointerUp() {
    if (!dragRef.current) return;
    dragRef.current = null;
    commitLiveGeometry();
  }

  // --- resize from an edge or corner ---
  function onResizePointerDown(direction: ResizeDirection) {
    return (event: React.PointerEvent) => {
      event.stopPropagation();
      resizeRef.current = {
        direction,
        startX: event.clientX,
        startY: event.clientY,
        startGeometry: clampToViewport(geometry, window.innerWidth, window.innerHeight),
      };
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    };
  }
  function onResizePointerMove(event: React.PointerEvent) {
    const resize = resizeRef.current;
    if (!resize) return;
    const deltaX = event.clientX - resize.startX;
    const deltaY = event.clientY - resize.startY;
    setLiveGeometry(clampResize(resize.startGeometry, resize.direction, deltaX, deltaY, window.innerWidth, window.innerHeight));
  }
  function onResizePointerUp() {
    if (!resizeRef.current) return;
    resizeRef.current = null;
    commitLiveGeometry();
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
      onPointerCancel: onResizePointerUp,
    }),
  };
}
