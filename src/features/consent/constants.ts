/**
 * [INPUT]: no runtime dependencies; shared consent keys and policy version
 * [OUTPUT]: exports CONSENT_TYPES, ConsentType, DEFAULT_CONSENT_STATUS, CONSENT_POLICY_VERSION and CONSENT_LABELS
 * [POS]: client-safe consent vocabulary; consent services, account UI, admin audit and browser consent cookie import this module so every surface uses one list
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export const CONSENT_TYPES = [
  "AI_MEMORY",
  "AI_PRODUCT_ANALYSIS",
  "AI_PROCESSING_INTERNAL",
  "MODEL_TRAINING",
  "CROSS_BORDER_AI",
  "WEB_ANALYTICS",
  "SESSION_REPLAY",
  "AI_CONTENT_DIAGNOSTICS",
] as const;

export type ConsentType = (typeof CONSENT_TYPES)[number];

/** Consent defaults: only operational processing is on at sign-up; optional uses require an explicit opt-in. */
export const DEFAULT_CONSENT_STATUS: Record<ConsentType, "ACTIVE" | "WITHDRAWN"> = {
  AI_MEMORY: "WITHDRAWN",
  AI_PRODUCT_ANALYSIS: "WITHDRAWN",
  AI_PROCESSING_INTERNAL: "ACTIVE",
  MODEL_TRAINING: "WITHDRAWN",
  CROSS_BORDER_AI: "ACTIVE",
  WEB_ANALYTICS: "WITHDRAWN",
  SESSION_REPLAY: "WITHDRAWN",
  AI_CONTENT_DIAGNOSTICS: "WITHDRAWN",
};

/** The policy version new consents are recorded under. */
export const CONSENT_POLICY_VERSION = "2026-12-28";

export const CONSENT_LABELS: Record<ConsentType, { title: string; description: string }> = {
  AI_MEMORY: { title: "AI memory", description: "Let the assistant remember saved facts and preferences for your account. Agents may also use agency-shared memory where available." },
  AI_PRODUCT_ANALYSIS: { title: "AI usage analytics", description: "Keep identifiable AI usage records, such as model, tokens, cost and latency, to improve answers and services." },
  AI_PROCESSING_INTERNAL: { title: "Internal AI processing", description: "Process your requests to run the assistant." },
  MODEL_TRAINING: { title: "Model training", description: "Allow your data to help improve models." },
  CROSS_BORDER_AI: { title: "Cross-border AI processing", description: "Required to send your message to the AI provider." },
  WEB_ANALYTICS: { title: "Website analytics", description: "Allow PostHog analytics for page views, visits, funnels and key actions, and Vercel Speed Insights for public-page speed and loading experience. No session recording." },
  SESSION_REPLAY: { title: "Session replay", description: "Allow masked recordings of public pages. Forms, login, account, admin, chat and payment pages are never recorded." },
  AI_CONTENT_DIAGNOSTICS: { title: "AI content diagnostics", description: "Allow AI prompts, answers and tool details to go to PostHog for debugging. Admin chats are never captured. Requires AI usage analytics." },
};
