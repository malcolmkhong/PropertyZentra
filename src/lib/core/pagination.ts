/** Page / pageSize query parameters of the paginated list routes (admin, public and /api/v1). */
export type Pagination = { page: number; pageSize: number; skip: number };

/**
 * Reads `page` (≥ 1, default 1) and `pageSize` (1…maxPageSize, default defaultPageSize) from the
 * query string; invalid values fall back to the defaults. `skip` is the Prisma offset for the page.
 */
export function readPagination(
  searchParams: URLSearchParams,
  { defaultPageSize, maxPageSize }: { defaultPageSize: number; maxPageSize: number },
): Pagination {
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "", 10) || 1);
  const pageSize = Math.min(maxPageSize, Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "", 10) || defaultPageSize));
  return { page, pageSize, skip: (page - 1) * pageSize };
}
