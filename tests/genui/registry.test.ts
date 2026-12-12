/**
 * Registry contract (GENUI-DESIGN.md §3.10, §8.1) over every registered component, plus the
 * presenter pipeline (src/lib/genui/present.ts) with inline test specs.
 *
 * Fixtures: tests/genui/fixtures/<tool>[.<case>].json — `{ tool, args, role, result }` for an
 * executed tool, `{ tool, args, role, outcome: "PROPOSED" | "PENDING_APPROVAL", action }` for a
 * prepared change, or a bare ToolResult (tool = file name).
 */
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "fs";
import path from "path";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { z } from "zod";
import { TOOLS, toolByName } from "@/lib/ai/tools/catalog";
import type { ActorRole } from "@/lib/ai/assistants/types";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { COMPONENT_SPECS } from "@/lib/genui/registry";
import { loadBlockView } from "@/components/genui/views";
import { withBlockProviders } from "./fixtures/render-context";
import {
  SECRET_RESULT_TOOLS,
  defaultOptions,
  jsonBytes,
  mergeProps,
  present,
  resolveView,
  skeletonFor,
  sourceFor,
  specIndex,
} from "@/lib/genui/present";
import {
  ACTION_CARD_COMPONENT,
  ANY_TOOL,
  DATA_TABLE_COMPONENT,
  GENUI_LIMITS,
  UI_SHOW_TOOL,
  defineComponent,
  isComponentId,
  type AnyComponentSpec,
  type PresentInput,
} from "@/lib/genui/types";

const LANGUAGES: ChatLanguage[] = ["en", "zh", "ms"];
const ALL_ROLES: ActorRole[] = ["ADMIN", "AGENT", "USER"];
const FIXTURE_DIR = path.join(import.meta.dir, "fixtures");
/** Small integers a presenter may derive itself (counts, positions, page sizes). */
const DERIVED_INT_MAX = 50;

type Fixture = { name: string; input: Omit<PresentInput, "language"> };

function loadFixtures(): Fixture[] {
  let files: string[] = [];
  try {
    files = readdirSync(FIXTURE_DIR).filter((file) => file.endsWith(".json"));
  } catch {
    return [];
  }
  return files.map((file) => {
    const raw = JSON.parse(readFileSync(path.join(FIXTURE_DIR, file), "utf8")) as Record<string, any>;
    const wrapped = "result" in raw || "action" in raw;
    const tool = wrapped ? String(raw.tool) : file.split(".")[0];
    const outcome = wrapped && (raw.outcome === "PROPOSED" || raw.outcome === "PENDING_APPROVAL") ? raw.outcome : "EXECUTED";
    return {
      name: file,
      input: {
        tool,
        args: (wrapped ? raw.args : undefined) ?? {},
        role: (wrapped ? raw.role : undefined) ?? "USER",
        outcome,
        ...(outcome === "EXECUTED" ? { result: wrapped ? raw.result : raw } : { action: raw.action }),
      },
    };
  });
}

/** The fixtures a spec's sources apply to (exact tool, or the wildcard rules of data-table / action-card). */
function fixturesFor(spec: AnyComponentSpec, fixtures: Fixture[]): Fixture[] {
  return fixtures.filter(({ input }) => {
    const source = sourceFor(spec, input.tool, input.role);
    if (!source) return false;
    // model-only components share ui_show: each takes only the fixtures that name it
    if (source.tool === UI_SHOW_TOOL) return input.args.component === spec.id;
    if (source.tool !== ANY_TOOL) return input.outcome === "EXECUTED" || spec.id === ACTION_CARD_COMPONENT;
    if (spec.id === ACTION_CARD_COMPONENT) return input.outcome !== "EXECUTED";
    return input.outcome === "EXECUTED" && (input.result?.table?.rows.length ?? 0) > 0;
  });
}

/** Every number in a value, including numbers written inside strings ("RM 1,200,000" → 1200000); a hyphen joining a word or number ("logs-2026-12-07") is no minus sign. */
function numbersIn(value: unknown, out = new Set<number>()): Set<number> {
  if (typeof value === "number") out.add(value);
  else if (typeof value === "string") for (const token of value.replace(/(\d),(?=\d{3})/g, "$1").match(/(?<!\w)-?\d+(?:\.\d+)?|\d+(?:\.\d+)?/g) ?? []) out.add(Number(token));
  else if (Array.isArray(value)) value.forEach((item) => numbersIn(item, out));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => numbersIn(item, out));
  return out;
}

