/**
 * The run's writer of its run-progress block (GENUI-DESIGN.md §3.6) — SERVER ONLY (store / DB);
 * never import it from a view. A copilot or workflow run started from the chat owns its block
 * ({kind:"run", ref}); the turn stores it with the reply, then only this writer changes it.
 *
 * - Every write is the run's whole current snapshot (props + status + fallback), so the store's
 *   rev order is the only order that matters and a retried write cannot mix two states.
 * - One write in flight per run; progress writes at least `throttleMs` apart (later progress
 *   replaces an unwritten one); the final snapshot is always the last write — progress after it
 *   is ignored.
 * - The block is stored only when the turn's reply is saved: until then the store finds no block
 *   and the writer retries with backoff, until `waitForBlockMs` after the run started (a stopped
 *   turn, a deleted chat, or a run started from an approved card in the Approval Center has no block).
 * - It never throws into the run and never makes the run wait (only `finish()` may be awaited, and
 *   it settles after the first attempt to write the final snapshot).
 */
import type { ChatLanguage } from "@/lib/chat/chat-i18n";
import { updateBlocksByOwner, type BlockChange } from "@/lib/genui/store";
import type { StoredBlock } from "@/lib/genui/types";
import { runBlockStatus, runProgressSpec, type RunProgressProps } from "./spec";
import { finishedRun, type RunOutcome } from "./progress";

export type RunBlockWriter = {
  readonly ref: string;
  /** the run's current snapshot (what the tool returns to the turn as its initial props) */
  snapshot(): RunProgressProps;
  /** a progress change; written soon (throttled), ignored after finish() */
  progress(update: (current: RunProgressProps) => RunProgressProps): void;
  /** the final change; resolves with the block id after the first write attempt (null: no block yet / failed) and keeps retrying in the background */
  finish(update: (current: RunProgressProps) => RunProgressProps): Promise<string | null>;
};

export type RunWriterDeps = {
  /** writes one change to every block the run owns; resolves with the written block ids ([] = no stored block) */
  write(ref: string, change: (current: StoredBlock) => BlockChange | null): Promise<string[]>;
  now(): number;
  sleep(ms: number): Promise<void>;
  throttleMs: number;
  retryMs: number;
  maxRetryMs: number;
  waitForBlockMs: number;
};

const LANGUAGES: readonly ChatLanguage[] = ["en", "zh", "ms"];

export const defaultRunWriterDeps: RunWriterDeps = {
  async write(ref, change) {
    const blocks = await updateBlocksByOwner({ kind: "run", ref }, change);
    return blocks.map((block) => block.id);
  },
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  throttleMs: 1_500,
  retryMs: 1_500,
  maxRetryMs: 20_000,
  // the chat route's maxDuration is 300 s: by then the reply holding the block is stored (or never will be)
  waitForBlockMs: 6 * 60_000,
};

/** The stored change for a snapshot: the reply's language (kept in the stored props) for the fallback text. */
export function runBlockChange(snapshot: RunProgressProps, current: Pick<StoredBlock, "props"> | null): BlockChange {
  const stored = (current?.props ?? null) as { lang?: unknown } | null;
  const lang = LANGUAGES.find((code) => code === stored?.lang) ?? snapshot.lang ?? "en";
  const props: RunProgressProps = { ...snapshot, lang };
  return { props, status: runBlockStatus(props), fallback: runProgressSpec.fallback(props, lang) };
}

const registry = globalThis as unknown as { __propertyzentraRunWriters?: Map<string, RunBlockWriter> };

function liveWriters(): Map<string, RunBlockWriter> {
  registry.__propertyzentraRunWriters ??= new Map();
  return registry.__propertyzentraRunWriters;
}

/** The writer of a run that is still being written (e.g. run_cancel marks "Cancelling…"). */
export function liveRunWriter(ref: string): RunBlockWriter | undefined {
  return liveWriters().get(ref);
}

/**
 * One final write for a run that no longer executes in this process (a stale RUNNING run closed by
 * run_cancel): its stored block, still running, gets the outcome. Never throws.
 */
export async function closeRunBlock(ref: string, outcome: RunOutcome, deps: Pick<RunWriterDeps, "write"> = defaultRunWriterDeps): Promise<void> {
  try {
    await deps.write(ref, (current) => {
      const stored = runProgressSpec.props.safeParse(current.props);
      if (!stored.success) return null;
      return runBlockChange(stored.data.phase === "running" ? finishedRun(stored.data, outcome) : stored.data, current);
    });
  } catch (error) {
    console.error("run-progress close", ref, error);
  }
}

export function createRunBlockWriter(ref: string, initial: RunProgressProps, deps: RunWriterDeps = defaultRunWriterDeps): RunBlockWriter {
  const deadline = deps.now() + deps.waitForBlockMs;
  let snapshot = initial;
  let finalized = false;
  let dirty = false;
  let looping = false;
  let lastWriteAt = Number.NEGATIVE_INFINITY;
  let blockId: string | null = null;
  let abandoned = false;
  /** settles finish(): after the first attempt that wrote the final snapshot */
  let onFinalAttempt: ((id: string | null) => void) | null = null;

  const attempt = async (written: RunProgressProps): Promise<boolean> => {
    try {
      const ids = await deps.write(ref, (current) => runBlockChange(written, current));
      if (ids.length > 0) blockId = ids[0];
      return ids.length > 0;
    } catch (error) {
      console.error("run-progress write", ref, error);
      return false;
    }
  };

  const loop = async () => {
    looping = true;
    let backoff = deps.retryMs;
    try {
      while (dirty) {
        const wait = lastWriteAt + deps.throttleMs - deps.now();
        if (wait > 0 && !finalized) await deps.sleep(wait);
        dirty = false;
        const wasFinal = finalized;
        const ok = await attempt(snapshot);
        lastWriteAt = deps.now();
        if (wasFinal && onFinalAttempt) {
          onFinalAttempt(ok ? blockId : null);
          onFinalAttempt = null;
        }
        if (ok) {
          backoff = deps.retryMs;
          continue;
        }
        if (deps.now() >= deadline) {
          // no block for this run, and none will come: stop writing (a block found earlier keeps being written)
          if (blockId === null) abandoned = true;
          break;
        }
        dirty = true;
        await deps.sleep(backoff);
        backoff = Math.min(backoff * 2, deps.maxRetryMs);
      }
    } finally {
      looping = false;
      dirty = false;
      if (onFinalAttempt) {
        onFinalAttempt(null);
        onFinalAttempt = null;
      }
      if (finalized) liveWriters().delete(ref);
    }
  };

  const schedule = () => {
    if (abandoned) {
      if (finalized) liveWriters().delete(ref);
      return;
    }
    dirty = true;
    if (!looping) void loop();
  };

  const writer: RunBlockWriter = {
    ref,
    snapshot: () => snapshot,
    progress(update) {
      if (finalized) return;
      try {
        snapshot = update(snapshot);
      } catch {
        return;
      }
      schedule();
    },
    finish(update) {
      if (finalized) return Promise.resolve(blockId);
      try {
        snapshot = update(snapshot);
      } catch {
        // keep the last snapshot
      }
      finalized = true;
      if (abandoned) {
        liveWriters().delete(ref);
        return Promise.resolve(null);
      }
      const settled = new Promise<string | null>((resolve) => {
        onFinalAttempt = resolve;
      });
      schedule();
      return settled;
    },
  };
  liveWriters().set(ref, writer);
  return writer;
}
