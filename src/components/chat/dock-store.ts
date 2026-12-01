"use client";

/**
 * Dock store — floating panel geometry, open state and language preference.
 * Persisted to localStorage so the panel keeps its position/size and context
 * across navigation (the dock itself is mounted once in the root layout).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ChatLanguage } from "@/lib/chat-i18n";

export type DockGeometry = { x: number; y: number; w: number; h: number };

export const DOCK_MIN_W = 340;
export const DOCK_MIN_H = 420;

type DockState = {
  open: boolean;
  language: ChatLanguage;
  geometry: DockGeometry;
  setOpen: (open: boolean) => void;
  setLanguage: (l: ChatLanguage) => void;
  setGeometry: (g: DockGeometry) => void;
};

export const useDockStore = create<DockState>()(
  persist(
    (set) => ({
      open: false,
      language: "en",
      geometry: { x: 0, y: 0, w: 400, h: 560 }, // x/y resolved on first open (viewport-relative default)
      setOpen: (open) => set({ open }),
      setLanguage: (language) => set({ language }),
      setGeometry: (geometry) => set({ geometry }),
    }),
    { name: "rumahiq-ai-dock" },
  ),
);
