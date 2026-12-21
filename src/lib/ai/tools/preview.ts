/**
 * [INPUT]: depends on previewTool, catalog definitions, secret masking and preview field/move formatters
 * [OUTPUT]: exports previewAction(), toPreviewView(), changeLine() and ActionPreview
 * [POS]: dry-run validation and before/after description for stored action proposals and revalidation; never executes a write
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 *
 * Action preview — checks an AI write request WITHOUT doing it and describes what it would
 * change. Every proposed action runs it before its confirmation card (or approval) is created
 * (src/lib/ai/assistants/actions.ts): an invalid request never becomes a card, and the card shows
 * "before → after" for exactly the fields that change.
 *
 * The checks are the tool's own: its executor runs with ctx.dryRun (record lookups, ownership,
 * allowed values, required fields, status moves against the services' exported status-flow maps —
 * ENQUIRY_STATUS_FLOW, APPOINTMENT_STATUS_FLOW, AGENT_STATUS_FLOW) and returns before its first
 * write — see PREFLIGHT_TOOLS. The wording of the changes lives in ./previews (field labels and
 * values; per-tool moves for action-style tools such as publish / suspend / pause).
 */
import { previewTool, maskSecrets, secretArgValues, PREFLIGHT_TOOLS, type ToolArgs, type ToolContext } from "@/lib/ai/tools/executors";
import { toolByName } from "@/lib/ai/tools/catalog";
import { fieldChanges, type ActionChange } from "@/lib/ai/tools/previews/fields";
import { isSensitiveAction, moveChanges } from "@/lib/ai/tools/previews/moves";
import type { ActionPreviewView } from "@/lib/ai/assistants/types";
import { errorMessage } from "@/lib/core/api-client";

export type { ActionChange } from "@/lib/ai/tools/previews/fields";

export type ActionPreview = {
  /** false: the request would fail — `errors` says why (plain language) */
  ok: boolean;
  errors: string[];
  /** true when the tool's checks ran; false for tools without a preflight (queued unchecked) */
  checked: boolean;
  target?: { label: string; href?: string };
  changes: ActionChange[];
  notes: string[];
  /** suspend / revoke / cancel …: Approve asks once more */
  sensitive: boolean;
};

function changesOf(toolName: string, shownArgs: ToolArgs, before: Record<string, unknown> | undefined): ActionChange[] {
  return moveChanges(toolName, shownArgs, before) ?? fieldChanges(shownArgs, before);
}

export async function previewAction(toolName: string, args: ToolArgs, ctx: ToolContext): Promise<ActionPreview> {
  const tool = toolByName(toolName);
  if (!tool || !tool.roles.includes(ctx.role)) {
    return { ok: false, errors: ["The assistant cannot do this for your account."], checked: false, changes: [], notes: [], sensitive: false };
  }
  const secrets = secretArgValues(args, tool.secretArgs);
  const shownArgs = maskSecrets(args, secrets);
  const sensitive = isSensitiveAction(toolName, args);

  if (!PREFLIGHT_TOOLS.has(toolName)) {
    return { ok: true, errors: [], checked: false, changes: changesOf(toolName, shownArgs, undefined), notes: ["This request is not checked in advance."], sensitive };
  }
  try {
    const result = await previewTool(toolName, args, ctx);
    const preview = result.preview ?? {};
    const changes = changesOf(toolName, shownArgs, preview.before);
    const notes = [...(preview.notes ?? [])];
    if (changes.length === 0 && preview.before && tool.effect === "write") notes.push("Nothing would change: the record already has these values.");
    return { ok: true, errors: [], checked: true, target: preview.target, changes: maskSecrets(changes, secrets), notes, sensitive };
  } catch (e) {
    return { ok: false, errors: [maskSecrets(errorMessage(e, "The request is not valid"), secrets)], checked: true, changes: changesOf(toolName, shownArgs, undefined), notes: [], sensitive };
  }
}

/** The card's view of a preview (no ok / errors / checked). */
export function toPreviewView(preview: Pick<ActionPreview, "target" | "changes" | "notes">): ActionPreviewView {
  return { ...(preview.target ? { target: preview.target } : {}), changes: preview.changes, notes: preview.notes };
}

/** One line for logs and the Approval Center summary: "Price: RM 1,680,000 → RM 1,620,000; Name: T4 Lead". */
export function changeLine(preview: Pick<ActionPreview, "changes">): string {
  return preview.changes.map((c) => (c.before === null ? `${c.label}: ${c.after ?? "(cleared)"}` : `${c.label}: ${c.before} → ${c.after ?? "(cleared)"}`)).join("; ").slice(0, 400);
}
