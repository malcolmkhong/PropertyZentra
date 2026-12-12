/** Admin transactions manager: shared types and form defaults. */
import { NO_SELECTION } from "@/lib/core/format";

export const PAGE_SIZE = 20;

export type { AreaOption } from "@/components/admin/area-select";

export type TransactionListItem = {
  id: string;
  date: string;
  price: number;
  psf: number;
  size: number;
  propertyType: string;
  tenure: string | null;
  bedrooms: number | null;
  address: string | null;
  projectName: string | null;
  areaId: string | null;
  areaName: string | null;
  state: string | null;
  source: string;
  isSample: boolean;
};

export type ApiTransaction = TransactionListItem & { area?: { name: string } | null };

/** List row from an API item (flattens the nested relation names). */
export function toTransactionListItem(apiTransaction: ApiTransaction): TransactionListItem {
  const { area, ...rest } = apiTransaction;
  return { ...rest, areaName: apiTransaction.areaName ?? area?.name ?? null };
}

export type TransactionFormState = {
  date: string;
  price: string;
  size: string;
  propertyType: string;
  tenure: string;
  bedrooms: string;
  address: string;
  projectName: string;
  areaId: string;
  state: string;
  source: string;
  isSample: boolean;
};

export type SetTransactionField = <K extends keyof TransactionFormState>(key: K, value: TransactionFormState[K]) => void;

export const EMPTY_FORM: TransactionFormState = {
  date: "",
  price: "",
  size: "",
  propertyType: "CONDOMINIUM",
  tenure: "FREEHOLD",
  bedrooms: "",
  address: "",
  projectName: "",
  areaId: NO_SELECTION,
  state: "",
  source: "NAPIC (sample)",
  isSample: true,
};
