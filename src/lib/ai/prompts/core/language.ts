/** Reply language rules. The latest message wins; the reminder is appended to the wire message. */
import type { ChatLanguage } from "@/lib/ai/chat-language";

export const LANGUAGE_DIRECTIVE: Record<ChatLanguage, string> = {
  en: "Reply in English — the language of the user's latest message — even when earlier messages were in Malay or Chinese.",
  zh: "用中文（简体）回复——这是用户最新消息使用的语言，即使之前的消息使用其他语言。专有名词（如品牌、地区名）可保留英文。",
  ms: "Balas dalam Bahasa Melayu — bahasa mesej terbaru pengguna — walaupun mesej sebelum ini dalam bahasa lain. Istilah teknikal boleh dikekalkan dalam bahasa Inggeris.",
};

const LANGUAGE_REMINDER: Record<ChatLanguage, string> = {
  en: "[Platform: answer this message in English.]",
  zh: "[平台：请用中文回答这条消息。]",
  ms: "[Platform: jawab mesej ini dalam Bahasa Melayu.]",
};

export function languageReminder(language: ChatLanguage): string {
  return LANGUAGE_REMINDER[language];
}
