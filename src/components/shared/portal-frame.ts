/**
 * Page frame of a portal with the side menu card (member area /account, Agent Hub /agent) — plain
 * constants, usable from server layouts and client shells alike (portal-sidebar.tsx is a client file).
 *
 * - `data-portal-frame` on the frame makes the page always keep the scrollbar's space (globals.css),
 *   so the centred frame never shifts sideways between short and long pages.
 * - The frame has 2rem padding on top: the menu sticks exactly where it starts (top 2rem) and is never
 *   taller than the window.
 * - The content column is at least as tall as the menu, so the menu cannot scroll away on a short page.
 */
export const PORTAL_FRAME_ATTR = { "data-portal-frame": "" } as const;
export const PORTAL_SIDEBAR_PLACEMENT = "lg:sticky lg:top-8 lg:max-h-[calc(100vh-4rem)]";
export const PORTAL_CONTENT_MIN_HEIGHT = "lg:min-h-[calc(100vh-4rem)]";
