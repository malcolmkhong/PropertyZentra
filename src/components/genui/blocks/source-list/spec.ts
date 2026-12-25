/**
 * [INPUT]: depends on zod and GenUI component contracts
 * [OUTPUT]: exports sourceListSpec and SourceItem props including optional date/scope citation fields
 * [POS]: GenUI specification for knowledge_search citation chips; pure props validation and replay
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { z } from "zod";
import { defineComponent, GENUI_LIMITS, type PresentInput, type PresentResult } from "@/lib/genui/types";

const sourceItem = z.object({
  sourceNumber: z.number().int().positive(),
  title: z.string().min(1).max(200),
  version: z.number().int().positive(),
  sourcePath: z.string().max(500).nullable(),
  sourceUrl: z.string().max(500).nullable(),
  date: z.string().max(40).nullable().optional(),
  scope: z.string().max(40).nullable().optional(),
});
export type SourceItem = z.infer<typeof sourceItem>;

const sourceListProps = z.object({ sources: z.array(sourceItem).max(5) });
export type SourceListProps = z.infer<typeof sourceListProps>;

function presentKnowledgeSearch(input: PresentInput): PresentResult<SourceListProps> {
  if (input.tool !== "knowledge_search" || input.outcome !== "EXECUTED") return null;
  const results = (input.result?.data as { results?: unknown } | undefined)?.results;
  if (!Array.isArray(results)) return null;
  const parsed = z.array(sourceItem).max(5).safeParse(results);
  if (!parsed.success || parsed.data.length === 0) return null;
  return { props: { sources: parsed.data } };
}

export const sourceListSpec = defineComponent<SourceListProps>({
  id: "source-list",
  version: 1,
  title: { en: "Sources", zh: "来源", ms: "Sumber" },
  whenToUse: "Citation chips for an answer that used approved knowledge documents; shown only from knowledge_search results.",
  props: sourceListProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: "knowledge_search", default: true, present: presentKnowledgeSearch }],
  actions: {},
  variants: {
    narrow: "one source per row with number, title and version",
    regular: "compact source chips in a row",
    wide: "source chips with source path when present",
  },
  limits: { maxItems: 5, maxBytes: GENUI_LIMITS.propsMaxBytes },
  fallback(props) {
    return ["Sources:", ...props.sources.map((s) => `[S${s.sourceNumber}] ${s.title} v${s.version}${s.date ? ` (${s.date.slice(0, 10)})` : ""}${s.sourcePath ? ` — ${s.sourcePath}` : ""}`)].join("\n");
  },
  replay(props) {
    return `sources ${props.sources.map((s) => `S${s.sourceNumber}:${s.title}`).join(", ")}`;
  },
});
