/**
 * GenUI blocks of one chat turn (GENUI-DESIGN.md §3.1, §3.4, §3.6) — the turn-level builder the
 * engine drives. It owns the blocks of its tool steps while the turn is live (single-owner rule):
 *
 *   started(step, tool, args, view)   the view is resolved against the registry (requested `view`
 *                                     or the tool's default component; an invalid view falls back,
 *                                     `ui_fallback`); a known component reserves a skeleton (alias
 *                                     and seq in step order, status loading, rev 0) — not shown yet
 *   executing(step)                   the gate runs the tool now: the skeleton is shown (block_start).
 *                                     Never before the gate decided: a step the gate turns into a
 *                                     card (PROPOSED / PENDING) or refuses never shows a skeleton of
 *                                     its result component — its card is its only block
 *   finished(step, decision)          EXECUTED (skeleton shown first if it is not yet) / PROPOSED /
 *                                     PENDING → present() (tool data → props,
 *                                     zod, caps, masked, fallback text) → block_end; `view.into`
 *                                     (or any view without "into" of an `autoMerge` component, e.g.
 *                                     a chart; the target may still be loading in the same batch)
 *                                     merges into an earlier block of this turn → block_patch
 *                                     (`ui_merge`); a refused or failed step, or a result nothing
 *                                     can show, removes its skeleton (block_end status error; a
 *                                     skeleton never shown goes without an event)
 *   cancelAll()                       Stop: loading blocks end as cancelled (never stored; unshown
 *                                     skeletons go silently)
 *   finish(mentionedListings)         the final blocks in seq order (ready / empty), re-presented
 *                                     once with the listings the answer names (ordering, highlight)
 *
 * Earlier replies are never edited (§3.1): `view.into` naming a block of the previous reply makes a
 * NEW block (props merged) that `supersedes` it, and the `ui_show` step ({"block": "b1"}) shows a
 * previous block again the same way; `ui_show` {"component", "options"} makes a model-only block
 * (follow-ups …). Props never come from model tokens: only from the tool result of the same step
 * (present.ts), the merged blocks, or the copied earlier block. Ids, aliases ("b1") and seq are
 * allocated here in step order. Events go through the engine's `report`, which masks the turn's
 * secrets like every other progress event.
 *
 * Anchors (Phase 4 extra 2): the answer may place `[[b1]]` where a block of this reply belongs;
 * withBlockAnchors keeps the first anchor of each final block and removes the rest.
 */
import { mergeProps, newBlockId, present, resolveView, skeletonFor, type SpecIndex, type ViewChoice } from "@/lib/genui/present";
import { CHIP_MAX_CHARS, MAX_CHIPS } from "@/components/genui/blocks/follow-ups/spec";
import type { AnswerView } from "@/lib/ai/chat-protocol";
import { ACTION_CARD_COMPONENT, GENUI_LIMITS, UI_SHOW_TOOL, blockAlias, type BlockSource, type BlockStatus, type BlockStreamEvent, type GenUiCheck, type PresentInput, type UiBlock } from "@/lib/genui/types";
import type { GateDecision } from "@/lib/ai/tools/gate";
import type { ActorRole, ToolArgs } from "@/lib/ai/tools/executors";
import type { ChatLanguage } from "@/lib/chat/chat-i18n";

/** A block of this turn as it is stored with the reply (`source` for reruns and audit; args masked). */
export type TurnBlock = UiBlock & { source: BlockSource | null };
/** A block of the previous reply (loaded with the history). */
export type PriorBlock = UiBlock & { source?: BlockSource | null };

export type TurnBlocksOptions = {
  /** the assistant's actor role (components and sources are filtered by it) */
  role: ActorRole;
  language: ChatLanguage;
  /** the engine's progress reporter (secret-masked) */
  report: (event: BlockStreamEvent) => void;
  /** a GenUI engine check fired (stored in meta.engineChecks) */
  onCheck: (check: GenUiCheck) => void;
  /** the turn's secret values so far (the list grows as steps run) */
  secrets: string[];
  /** the previous reply's blocks (re-show, update) */
  priorBlocks?: readonly PriorBlock[];
  /** the component registry (tests pass their own) */
  specs?: SpecIndex;
};

