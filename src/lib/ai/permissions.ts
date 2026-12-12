/**
 * Server-side helpers over the AI permission catalog (DB access lives here,
 * keeping permission-catalog.ts importable from client components).
 */
import { db } from "@/lib/core/db";
import { DEFAULT_MATRIX, MATRIX_SETTING_KEY, parseMatrix, type MatrixDecision } from "./permission-catalog";

export { catalogItem } from "./permission-catalog";

async function readMatrix(): Promise<Record<string, MatrixDecision>> {
  const row = await db.setting.findUnique({ where: { key: MATRIX_SETTING_KEY }, select: { value: true } });
  return parseMatrix(row?.value);
}

/** Look up one catalog entry's decision. */
export async function decide(catalogId: string): Promise<MatrixDecision> {
  const matrix = await readMatrix();
  return matrix[catalogId] ?? DEFAULT_MATRIX[catalogId] ?? "FORBIDDEN";
}
