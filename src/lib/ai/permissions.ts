/**
 * Server-side helpers over the AI permission catalog (DB access lives here,
 * keeping permission-catalog.ts importable from client components).
 */
import { db } from "@/lib/db";
import {
  DEFAULT_MATRIX,
  MATRIX_SETTING_KEY,
  parseMatrix,
  catalogItem,
  CATALOG,
  type CatalogItem,
  type MatrixDecision,
} from "./permission-catalog";

export {
  CATALOG,
  CATALOG_DOMAINS,
  DEFAULT_MATRIX,
  MATRIX_SETTING_KEY,
  catalogItem,
  parseMatrix,
} from "./permission-catalog";
export type { CatalogItem, MatrixDecision, CatalogRole } from "./permission-catalog";

export async function readMatrix(): Promise<Record<string, MatrixDecision>> {
  const row = await db.setting.findUnique({ where: { key: MATRIX_SETTING_KEY }, select: { value: true } });
  return parseMatrix(row?.value);
}

/** Look up one catalog entry's decision. */
export async function decide(catalogId: string): Promise<MatrixDecision> {
  const matrix = await readMatrix();
  return matrix[catalogId] ?? DEFAULT_MATRIX[catalogId] ?? "FORBIDDEN";
}