export type TurnBlocks = {
  started(step: number, tool: string, args: ToolArgs, view: unknown): void;
  /** the gate decided to run the step's tool now: its skeleton is shown (block_start) */
  executing(step: number): void;
  /** the outcome of a `ui_show` step (it never reaches the gate) */
  uiShowDecision(step: number): GateDecision;
  finished(step: number, decision: GateDecision): void;
  /** what the model is told about the step's block ("shown to the user as b1 listing-cards"), or "" */
  noteFor(step: number): string;
  /** the alias of the block that shows the step's result (its own, the one it merged into, or the identical one) */
  aliasFor(step: number): string | undefined;
  /** the step's result came out empty (no rows) */
  endedEmpty(step: number): boolean;
  /** the turn's blocks so far (final ones) */
  current(): readonly TurnBlock[];
  /**
   * A block the answer text asked for with protocol JSON ({"component": "loan-calculator", …}):
   * presented from the latest step of this turn whose tool the component can show; false when none can.
   */
  showInAnswer(step: number, view: AnswerView): boolean;
  cancelAll(): void;
  finish(mentionedListings?: string[]): TurnBlock[];
};

type Entry = {
  block: TurnBlock;
  /** the presenter input and view of the step (re-presented once the answer names listings) */
  presented?: { input: PresentInput; choice: ViewChoice };
  /** a later step merged into this block, or it copies / merges an earlier reply's block */
  merged?: true;
  /** a reserved skeleton the client has not seen yet (no block_start): the gate has not decided to run the step */
  unshown?: true;
  /** reserved, but never shown as a skeleton: the component has no skeleton shape and may decline the result (market-trend → market-kpis) */
  quiet?: true;
};

type PendingStep = {
  tool: string;
  args: ToolArgs;
  choice: ViewChoice;
  skeleton?: Entry;
  /** merge into this block of the turn */
  into?: Entry;
  /** a new block that updates this block of the previous reply */
  supersede?: PriorBlock;
  /** ui_show {block}: show this block of the previous reply again */
  reshow?: PriorBlock;
  /** ui_show that cannot be done: the step's error */
  refusal?: string;
  /** ui_show of a data component: shown from a result of this message (the block's alias) */
  fromSteps?: string;
};

/** Blocks a later step may merge into or show again. */
const FINAL_STATUSES: readonly BlockStatus[] = ["ready", "empty", "done"];
/** Blocks stored with the reply: the final ones and those a background run still owns. */
const STORED_STATUSES: readonly BlockStatus[] = [...FINAL_STATUSES, "running"];
const DONT_REPEAT = "do not repeat its rows in the answer";
/** Blocks that are no result of a look-up (a later one of them does not hide an empty result). */
const QUIET_COMPONENTS: readonly string[] = ["follow-ups", ACTION_CARD_COMPONENT];

/**
 * The result a block shows, whatever its order: the same rows sorted another way (my_listings by
 * enquiries, then by price — qa-roles C3-3) are the same result. Arrays are compared as sets.
 */
export function sameResultKey(value: unknown): string {
  const canonical = (node: unknown, top = false): unknown => {
    if (Array.isArray(node)) return node.map((item) => canonical(item)).map((item) => JSON.stringify(item)).sort();
    if (node && typeof node === "object") {
      // how the rows are presented (order, title, highlight) is not the result
      const entries = Object.entries(node as Record<string, unknown>).filter(([key]) => !top || !PRESENTATION_KEYS.includes(key));
      return Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
    }
    return node;
  };
  return JSON.stringify(canonical(value, true));
}
const PRESENTATION_KEYS: readonly string[] = ["sort", "title", "highlight", "expected"];

/** The block as the client sees it (stream events and responses carry no `source`). */
export function clientBlock(block: TurnBlock): UiBlock {
  const { source: _source, ...rest } = block;
  void _source;
  return rest;
}

