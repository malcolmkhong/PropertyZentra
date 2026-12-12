/**
 * TomTom's style document embeds the API key inside the tile, glyph and sprite
 * URL templates it returns. Those templates travel to the browser as part of the
 * style JSON, so the key has to be cut out before the body leaves the server —
 * the browser then asks our proxy for the tiles, which adds the key server-side.
 *
 * Pure string work, kept separate from the route so it can be tested directly.
 */

/** Remove every `key=…` parameter from a JSON document that holds TomTom URLs. */
export function stripTomTomApiKey(json: string): string {
  return json
    .replace(/[?&]key=[A-Za-z0-9_-]+/g, "")
    .replace(/\?&/g, "?")
    .replace(/&&/g, "&");
}

/** True when the text still carries a TomTom API key. */
export function containsTomTomApiKey(text: string): boolean {
  return /[?&]key=[A-Za-z0-9_-]{8,}/.test(text);
}