/** Numbers in props that appear nowhere in the fixture (the "no invented data" rule). */
function inventedNumbers(props: unknown, fixture: Fixture): number[] {
  const known = numbersIn(fixture.input);
  return [...numbersIn(props)].filter((n) => !known.has(n) && !(Number.isInteger(n) && Math.abs(n) <= DERIVED_INT_MAX));
}

/** The contract problems of one spec (empty = OK). */
function specProblems(spec: AnyComponentSpec, fixtures: Fixture[]): string[] {
  const problems: string[] = [];
  const problem = (text: string) => problems.push(`${spec.id}: ${text}`);
  if (!isComponentId(spec.id)) problem("id is not kebab-case");
  if (!Number.isInteger(spec.version) || spec.version < 1) problem("version must be an integer ≥ 1");
  if (!spec.whenToUse.trim() || spec.whenToUse.length > GENUI_LIMITS.whenToUseMaxChars) problem(`whenToUse must be 1–${GENUI_LIMITS.whenToUseMaxChars} chars`);
  for (const lang of LANGUAGES) if (!spec.title[lang]?.trim()) problem(`title missing in ${lang}`);
  for (const size of ["narrow", "regular", "wide"] as const) if (!spec.variants[size]?.trim()) problem(`variant ${size} not documented`);
  if (!(spec.limits.maxBytes > 0 && spec.limits.maxBytes <= GENUI_LIMITS.storedPropsMaxBytes)) problem("limits.maxBytes out of range");
  if (spec.roles.length === 0) problem("no roles");
  if (spec.sources.length === 0) problem("no sources");
  if (spec.autoMerge && !spec.merge) problem("autoMerge needs merge()");

  const sourceRoles = new Set<ActorRole>();
  for (const source of spec.sources) {
    if (source.tool === ANY_TOOL) {
      if (spec.id !== DATA_TABLE_COMPONENT && spec.id !== ACTION_CARD_COMPONENT) problem(`only ${DATA_TABLE_COMPONENT} / ${ACTION_CARD_COMPONENT} may bind "${ANY_TOOL}"`);
      ALL_ROLES.forEach((role) => sourceRoles.add(role));
      continue;
    }
    if (source.tool === UI_SHOW_TOOL) {
      ALL_ROLES.forEach((role) => sourceRoles.add(role));
      continue;
    }
    const tool = toolByName(source.tool);
    if (!tool) {
      problem(`source tool ${source.tool} is not in the catalog`);
      continue;
    }
    if (SECRET_RESULT_TOOLS.includes(source.tool) || (tool.secretArgs?.length ?? 0) > 0) problem(`source tool ${source.tool} handles secrets`);
    for (const role of source.roles ?? tool.roles) if (tool.roles.includes(role)) sourceRoles.add(role);
    for (const role of source.roles ?? []) if (!tool.roles.includes(role)) problem(`source ${source.tool} role ${role} cannot call the tool`);
  }
  for (const role of spec.roles) if (!sourceRoles.has(role)) problem(`role ${role} reaches none of the source tools`);

  for (const [name, action] of Object.entries(spec.actions)) {
    if (action.kind === "rerun") {
      const tool = toolByName(action.tool);
      if (tool?.effect !== "read") problem(`rerun ${name} must target a read tool (${action.tool})`);
      for (const arg of action.allowArgs) if (tool && !new RegExp(`\\b${arg}\\b`).test(tool.argsHint)) problem(`rerun ${name}: ${arg} is not an argument of ${action.tool}`);
    }
    if (action.kind === "propose" && toolByName(action.tool)?.effect !== "write") problem(`propose ${name} must target a write tool (${action.tool})`);
    if (action.kind === "prompt") for (const lang of LANGUAGES) if (!action.template[lang]?.trim()) problem(`prompt ${name} template missing in ${lang}`);
  }

  const covered = fixturesFor(spec, fixtures);
  if (covered.length === 0) problem("no fixture in tests/genui/fixtures for any of its sources");
  for (const fixture of covered) {
    for (const language of LANGUAGES) {
      const input: PresentInput = { ...fixture.input, language };
      const source = sourceFor(spec, input.tool, input.role)!;
      const out = source.present(input, defaultOptions(spec));
      if (!out) {
        // declining is fine when the pipeline shows the result's table instead (data-table fallback)
        // or when the tool's default chain shows it with another component (property_get: listing-detail / listing-compare)
        if (!input.result?.table?.rows.length && !present(input, resolveView(input.tool, input.role, undefined), [])) problem(`${fixture.name}: presenter returned null`);
        break;
      }
      const parsed = spec.props.safeParse(out.props);
      if (!parsed.success) {
        problem(`${fixture.name}: props fail the schema (${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message})`);
        break;
      }
      if (jsonBytes(parsed.data) > spec.limits.maxBytes) problem(`${fixture.name}: props over limits.maxBytes`);
      if (!spec.fallback(parsed.data, language).trim()) problem(`${fixture.name}: empty fallback in ${language}`);
      const replay = spec.replay(parsed.data, null);
      if (!replay.trim() || replay.length > GENUI_LIMITS.replayMaxChars) problem(`${fixture.name}: replay must be 1–${GENUI_LIMITS.replayMaxChars} chars`);
      const invented = language === "en" ? inventedNumbers(parsed.data, fixture) : [];
      if (invented.length > 0) problem(`${fixture.name}: numbers not in the tool result: ${invented.slice(0, 5).join(", ")}`);
    }
  }
  return problems;
}