export function createTurnBlocks(options: TurnBlocksOptions): TurnBlocks {
  const { role, language, report, onCheck, specs } = options;
  const prior = options.priorBlocks ?? [];
  const entries: Entry[] = [];
  const pending = new Map<number, PendingStep>();
  const notes = new Map<number, string>();
  const stepAliases = new Map<number, string>();
  const emptySteps = new Set<number>();
  /** the presenter input of every executed step (a block the answer asks for is presented from it) */
  const stepInputs = new Map<number, PresentInput>();
  /** blocks created this turn (removed skeletons included): aliases and seq stay unique */
  let created = 0;

  type NewBlock = Pick<UiBlock, "component" | "version" | "status" | "props" | "fallback" | "owner"> & Partial<Pick<UiBlock, "state" | "supersedes">>;
  const add = (fields: NewBlock, source: BlockSource | null): Entry | undefined => {
    if (entries.length >= GENUI_LIMITS.blocksPerReply) return undefined;
    const seq = created++;
    const entry: Entry = { block: { id: newBlockId(), alias: blockAlias(seq + 1), rev: 0, seq, ...fields, source } };
    entries.push(entry);
    return entry;
  };
  const remove = (entry: Entry, status: "error" | "cancelled") => {
    entries.splice(entries.indexOf(entry), 1);
    if (entry.unshown) return; // the client never saw it
    report({ type: "block_end", block: clientBlock({ ...entry.block, rev: entry.block.rev + 1, status }) });
  };
  const end = (step: number, entry: Entry, note: string) => {
    report({ type: "block_end", block: clientBlock(entry.block) });
    notes.set(step, ` [${note.replace("{block}", `${entry.block.alias} ${entry.block.component}`)}: ${DONT_REPEAT}]`);
    stepAliases.set(step, entry.block.alias);
    if (entry.block.status === "empty") emptySteps.add(step);
    dropEarlierEmpty(entry);
  };
  /** A final block of the turn with exactly these props (a re-search that found the same rows). */
  const identical = (component: string, props: unknown, except?: Entry) => {
    const json = sameResultKey(props);
    return entries.find((entry) => entry !== except && entry.block.component === component && entry.block.status === "ready" && sameResultKey(entry.block.props) === json);
  };
  /** A block of results: earlier "nothing found" blocks of the turn are taken away now, before the answer (qa-admin AI-3). */
  const dropEarlierEmpty = (entry: Entry) => {
    if (entry.block.status !== "ready" || QUIET_COMPONENTS.includes(entry.block.component)) return;
    for (const empty of entries.filter((other) => other !== entry && other.block.status === "empty")) remove(empty, "error");
  };

  /** ui_show: re-show a previous block, or a model-only component (its source tool is ui_show). */
  const startUiShow = (step: number, args: ToolArgs) => {
    const base = { tool: UI_SHOW_TOOL, args, choice: { kind: "none" } as ViewChoice };
    if (typeof args.block === "string") {
      const earlier = prior.find((block) => block.alias === args.block && FINAL_STATUSES.includes(block.status));
      pending.set(step, earlier ? { ...base, reshow: earlier } : { ...base, refusal: `There is no block ${args.block} in your previous reply to show again.` });
      return;
    }
    const { fallback: _invalid, ...choice } = resolveView(UI_SHOW_TOOL, role, { component: args.component, options: args.options }, specs);
    void _invalid;
    if (choice.kind !== "component" || !choice.requested) {
      // a data component ("loan-calculator") is shown from a result of this message that can feed it (qa-roles C3-1)
      if (typeof args.component === "string" && showFromSteps(step, { component: args.component, options: args.options })) {
        pending.set(step, { ...base, fromSteps: stepAliases.get(step) ?? args.component });
        return;
      }
      onCheck("ui_fallback");
      pending.set(step, { ...base, refusal: `"${String(args.component)}" cannot be shown without data: use a component listed with tool ui_show, or the "view" of a tool call.` });
      return;
    }
    const skeleton = add({ component: choice.spec.id, version: choice.spec.version, status: "loading", props: skeletonFor(choice.spec, UI_SHOW_TOOL, args, choice.options) ?? {}, fallback: "", owner: { kind: "turn", step } }, { tool: UI_SHOW_TOOL, step, args });
    pending.set(step, { ...base, choice, ...(skeleton ? { skeleton } : {}) });
    if (skeleton) report({ type: "block_start", block: clientBlock(skeleton.block) });
  };

  /** The gate runs the step's tool: its reserved skeleton is shown (once). */
  const show = (step: number) => {
    const skeleton = pending.get(step)?.skeleton;
    if (!skeleton?.unshown || skeleton.quiet || !entries.includes(skeleton)) return;
    delete skeleton.unshown;
    report({ type: "block_start", block: clientBlock(skeleton.block) });
  };

  /** A data component shown from the latest result of this message it can present (ui_show of "loan-calculator", protocol JSON in the answer). */
  function showFromSteps(step: number, view: AnswerView): boolean {
    for (const input of [...stepInputs.values()].reverse()) {
      const { fallback, ...choice } = resolveView(input.tool, role, { component: view.component, options: view.options }, specs);
      if (fallback || choice.kind !== "component" || !choice.requested) continue;
      const presented = present(input, choice, options.secrets, specs);
      if (!presented || presented.spec.id !== view.component) continue;
      const shown = identical(presented.spec.id, presented.props);
      if (shown) {
        stepAliases.set(step, shown.block.alias);
        return true;
      }
      const entry = add({ component: presented.spec.id, version: presented.spec.version, status: presented.status, props: presented.props, fallback: presented.fallback, owner: { kind: "turn", step } }, { tool: input.tool, step, args: input.args });
      if (!entry) return false;
      entry.block = { ...entry.block, rev: 1 };
      end(step, entry, "shown to the user as {block}");
      return true;
    }
    return false;
  }
  return {
    started(step, tool, args, view) {
      if (tool === UI_SHOW_TOOL) return startUiShow(step, args);
      const { fallback, ...choice } = resolveView(tool, role, view, specs);
      if (fallback) onCheck("ui_fallback");
      const pendingStep: PendingStep = { tool, args, choice };
      pending.set(step, pendingStep);
      if (choice.kind !== "component") return;
      // a block still loading is a call of the same parallel batch: calls finish in call order, so it is final by then
      const mergeable = (entry: Entry) => entry.block.component === choice.spec.id && (FINAL_STATUSES.includes(entry.block.status) || entry.block.status === "loading");
      if (choice.into !== undefined) {
        // an earlier block of this turn with the same component that can merge …
        const target = entries.find((entry) => entry.block.alias === choice.into);
        if (target && choice.spec.merge && mergeable(target)) {
          pendingStep.into = target;
          return;
        }
        // … or a block of the previous reply: a new block that updates it
        const earlier = target ? undefined : prior.find((block) => block.alias === choice.into && block.component === choice.spec.id);
        if (earlier && choice.spec.merge) pendingStep.supersede = earlier;
        else onCheck("ui_fallback");
      } else if (choice.spec.autoMerge && choice.spec.merge) {
        // autoMerge (charts): a view without "into" (default or requested) joins the turn's latest block of that component — one chart, several series
        const target = entries.findLast(mergeable);
        if (target) {
          pendingStep.into = target;
          return;
        }
      }
      // reserved now (alias and seq in step order; a batch's autoMerge finds it) but shown only once the gate runs the tool
      // a component without a skeleton shape shows nothing until its final block (never a skeleton of another component)
      const shape = skeletonFor(choice.spec, tool, args, choice.options);
      pendingStep.skeleton = add({ component: choice.spec.id, version: choice.spec.version, status: "loading", props: shape ?? {}, fallback: "", owner: { kind: "turn", step } }, { tool, step, args });
      if (pendingStep.skeleton) pendingStep.skeleton.unshown = true;
      if (pendingStep.skeleton && !shape) pendingStep.skeleton.quiet = true;
    },

    executing: show,

    uiShowDecision(step) {
      const current = pending.get(step);
      if (!current || current.refusal) return { outcome: "ERROR", reason: current?.refusal ?? "Nothing to show." };
      if (current.reshow) return { outcome: "EXECUTED", result: { summary: `Shown again on the user's screen: ${current.reshow.component} of the previous reply.` } };
      if (current.fromSteps) return { outcome: "EXECUTED", result: { summary: `Shown on the user's screen as ${current.fromSteps} (${String(current.args.component)}), from a result of this message.` } };
      return { outcome: "EXECUTED", result: { summary: `Shown on the user's screen (${current.choice.kind === "component" ? current.choice.spec.id : "nothing"}).` } };
    },

    finished(step, decision) {
      // a gate (or stub) that did not report the run: the skeleton is shown now, before the final block
      if (decision.outcome === "EXECUTED") show(step);
      const current = pending.get(step);
      pending.delete(step);
      if (!current) return;
      if (decision.outcome === "ERROR" || decision.outcome === "FORBIDDEN") {
        if (current.skeleton) remove(current.skeleton, "error");
        return;
      }
      if (current.fromSteps) return; // its block was made when the step started
      if (current.reshow) {
        const earlier = current.reshow;
        const copy = add({ component: earlier.component, version: earlier.version, status: earlier.status, props: earlier.props, fallback: earlier.fallback, owner: { kind: "turn", step }, state: earlier.state ?? null, supersedes: earlier.id }, earlier.source ?? null);
        if (copy) {
          copy.merged = true;
          end(step, copy, `{block} shows ${earlier.alias} of your previous reply again`);
        }
        return;
      }
      const input: PresentInput = {
        tool: current.tool,
        args: current.args,
        outcome: decision.outcome,
        role,
        language,
        ...(decision.outcome === "EXECUTED"
          ? { result: { summary: decision.result.summary, data: decision.result.data, table: decision.result.table, images: decision.result.images, link: decision.result.link, running: decision.result.running } }
          : { action: decision.proposal }),
      };
      if (decision.outcome === "EXECUTED") stepInputs.set(step, input);
      const presented = present(input, current.choice, options.secrets, specs);
      if (!presented) {
        if (current.skeleton) remove(current.skeleton, "error");
        return;
      }
      if (presented.uiFallback) onCheck("ui_fallback");
      const target = current.into;
      // the target may have been removed meanwhile (an earlier call of the batch showed nothing)
      if (target && entries.includes(target) && FINAL_STATUSES.includes(target.block.status) && presented.spec.id === target.block.component) {
        const merged = mergeProps(presented.spec, target.block.props, presented.props, language);
        if (merged) {
          const rev = target.block.rev + 1;
          target.block = { ...target.block, rev, props: merged.props, fallback: merged.fallback };
          target.merged = true;
          report({ type: "block_patch", id: target.block.id, rev, set: { props: merged.props, fallback: merged.fallback } });
          notes.set(step, ` [added to ${target.block.alias} ${target.block.component} on the user's screen: ${DONT_REPEAT}]`);
          stepAliases.set(step, target.block.alias);
          onCheck("ui_merge");
          return;
        }
        if (current.choice.kind === "component" && current.choice.into !== undefined) onCheck("ui_fallback"); // an automatic merge that does not fit is no model error
      }
      // a background run (agent_run / workflow_run: running + data.runRef) owns its block from now on (§3.6)
      const runRef = decision.outcome === "EXECUTED" && decision.result.running ? (decision.result.data as { runRef?: unknown } | undefined)?.runRef : undefined;
      const owner: UiBlock["owner"] =
        decision.outcome !== "EXECUTED" ? { kind: "action", ref: decision.proposal.approvalId } : typeof runRef === "string" && runRef ? { kind: "run", ref: runRef } : { kind: "turn", step };
      const status: BlockStatus = owner.kind === "run" && presented.status === "ready" ? "running" : presented.status;
      let fields: Pick<UiBlock, "status" | "props" | "fallback" | "owner" | "supersedes"> = { status, props: presented.props, fallback: presented.fallback, owner };
      const earlier = current.supersede && presented.spec.id === current.supersede.component ? current.supersede : undefined;
      if (earlier) {
        // the previous reply's block updated: merged with this step's result into a new block
        const merged = mergeProps(presented.spec, earlier.props, presented.props, language);
        fields = { ...fields, ...(merged ? { props: merged.props, fallback: merged.fallback } : {}), supersedes: earlier.id };
        onCheck(merged ? "ui_merge" : "ui_fallback");
      }
      // a re-search that found exactly what an earlier block shows: no second block (qa-roles C6-1, qa-admin AI-4)
      const same = earlier ? undefined : identical(presented.spec.id, fields.props, current.skeleton);
      if (same && status === "ready") {
        if (current.skeleton) remove(current.skeleton, "error");
        notes.set(step, ` [same result as ${same.block.alias} ${same.block.component}, already on the user's screen: ${DONT_REPEAT}]`);
        stepAliases.set(step, same.block.alias);
        return;
      }
      // a shown skeleton of another component (market-trend → market-kpis) is not turned into this one: a new block replaces it
      let skeleton = current.skeleton;
      if (skeleton && !skeleton.unshown && skeleton.block.component !== presented.spec.id) {
        remove(skeleton, "error");
        skeleton = undefined;
      }
      const entry = skeleton ?? add({ ...fields, component: presented.spec.id, version: presented.spec.version }, { tool: current.tool, step, args: current.args });
      if (!entry) return;
      // an unshown skeleton (a card: the gate did not run the tool) becomes the card, its first and only event
      delete entry.unshown;
      entry.block = { ...entry.block, ...fields, component: presented.spec.id, version: presented.spec.version, rev: entry.block.rev + 1 };
      if (earlier) entry.merged = true;
      else entry.presented = { input, choice: current.choice };
      end(step, entry, earlier ? `shown to the user as {block}, replacing ${earlier.alias} of your previous reply` : "shown to the user as {block}");
    },

    noteFor(step) {
      return notes.get(step) ?? "";
    },

    aliasFor: (step) => stepAliases.get(step),
    endedEmpty: (step) => emptySteps.has(step),
    current: () => entries.filter((entry) => FINAL_STATUSES.includes(entry.block.status)).map((entry) => entry.block),

    showInAnswer: (step, view) => showFromSteps(step, view),

    cancelAll() {
      for (const entry of entries.filter((e) => e.block.status === "loading")) remove(entry, "cancelled");
      pending.clear();
    },

    finish(mentionedListings) {
      if (mentionedListings && mentionedListings.length > 0) {
        for (const entry of entries) {
          const { presented } = entry;
          if (!presented || entry.merged || presented.input.outcome !== "EXECUTED") continue;
          const again = present({ ...presented.input, mentionedListings }, presented.choice, options.secrets, specs);
          if (!again || again.spec.id !== entry.block.component || again.status !== entry.block.status) continue;
          if (JSON.stringify(again.props) === JSON.stringify(entry.block.props)) continue;
          entry.block = { ...entry.block, props: again.props, fallback: again.fallback, rev: entry.block.rev + 1 };
        }
      }
      return entries.filter((entry) => STORED_STATUSES.includes(entry.block.status)).map((entry) => entry.block);
    },
  };
}

