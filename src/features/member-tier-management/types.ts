/** Tier definitions are stored as settings, never hardcoded in UI. */
export type TierInfo = {
  label: string;
  summary: string;
  benefits: string[];
  next?: string;
  nextHow?: string;
};

export type TierCatalog = Record<"USER" | "AGENT", Record<string, TierInfo>>;

export function emptyTierInfo(label: string): TierInfo {
  return { label, summary: "Your current access level.", benefits: [], next: undefined, nextHow: undefined };
}