const fixtures = loadFixtures();

describe("registry contract", () => {
  test("component ids are unique", () => {
    const ids = COMPONENT_SPECS.map((spec) => spec.id);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });

  test("at most one default component per tool and role", () => {
    const clashes = TOOLS.flatMap((tool) =>
      ALL_ROLES.flatMap((role) => {
        const defaults = COMPONENT_SPECS.filter((spec) => spec.sources.some((source) => source.tool === tool.name && source.default && spec.roles.includes(role) && (!source.roles || source.roles.includes(role))));
        return defaults.length > 1 ? [`${tool.name}/${role}: ${defaults.map((spec) => spec.id).join(", ")}`] : [];
      }),
    );
    expect(clashes).toEqual([]);
  });

  for (const spec of COMPONENT_SPECS) {
    test(`${spec.id}: spec, sources, actions, fixtures`, () => {
      expect(specProblems(spec, fixtures)).toEqual([]);
    });

    test(`${spec.id}: view and skeleton render`, async () => {
      const view = loadBlockView(spec.id);
      expect(view).toBeDefined();
      const { View, Skeleton } = await view!;
      for (const fixture of fixturesFor(spec, fixtures)) {
        const input: PresentInput = { ...fixture.input, language: "en" };
        const out = sourceFor(spec, input.tool, input.role)!.present(input, defaultOptions(spec));
        if (!out) continue; // declined (table fallback) — checked by the contract test above
        const props = spec.props.parse(out.props);
        const block = { id: "blk_test", alias: "b1", component: spec.id, version: spec.version, rev: 1, seq: 0, status: "ready" as const, owner: { kind: "turn" as const, step: 0 }, props, fallback: spec.fallback(props, "en") };
        const onAction = async () => ({ ok: true as const });
        const render = (lang: ChatLanguage, expanded: boolean, readOnly: boolean) =>
          renderToString(withBlockProviders(createElement(View, { block, props, state: null, lang, role: input.role, expanded, readOnly, onAction }), lang));
        expect(() => render("en", false, true)).not.toThrow();
        expect(() => render("zh", true, false)).not.toThrow();
        const skeleton = skeletonFor(spec, input.tool, input.args, defaultOptions(spec)) ?? {};
        expect(() => renderToString(withBlockProviders(createElement(Skeleton, { props: skeleton, lang: "en" })))).not.toThrow();
      }
    });
  }
});

// ---------------------------------------------------------------- the checker itself and the pipeline (inline specs)

const cardsProps = z.object({ items: z.array(z.object({ slug: z.string(), price: z.number() })), expected: z.number().optional() });
type CardsProps = z.infer<typeof cardsProps>;
const cardsOptions = z.object({ highlight: z.array(z.string()).max(3).optional() });
type CardsOptions = z.infer<typeof cardsOptions>;

