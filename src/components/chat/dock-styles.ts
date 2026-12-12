/** Class names shared by the dock's parts. */

/** Header icon buttons: 32 px on desktop, 44 px tap targets on a phone (N14). */
export const HEADER_BUTTON = "size-8 text-muted-foreground hover:text-foreground max-sm:size-11";

/** Bronze primary button (Send, Submit / Confirm / Approve). */
export const BRONZE_BUTTON = "bg-bronze text-white hover:bg-bronze-dark";

/**
 * Visible keyboard focus for every plain link, button, select and focusable element inside the dock
 * and an expanded block (G16). The kit's components (data-slot) keep their own focus ring.
 */
export const FOCUS_SCOPE =
  "[&_:is(a,button,select,summary,[tabindex]):not([data-slot]):not([tabindex='-1']):focus-visible]:outline-2 [&_:is(a,button,select,summary,[tabindex]):not([data-slot]):not([tabindex='-1']):focus-visible]:outline-offset-2 [&_:is(a,button,select,summary,[tabindex]):not([data-slot]):not([tabindex='-1']):focus-visible]:outline-ring";
