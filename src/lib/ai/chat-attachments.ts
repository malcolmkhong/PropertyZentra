/**
 * [INPUT]: depends on prompt-safety inspection and the shared chat message length limit
 * [OUTPUT]: exports MAX_CHAT_ATTACHMENTS, ChatAttachmentInput and parseAttachments()
 * [POS]: pure request-boundary validation for chat file attachments; rejects unsafe names, oversized totals and flagged injection before any storage or provider call
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { CHAT_MESSAGE_MAX_LENGTH } from "@/lib/chat/chat-i18n";
import { inspectUntrustedInput } from "@/lib/ai/prompt-safety";

export const MAX_CHAT_ATTACHMENTS = 3;
export type ChatAttachmentInput = { name: string; text: string };

const ATTACHMENT_NAME_SAFE = /^[^\u0000-\u001F\u007F<>:"/\\|?*]{1,120}$/u;

/** Validate client attachments and screen each file text before it can enter a prompt block. */
export function parseAttachments(
  raw: unknown,
  remainingChars: number,
): { ok: true; attachments: ChatAttachmentInput[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, attachments: [] };
  if (!Array.isArray(raw)) return { ok: false, error: "attachments must be a list of files." };
  if (raw.length > MAX_CHAT_ATTACHMENTS) return { ok: false, error: `At most ${MAX_CHAT_ATTACHMENTS} files can be attached.` };
  const attachments: ChatAttachmentInput[] = [];
  let used = 0;
  for (const item of raw) {
    if (!item || typeof item !== "object") return { ok: false, error: "Each attachment needs a name and text." };
    const { name: rawName, text: rawText } = item as { name?: unknown; text?: unknown };
    if (typeof rawName !== "string" || typeof rawText !== "string") return { ok: false, error: "Each attachment needs a name and text." };
    const name = rawName.normalize("NFKC").trim();
    if (!ATTACHMENT_NAME_SAFE.test(name)) return { ok: false, error: "Each attachment needs a safe file name." };
    if (!rawText.trim()) return { ok: false, error: "An attachment is empty." };
    const screened = inspectUntrustedInput("attachment", rawText, remainingChars - used, { strict: true });
    if (!screened.ok) return { ok: false, error: screened.reason };
    used += screened.text.length;
    if (used > remainingChars) {
      return { ok: false, error: `message is too long (max ${CHAT_MESSAGE_MAX_LENGTH.toLocaleString("en-MY")} characters, attachments included)` };
    }
    attachments.push({ name, text: screened.text });
  }
  return { ok: true, attachments };
}