const cardsSpec = defineComponent<CardsProps, CardsOptions>({
  id: "test-cards",
  version: 1,
  title: { en: "Listings", zh: "房源", ms: "Senarai" },
  whenToUse: "Listings a search found.",
  props: cardsProps,
  options: cardsOptions,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{
    tool: "property_search",
    default: true,
    skeleton: (args) => ({ expected: Number(args.limit ?? 8) }),
    checkOptions: (input, options) => (options.highlight ?? []).every((slug) => JSON.stringify(input.result?.data ?? null).includes(`"${slug}"`)),
    present: (input) => {
      const items = (input.result?.data as { items?: CardsProps["items"] } | undefined)?.items;
      return Array.isArray(items) ? { props: { items }, empty: items.length === 0 } : null;
    },
  }],
  actions: { more: { kind: "rerun", tool: "property_search", allowArgs: ["offset"] } },
  variants: { narrow: "carousel", regular: "2 columns", wide: "3 columns" },
  limits: { maxItems: 20, maxBytes: 4096 },
  fallback: (props, lang) => `${props.items.length} listings (${lang})`,
  replay: (props) => `test-cards (${props.items.length} listings)`,
  merge: (current, incoming) => ({ items: [...current.items, ...incoming.items] }),
});

const tableProps = z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.union([z.string(), z.number()]))) });
type TableProps = z.infer<typeof tableProps>;
const tableSpec = defineComponent<TableProps>({
  id: DATA_TABLE_COMPONENT,
  version: 1,
  title: { en: "Table", zh: "表格", ms: "Jadual" },
  whenToUse: "Any result table.",
  props: tableProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: ANY_TOOL, present: (input) => (input.result?.table?.rows.length ? { props: input.result.table } : null) }],
  actions: {},
  variants: { narrow: "scroll", regular: "table", wide: "table" },
  limits: { maxBytes: 8192 },
  fallback: (props) => props.columns.join(" | "),
  replay: (props) => `data-table (${props.rows.length} rows)`,
});

const cardProps = z.object({ approvalId: z.string() });
const actionSpec = defineComponent<z.infer<typeof cardProps>>({
  id: ACTION_CARD_COMPONENT,
  version: 1,
  title: { en: "Change", zh: "更改", ms: "Perubahan" },
  whenToUse: "A prepared change.",
  props: cardProps,
  roles: ["ADMIN", "AGENT", "USER"],
  sources: [{ tool: ANY_TOOL, present: (input) => (input.action ? { props: { approvalId: input.action.approvalId } } : null) }],
  actions: {},
  variants: { narrow: "card", regular: "card", wide: "card" },
  limits: { maxBytes: 2048 },
  fallback: (props) => `Change ${props.approvalId}`,
  replay: () => "action-card",
});

const specs = specIndex([cardsSpec, tableSpec, actionSpec]);
const searchResult = { summary: "2 listings", data: { kind: "property_cards", items: [{ slug: "a", price: 500000 }, { slug: "b", price: 750000 }] } };
const input = (over: Partial<PresentInput> = {}): PresentInput => ({ tool: "property_search", args: { limit: 8 }, outcome: "EXECUTED", result: searchResult, role: "USER", language: "en", ...over });

describe("contract checker", () => {
  const fixture: Fixture = { name: "inline.json", input: { tool: "property_search", args: {}, role: "USER", outcome: "EXECUTED", result: searchResult } };

  test("a valid spec passes", () => {
    expect(specProblems(cardsSpec, [fixture])).toEqual([]);
  });

  test("broken specs are reported", () => {
    const broken = { ...cardsSpec, id: "Bad_Id", version: 0, whenToUse: "", sources: [{ tool: "no_such_tool", present: () => null }], actions: { save: { kind: "propose" as const, tool: "property_search" } } };
    const problems = specProblems(broken, [fixture]).join("\n");
    for (const text of ["kebab-case", "version", "whenToUse", "not in the catalog", "must target a write tool", "no fixture"]) expect(problems).toContain(text);
  });

  test("autoMerge without merge() is reported", () => {
    expect(specProblems({ ...cardsSpec, autoMerge: true, merge: undefined }, [fixture]).join("\n")).toContain("autoMerge needs merge()");
  });

  test("invented numbers are reported", () => {
    const inventing = { ...cardsSpec, sources: [{ ...cardsSpec.sources[0], present: () => ({ props: { items: [{ slug: "a", price: 999999 }] } }) }] };
    expect(specProblems(inventing, [fixture]).join("\n")).toContain("999999");
  });
});

