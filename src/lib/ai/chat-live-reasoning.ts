/**
 * The provider's reasoning while one completion runs, for the dock's live view (`reasoning_delta`
 * events): leading blank space dropped, known secrets masked and cut at the same length as the
 * stored reasoning. A run of key-like characters (letters, digits, `_ - .`) at the end is held back
 * until it is complete, so a secret is never passed on before it can be recognised and masked.
 */
import { maskSecrets } from "@/lib/ai/tools/executors";

/** Characters a secret (API key) may consist of — held back at the end of the text so far. */
const KEY_LIKE_TAIL = /[\w.-]+$/;

export function liveReasoning(maxChars: number, secrets: string[], send: (text: string) => void) {
  let raw = "";
  let sent = "";
  const pass = (complete: boolean) => {
    if (sent.length >= maxChars) return;
    const masked = maskSecrets(raw.trimStart(), secrets).slice(0, maxChars);
    const ready = complete || masked.length >= maxChars ? masked : masked.replace(KEY_LIKE_TAIL, "");
    if (ready.length <= sent.length || !ready.startsWith(sent)) return;
    send(ready.slice(sent.length));
    sent = ready;
  };
  return {
    /** one chunk of reasoning as the provider sent it */
    push: (chunk: string) => {
      raw += chunk;
      pass(false);
    },
    /** the completion is over: pass on what was held back */
    flush: () => pass(true),
  };
}
