/** Answer text of the AI dock: enum codes the model copied into a markdown table shown with their labels. */
import { enumCodeLabel } from "@/lib/core/format";

/** Enum codes the model copied into a markdown table ("| HSBC | CONVENTIONAL |") shown with their labels; other text is untouched. */
export function readableMarkdownTables(markdown: string): string {
  return markdown.replace(/^[ \t]*\|.*\|[ \t]*$/gm, (row) => row.replace(/\|([ \t]*)([A-Z][A-Z0-9_]{2,})([ \t]*)(?=\|)/g, (cell, before: string, code: string, after: string) => `|${before}${enumCodeLabel(code)}${after}`));
}
