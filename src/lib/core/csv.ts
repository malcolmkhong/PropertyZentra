/**
 * [INPUT]: depends on no runtime modules
 * [OUTPUT]: exports csvCell() and buildCsv() for admin data exports
 * [POS]: shared CSV serializer; escapes RFC 4180 cells and neutralises spreadsheet formulas
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */

/** One CSV cell; prefixes formula-leading text so spreadsheets do not execute it. */
export function csvCell(value: unknown): string {
  const text = value instanceof Date ? value.toISOString() : value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** Full CSV document with BOM and CRLF rows. */
export function buildCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))];
  return `\uFEFF${lines.join("\r\n")}`;
}
