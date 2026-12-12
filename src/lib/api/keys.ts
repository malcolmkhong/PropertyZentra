import { createHash, randomBytes, timingSafeEqual } from "crypto";

/**
 * API key generation and verification.
 *
 * Plaintext format: rq_live_<8-hex-prefix>_<48-hex-secret>
 * Only the SHA-256 hash is persisted; the prefix column enables lookup and
 * gives the admin console a safe identifier to display.
 */

const API_KEY_NAMESPACE = "rq_live";

export type GeneratedKey = {
  /** Full plaintext — shown to the admin exactly once at creation time. */
  plaintext: string;
  /** Display/lookup prefix, e.g. rq_live_a1b2c3d4 */
  prefix: string;
  /** sha256 hex digest of the plaintext — the only persisted form. */
  hash: string;
};

export function generateApiKey(): GeneratedKey {
  const prefixPart = randomBytes(4).toString("hex");
  const secret = randomBytes(24).toString("hex");
  const plaintext = `${API_KEY_NAMESPACE}_${prefixPart}_${secret}`;
  return { plaintext, prefix: `${API_KEY_NAMESPACE}_${prefixPart}`, hash: hashApiKey(plaintext) };
}

export function hashApiKey(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

/** Extract the lookup prefix from a plaintext key ("rq_live_<8hex>"). */
export function keyPrefixOf(plaintext: string): string {
  const parts = plaintext.split("_");
  return parts.length >= 3 ? parts.slice(0, 3).join("_") : plaintext;
}

/** Timing-safe comparison of two hex digests. */
export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}
