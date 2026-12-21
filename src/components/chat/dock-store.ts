"use client";

/**
 * Dock store — floating panel geometry, open state and language preference.
 * Persisted to localStorage so the panel keeps its position/size and context
 * across navigation (the dock itself is mounted once in the root layout).
 * `linkedChat` is a chat another part of the page asked the dock to open (Approval Center →
 * "Open chat"); it is not persisted.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

export type DockGeometry = { x: number; y: number; w: number; h: number };

export const DOCK_MIN_W = 360;
export const DOCK_MIN_H = 460;
export const DOCK_MAX_W = 760;
export const DOCK_MAX_H = 860;

/** Query parameter of a link that opens the dock on a chat (/admin/approvals?aiChat=<sessionId>). */
export const LINKED_CHAT_PARAM = "aiChat";

type DockState = {
  open: boolean;
  language: ChatLanguage;
  geometry: DockGeometry;
  /** a chat to open (`request` changes on every request, so the same chat can be asked for again) */
  linkedChat: { sessionId: string; request: number } | null;
  setOpen: (open: boolean) => void;
  setLanguage: (language: ChatLanguage) => void;
  setGeometry: (geometry: DockGeometry) => void;
  /** Opens the dock on this chat — no page load needed. */
  openChat: (sessionId: string) => void;
};

export const useDockStore = create<DockState>()(
  persist(
    (set) => ({
      open: false,
      language: "en",
      geometry: { x: 0, y: 0, w: 520, h: 720 }, // x/y resolved on first open (viewport-relative default)
      linkedChat: null,
      setOpen: (open) => set({ open }),
      setLanguage: (language) => set({ language }),
      setGeometry: (geometry) => set({ geometry }),
      openChat: (sessionId) => set({ open: true, linkedChat: { sessionId, request: Date.now() } }),
    }),
    {
      name: "propertyzentra-ai-dock",
      partialize: ({ open, language, geometry }) => ({ open, language, geometry }),
    },
  ),
);