describe("present pipeline", () => {
  test("no view → the tool's default component, with skeleton props from the args", () => {
    const choice = resolveView("property_search", "USER", undefined, specs);
    expect(choice.kind).toBe("component");
    if (choice.kind !== "component") return;
    expect(choice.spec.id).toBe("test-cards");
    expect(choice.requested).toBe(false);
    expect(skeletonFor(choice.spec, "property_search", { limit: 4 }, choice.options)).toEqual({ expected: 4 });
    const block = present(input(), choice, [], specs);
    expect(block?.status).toBe("ready");
    expect(block?.fallback).toBe("2 listings (en)");
  });

  test('"none", valid and invalid views', () => {
    expect(resolveView("property_search", "USER", "none", specs).kind).toBe("none");
    const valid = resolveView("property_search", "USER", { component: "test-cards", options: { highlight: ["a"] }, into: "b1" }, specs);
    expect(valid).toMatchObject({ kind: "component", requested: true, into: "b1", options: { highlight: ["a"] } });
    for (const bad of [{ component: "nope" }, { component: "test-cards", options: { highlight: [1] } }, { component: "test-cards", into: "x" }, { component: ACTION_CARD_COMPONENT }, 42]) {
      expect(resolveView("property_search", "USER", bad, specs)).toMatchObject({ kind: "component", requested: false, fallback: true });
    }
    expect(resolveView("bank_rates_get", "USER", { component: "test-cards" }, specs)).toMatchObject({ kind: "default", fallback: true });
    expect(resolveView("bank_rates_get", "USER", { component: DATA_TABLE_COMPONENT }, specs)).toMatchObject({ kind: "component", requested: true });
  });

  test("options that reference values outside the result fall back (uiFallback)", () => {
    const choice = resolveView("property_search", "USER", { component: "test-cards", options: { highlight: ["zzz"] } }, specs);
    const block = present(input(), choice, [], specs);
    expect(block?.spec.id).toBe("test-cards");
    expect(block?.uiFallback).toBe(true);
  });

  test("empty results, tables, secrets, proposals and errors", () => {
    const choice = resolveView("property_search", "USER", undefined, specs);
    expect(present(input({ result: { summary: "none", data: { items: [] } } }), choice, [], specs)?.status).toBe("empty");
    const table = { columns: ["Bank", "Rate"], rows: [["HSBC", "3.70%"]] };
    expect(present(input({ tool: "bank_rates_get", result: { summary: "", table } }), resolveView("bank_rates_get", "USER", undefined, specs), [], specs)?.spec.id).toBe(DATA_TABLE_COMPONENT);
    // a malformed result for the cards → the table it also has
    expect(present(input({ result: { summary: "", data: "oops", table } }), choice, [], specs)?.spec.id).toBe(DATA_TABLE_COMPONENT);
    expect(present(input({ result: { summary: "", data: "oops" } }), choice, [], specs)).toBeNull();
    expect(present(input({ tool: "api_key_create", result: { summary: "", table } }), { kind: "component", spec: tableSpec, options: {}, requested: true }, [], specs)).toBeNull();
    const masked = present(input({ tool: "bank_rates_get", result: { summary: "", table: { columns: ["Key"], rows: [["sk-secret-123"]] } } }), { kind: "default" }, ["sk-secret-123"], specs);
    expect(JSON.stringify(masked?.props)).not.toContain("sk-secret-123");
    const action = { approvalId: "ap1", state: "PROPOSED" as const, tool: "property_update", title: "Update", needsApproval: false, preview: { changes: [], notes: [] }, createdAt: "2026-12-07T00:00:00Z" };
    expect(present(input({ tool: "property_update", outcome: "PROPOSED", result: undefined, action }), { kind: "none" }, [], specs)?.props).toEqual({ approvalId: "ap1" });
    expect(present(input(), { kind: "none" }, [], specs)).toBeNull();
  });

  test("a throwing presenter never fails the step", () => {
    const throwing = { ...cardsSpec, sources: [{ ...cardsSpec.sources[0], present: () => { throw new Error("boom"); } }] };
    expect(present(input(), { kind: "component", spec: throwing, options: {}, requested: false }, [], specs)).toBeNull();
  });

  test("merge (view.into) and the size cap", () => {
    const merged = mergeProps(cardsSpec, { items: [{ slug: "a", price: 1 }] }, { items: [{ slug: "b", price: 2 }] }, "en");
    expect(merged).toEqual({ props: { items: [{ slug: "a", price: 1 }, { slug: "b", price: 2 }] }, fallback: "2 listings (en)" });
    const many = { items: Array.from({ length: 200 }, (_, i) => ({ slug: `slug-${i}`, price: i })) };
    expect(mergeProps(cardsSpec, many, many, "en")).toBeNull();
    expect(mergeProps(tableSpec, { columns: [], rows: [] }, { columns: [], rows: [] }, "en")).toBeNull();
  });
});
