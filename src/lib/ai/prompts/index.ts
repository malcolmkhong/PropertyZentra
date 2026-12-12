/**
 * System prompts of the chat assistants.
 *
 * Public entry point only: engine, tests and callers import from here.
 * `core/` holds universal protocol/honesty rules; `member/`, `agent/` and `admin/` own role text.
 */
export { buildSystemPrompt } from "./build";
export { languageReminder } from "./core/language";
export type { SystemPromptInput, PromptSection, RolePrompt } from "./types";