/** `[[b1]]`: where block b1 of this reply belongs in the answer (agreed with the dock). */
const BLOCK_ANCHOR = /\[\[(b[1-9]\d{0,2})\]\]/g;

const tidy = (text: string) => text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();

/** The answer with the first anchor of each block of this reply kept; unknown and repeated anchors removed. */
export function withBlockAnchors(text: string, blocks: readonly Pick<UiBlock, "alias">[]): string {
  if (!text.includes("[[")) return text;
  const aliases = new Set(blocks.map((block) => block.alias));
  const used = new Set<string>();
  return tidy(
    // an empty anchor ("[[]]", "[[ ]]") names no block
    text.replace(/\[\[\s*\]\]/g, "").replace(BLOCK_ANCHOR, (anchor, alias: string) => {
      if (!aliases.has(alias) || used.has(alias)) return "";
      used.add(alias);
      return anchor;
    }),
  );
}

/** `[[ask: q1 | q2 | q3]]` in the answer: the next questions the model suggests (a follow-ups block). */
const ASK_MARKER = /\[\[\s*ask\s*[:：]\s*((?:(?!\]\])[\s\S])*)\]\]/gi;

/** The answer without its `[[ask: …]]` marker (up to "]]", so "[project name]" inside does not cut it — qa-admin N1), and the suggested questions: at most 3 that fit a chip, placeholders ("[project name]") dropped. */
export function withoutAskMarker(text: string): { text: string; chips: string[] } {
  if (!text.includes("[[")) return { text, chips: [] };
  const chips: string[] = [];
  const rest = text.replace(ASK_MARKER, (_marker, list: string) => {
    if (chips.length === 0) chips.push(...list.split(/\s*[|｜]\s*/).map((chip) => chip.replace(/\s+/g, " ").trim()).filter((chip) => chip.length >= 2 && chip.length <= CHIP_MAX_CHARS && !ASKS_THE_USER.test(chip) && !/[[\]<>{}]/.test(chip)));
    return "";
  });
  return { text: tidy(rest), chips: [...new Set(chips)].slice(0, MAX_CHIPS) };
}

