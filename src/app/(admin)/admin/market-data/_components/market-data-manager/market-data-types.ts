/** Admin market-data manager: shared types, form defaults and scope labels / badge styles. */

export const PAGE_SIZE = 20;

export type MarketDataListItem = {
  id: string;
  period: string;
  scope: string;
  scopeValue: string;
  medianPrice: number;
  medianPsf: number;
  volume: number;
  yoyChange: number | null;
  source: string;
  verified: boolean;
  updatedAt: string;
};

export type MarketDataFormState = {
  period: string;
  scope: string;
  scopeValue: string;
  medianPrice: string;
  medianPsf: string;
  volume: string;
  yoyChange: string;
  source: string;
  verified: boolean;
};

export type SetMarketDataField = <K extends keyof MarketDataFormState>(key: K, value: MarketDataFormState[K]) => void;

export const EMPTY_FORM: MarketDataFormState = {
  period: "",
  scope: "NATIONAL",
  scopeValue: "Malaysia",
  medianPrice: "",
  medianPsf: "",
  volume: "",
  yoyChange: "",
  source: "NAPIC (sample)",
  verified: false,
};

export const SCOPE_LABELS: Record<string, string> = {
  NATIONAL: "National",
  STATE: "State",
  AREA: "Area",
  TYPE: "Property type",
};

export const SCOPE_BADGE: Record<string, string> = {
  NATIONAL: "border-transparent bg-charcoal text-white",
  STATE: "",
  AREA: "border-bronze-light bg-bronze-50 text-bronze-dark",
  TYPE: "border-transparent bg-muted text-muted-foreground",
};
