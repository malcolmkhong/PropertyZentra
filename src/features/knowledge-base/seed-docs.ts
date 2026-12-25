/**
 * [INPUT]: no runtime dependencies; defines built-in role-specific guidance drafts from current product behavior
 * [OUTPUT]: exports SEED_KNOWLEDGE_DOCUMENTS used by importSeedDocuments()
 * [POS]: seed manifest of src/features/knowledge-base; imported as DRAFT for admin review, never auto-published
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

export type SeedKnowledgeDocument = {
  title: string;
  scope: "MEMBER" | "AGENT" | "ADMIN" | "ORG";
  sourcePath: string;
  accessLevel: "role";
  text: string;
};

export const SEED_KNOWLEDGE_DOCUMENTS: readonly SeedKnowledgeDocument[] = [
  {
    title: "PropertyZentra member help",
    scope: "MEMBER",
    sourcePath: "builtin/member-help",
    accessLevel: "role",
    text: [
      "PropertyZentra helps signed-in members search property listings, compare areas, save searches and keep a home-search profile.",
      "Saved home-search memory stores preferences such as budget, preferred area, property type and must-have features. Automatic suggestions stay as drafts until the member confirms them on the account memory page.",
      "AI memory is optional. Members control it through AI & data consent and can edit or forget saved facts, or forget facts learned from one chat, at any time.",
      "AI answers about live listings, prices, rates, approvals or private account data use live tools, not knowledge-base documents. When no verified guidance matches, the assistant says so instead of inventing a policy.",
    ].join("\n\n"),
  },
  {
    title: "PropertyZentra agent help",
    scope: "AGENT",
    sourcePath: "builtin/agent-help",
    accessLevel: "role",
    text: [
      "Approved agents use PropertyZentra to manage listings, enquiries, leads and client follow-ups.",
      "Agent private memory belongs to the signed-in agent. Agency shared memory is available only through an approved agency membership, enabled agency sharing and explicit per-agent permission; changes to shared memory are audited.",
      "Agency proposals remain drafts until a permitted member confirms them. Read-only agency facts cannot be edited or deleted without sharing permission.",
      "AI answers about listings, leads, prices or private records use live tools. Approved guidance answers cite their source title, version and date.",
    ].join("\n\n"),
  },
  {
    title: "PropertyZentra admin operations",
    scope: "ADMIN",
    sourcePath: "builtin/admin-help",
    accessLevel: "role",
    text: [
      "Administrators review pending approvals, AI provider configuration, consent-gated governance data and platform operations.",
      "Memory governance reads require a support reason and respect the account owner's Internal AI processing consent; edits and deletions are audited and memory values are masked in exports.",
      "Knowledge-base guidance requires an import, review and publish flow. Archived or stale documents stop answering until they are republished or rolled back to an approved version.",
      "Every AI answer must use this turn's tool results or open cards as backing. Missing source guidance is reported honestly and never replaced with an invented policy.",
    ].join("\n\n"),
  },
  {
    title: "PropertyZentra shared platform rules",
    scope: "ORG",
    sourcePath: "builtin/shared-rules",
    accessLevel: "role",
    text: [
      "PropertyZentra separates member, investor, agent and admin scopes. A fact learned in one assistant or private scope never merges into another private scope.",
      "Users control optional AI processing through consent. Withdrawing AI processing consent stops new AI processing; deletion requests remain available.",
      "Live property data must come from platform tools. Knowledge-base documents explain approved rules and help; they are not a substitute for current listings, prices, rates or approvals.",
      "When a tool or knowledge source is unavailable, the assistant reports the limitation and offers a next step instead of fabricating an answer.",
    ].join("\n\n"),
  },
];