/** A chip is sent as the USER's message: one that asks the user ("Is RM 6,500 gross or net?", "Do you have a car loan?") is dropped (qa-genui I5). */
const ASKS_THE_USER = /\b(?:you|your|yours|anda|awak|kamu)\b|你|您|^(?:is|are|do|does|did|was|were) (?:it|this|that|rm)\b/i;

/** A block's noun followed by "above" ("the charts above", "the table above"). */
const ABOVE_BLOCK = /\b(charts?|graphs?|tables?|maps?|lists?|comparison|cards?|figures|blocks?|tiles|form)\s+above\b/gi;
/** "the card below" in a sentence about a change to review, confirm or approve: those cards are always above the answer. */
const CARD_BELOW = /\b(cards?)\s+below\b/gi;
const CHANGE_CARD_WORDS = /\b(?:review|confirm|approv|submit|cancel|deny|prepared)/i;

/**
 * Where the dock draws a reply's parts (English answers): blocks without an anchor AFTER the
 * answer — "the chart above" becomes "the chart below" (answers with an anchor place their blocks
 * themselves); confirmation cards ABOVE it (this turn's at the top of the reply, earlier ones in
 * earlier replies) — "review it in the card below" becomes "…card above" (qa-admin AI-10).
 */
export function withBlockPlacement(text: string, blocks: readonly Pick<UiBlock, "component">[], preparedChanges: boolean): string {
  let placed = text.replace(/[^.!?\n]*\bcards?\s+below\b[^.!?\n]*/gi, (sentence) => (CHANGE_CARD_WORDS.test(sentence) ? sentence.replace(CARD_BELOW, (_phrase, noun: string) => `${noun} above`) : sentence));
  if (!/\babove\b/i.test(placed) || /\[\[b\d/.test(placed)) return placed;
  if (!blocks.some((block) => block.component !== ACTION_CARD_COMPONENT)) return placed;
  return placed.replace(ABOVE_BLOCK, (phrase, noun: string) => (preparedChanges && /^cards?$/i.test(noun) ? phrase : `${noun} below`));
}

/** Nouns the answer uses for a block that may be missing: "the calculator below" with no calculator (qa-roles C3-6). */
const BLOCK_NOUNS: readonly { noun: RegExp; components: readonly string[] }[] = [
  { noun: /\bcalculators?\b/i, components: ["loan-calculator", "bank-rates"] },
  { noun: /\b(?:charts?|graphs?)\b/i, components: ["market-trend"] },
  { noun: /\bmaps?\b/i, components: ["map-markers"] },
];

/** Sentences that point the user to a block ("…in the calculator below") the reply does not have are taken out. */
export function withoutMissingBlockRefs(text: string, blocks: readonly Pick<UiBlock, "component">[]): string {
  const shown = new Set(blocks.map((block) => block.component));
  const missing = BLOCK_NOUNS.filter((entry) => !entry.components.some((component) => shown.has(component)));
  if (missing.length === 0 || !/\b(?:below|above)\b/i.test(text)) return text;
  const kept = text.replace(/[^.!?\n]*\b(?:below|above)\b[^.!?\n]*[.!?]?/gi, (sentence) => (missing.some((entry) => entry.noun.test(sentence)) ? "" : sentence));
  return tidy(kept);
}

/** The answer without anchors (history replay, plain text). */
export function withoutBlockAnchors(text: string): string {
  return text.includes("[[") ? tidy(text.replace(BLOCK_ANCHOR, "")) : text;
}
