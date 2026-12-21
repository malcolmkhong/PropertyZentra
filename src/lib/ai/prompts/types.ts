/**
 * [INPUT]: depends on chat language, assistant profile enums, tool catalog and actor role types
 * [OUTPUT]: exports SystemPromptInput, PromptSection and RolePrompt contracts
 * [POS]: type layer of the system-prompt builder; trusted inputs only, with no memory or attachment fields
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Types shared by the system-prompt builder and the role prompt folders.
 */
import type { ChatLanguage } from "@/lib/ai/chat-language";
import type { AssistantKey, ConfirmChanges } from "@/lib/ai/assistants/types";
import type { ToolDef } from "@/lib/ai/tools/catalog";
import type { ActorRole } from "@/lib/ai/tools/executors";

export type SystemPromptInput = {
  assistant: AssistantKey;
  /** display name of the assistant (profile name) */
  assistantName: string;
  /** the role the assistant's tools run as */
  role: ActorRole;
  /** the signed-in account's own role (differs from `role` for staff on the member assistant) */
  accountRole?: ActorRole;
  /** the administrator's extra instructions (profile.instructions) */
  instructions?: string;
  /** the tools switched on for this assistant (profile tools ∩ role reach) */
  tools: ToolDef[];
  confirmChanges: ConfirmChanges;
  language: ChatLanguage;
  userName: string;
  creditsLine: string;
  /** the current time (default now) — today's date is stated in Malaysia time */
  now?: Date;
};

/** A role prompt owns only role-specific text; shared protocol text lives in `core/`. */
export type RolePrompt = {
  persona: string;
  scope: string;
  roleIntro: string;
  facts: readonly string[];
  staffNote?: (accountRole: ActorRole | undefined) => string | undefined;
};

/** One line of a system prompt, or a blank separator. */
export type PromptSection = string;
