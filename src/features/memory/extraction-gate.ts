/**
 * [INPUT]: no runtime dependencies; reads user message text
 * [OUTPUT]: exports shouldExtractImplicitMemory()
 * [POS]: pure provider-call gate for src/features/memory; extraction.ts calls it after explicit deterministic extraction, and tests import it without Prisma
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

const FIRST_PERSON = /\b(?:i|i'm|i am|my|we|we're|our)\b/i;
const DURABLE_SIGNAL = /\b(?:remember|prefer|prefers|preferred|like|likes|love|loves|hate|hates|avoid|avoids|want|wants|need|needs|looking\s+for|searching\s+for|budget|price\s+range|target|limit|based\s+in|living\s+in|live\s+in|working\s+in|work\s+in|usually|always|never|must\s+have|deal\s+breaker|requirement|constraint|family|kids|children|commute|workplace|investment|goal)\b/i;
const CORRECTION = /\b(?:actually|instead|change\s+(?:it|that|my)|make\s+(?:it|that))\b/i;
const CALL_ME = /\bcall\s+me\b/i;

/** Cheap local check: skip provider extraction for greetings and transient questions. */
export function shouldExtractImplicitMemory(userText: string): boolean {
  const text = String(userText ?? "").replace(/\s+/g, " ").trim();
  if (text.length < 8) return false;
  if (CALL_ME.test(text)) return true;
  if (FIRST_PERSON.test(text) && DURABLE_SIGNAL.test(text)) return true;
  return CORRECTION.test(text) && /[a-z\d]{3,}/i.test(text);
}
