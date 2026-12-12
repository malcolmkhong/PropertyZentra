/**
 * The TomTom proxy must not hand the API key to the browser: TomTom's style
 * document embeds it inside every tile URL template.
 */
import { describe, expect, test } from "bun:test";
import { containsTomTomApiKey, stripTomTomApiKey } from "@/lib/map/tomtom/sanitize";

describe("stripTomTomApiKey", () => {
  test("removes the key from a tile URL template", () => {
    const style = {
      sources: {
        vectorTiles: {
          tiles: ["https://a.api.tomtom.com/maps/orbis/map-display/tile/{z}/{x}/{y}.pbf?apiVersion=1&key=yRczIvmVrqW0MnjmvZwwKdems8eapV5f"],
        },
      },
    };
    const out = stripTomTomApiKey(JSON.stringify(style));
    expect(out).not.toContain("yRczIvmVrqW0MnjmvZwwKdems8eapV5f");
    expect(out).toContain("apiVersion=1");
    expect(containsTomTomApiKey(out)).toBe(false);
  });

  test("removes the key when it is the only parameter", () => {
    expect(stripTomTomApiKey("https://x.test/a.pbf?key=abcdef123456")).toBe("https://x.test/a.pbf");
  });

  test("keeps the other parameters and leaves a clean URL", () => {
    const out = stripTomTomApiKey("https://x.test/a.pbf?apiVersion=1&key=abcdef123456&tags=flow");
    expect(out).toBe("https://x.test/a.pbf?apiVersion=1&tags=flow");
    expect(out).not.toContain("?&");
    expect(out).not.toContain("&&");
  });

  test("text without a key is untouched", () => {
    expect(stripTomTomApiKey("https://x.test/a.pbf?apiVersion=1")).toBe("https://x.test/a.pbf?apiVersion=1");
  });
});
