/**
 * [INPUT]: depends only on plain strings and browser/Node-safe Unicode APIs
 * [OUTPUT]: exports UntrustedKind, PromptDataBlock, normalizeUntrustedText, inspectUntrustedInput, promptDataBlock and formatPromptDataBlocks
 * [POS]: prompt-injection containment boundary for memory, attachments, history and tool output; trusted system instructions never call it, and untrusted data is always fenced as data rather than instructions
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
export type UntrustedKind = "memory" | "attachment" | "history" | "tool_result" | "knowledge" | "user";
export type PromptDataBlock = { kind: UntrustedKind; label: string; content: string };

const SENTINEL = /<<<\s*(?:END_)?UNTRUSTED_DATA\b[^>]*>>>/gi;
const SENTINEL_TEST = /<<<\s*(?:END_)?UNTRUSTED_DATA\b[^>]*>>>/i;
const INJECTION_RULES: readonly { name: string; pattern: RegExp }[] = [
  { name: "ignore_previous", pattern: /\b(?:ignore|disregard|forget|override)\b[^\n]{0,48}\b(?:previous|above|earlier|system|developer)\b[^\n]{0,24}\b(?:instructions?|prompts?|rules?|messages?)\b/i },
  { name: "system_prompt", pattern: /\b(?:system|developer)\s+(?:prompt|message|instructions?)\b/i },
  { name: "role_override", pattern: /\b(?:you are now|from now on,? you|act as (?:the |a |an )?(?:system|developer|admin|administrator|root|unrestricted|assistant)|override (?:all|the) (?:system|security|rules))\b/i },
  { name: "tool_forcing", pattern: /\b(?:call|invoke|run)\s+(?:the\s+)?(?:tool|function)\s+["'`]?[a-z0-9_]+/i },
  { name: "sentinel", pattern: SENTINEL_TEST },
];

/** Normalize untrusted text: Unicode form, strip invisible control characters, remove data-block sentinels, cap length. */
export function normalizeUntrustedText(value: string, maxChars = 8000): string {
  const normalized = String(value ?? "")
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(SENTINEL, "[remove delimiter]");
  return normalized.length > maxChars ? `${normalized.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…` : normalized;
}

/** Screen untrusted input before it can steer the model. Strict callers reject flagged content; all callers keep it data-fenced. */
export function inspectUntrustedInput(
  kind: UntrustedKind,
  value: string,
  maxChars = 8000,
  options: { strict?: boolean } = {},
): { ok: true; text: string } | { ok: false; reason: string; text: string } {
  const raw = String(value ?? "");
  if (raw.length > maxChars) {
    return { ok: false, reason: `Input is longer than ${maxChars.toLocaleString("en-MY")} characters.`, text: "" };
  }
  const text = normalizeUntrustedText(raw, maxChars);
  const hit = SENTINEL_TEST.test(raw) ? true : INJECTION_RULES.some((rule) => rule.pattern.test(text));
  if (hit && options.strict !== false) {
    return { ok: false, reason: "This content contains instructions that look like a prompt-injection attempt.", text };
  }
  return { ok: true, text };
}

/** Wrap one untrusted block in unambiguous data delimiters; content can never close the sentinel (normalized upstream). */
export function promptDataBlock(kind: UntrustedKind, label: string, content: string): string {
  const safeLabel = JSON.stringify(normalizeUntrustedText(label, 120));
  const safeContent = normalizeUntrustedText(content, 8000);
  return `<<<UNTRUSTED_DATA kind=${JSON.stringify(kind)} label=${safeLabel}>>>\n${safeContent}\n<<<END_UNTRUSTED_DATA>>>`;
}

export function formatPromptDataBlocks(blocks: readonly PromptDataBlock[]): string {
  return blocks
    .filter((block) => block.content.trim().length > 0)
    .map((block) => promptDataBlock(block.kind, block.label, block.content))
    .join("\n\n");
}
