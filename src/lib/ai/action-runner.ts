/**
 * AI action runner — executes (or rejects) a stored AI_ACTION approval and
 * pushes the outcome back into the requester's chat session + notifications.
 * Invoked only from the approval resolution path (after a human decision).
 */
import { db } from "@/lib/db";
import { executeTool, type ToolArgs, type ActorRole } from "@/lib/ai/tools/executors";
import { catalogItem } from "@/lib/ai/permission-catalog";

type StoredPayload = {
  tool: string; // executor name
  catalogId: string; // permission catalog ID (e.g. "A3")
  args: ToolArgs;
  sessionId: string;
  userId: string;
  role: ActorRole;
  userName: string;
};

function loadPayload(approval: { payload: string | null; title: string }): StoredPayload | null {
  if (!approval.payload) return null;
  try {
    const parsed = JSON.parse(approval.payload) as StoredPayload;
    if (parsed && typeof parsed.tool === "string") return parsed;
    return null;
  } catch {
    return null;
  }
}

/** Execute the approved AI action and notify the requester. Returns a summary. */
export async function executeAiAction(approvalId: string): Promise<string> {
  const approval = await db.approval.findUnique({ where: { id: approvalId } });
  if (!approval) throw new Error("Approval not found");
  const payload = loadPayload(approval);
  if (!payload) return "AI action could not be executed — its stored request payload is missing or unreadable.";

  let content: string;
  let toolEntry: Record<string, unknown>;
  try {
    const result = await executeTool(payload.tool, payload.args ?? {}, {
      userId: payload.userId,
      userName: payload.userName,
      role: payload.role ?? "ADMIN",
    });
    content = `Approved and executed: ${result.summary}`;
    toolEntry = { tool: payload.tool, title: approval.title, input: payload.args, output: result.data ?? result.summary, table: result.table, images: result.images, link: result.link, pending: false, approved: true, approvalId };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Execution failed";
    content = `The approved action "${payload.tool}" failed to execute: ${message}`;
    toolEntry = { tool: payload.tool, title: approval.title, input: payload.args, error: message, pending: false, approved: true, approvalId };
  }

  try {
    if (payload.sessionId) {
      await db.chatMessage.create({
        data: {
          sessionId: payload.sessionId,
          role: "ASSISTANT",
          content,
          meta: JSON.stringify({ tools: [toolEntry] }),
        },
      });
    }
  } catch {
    // chat session may have been deleted — notification still goes out
  }

  await db.notification.create({
    data: {
      userId: payload.userId,
      type: "SYSTEM",
      title: "AI request approved and executed",
      body: content.slice(0, 500),
    },
  }).catch(() => {});

  const item = catalogItem(payload.catalogId);
  return `${item ? `[${item.id}] ${item.label}` : payload.tool}: ${content}`;
}

/** Record the rejection in the requester's chat + notification. */
export async function rejectAiAction(approvalId: string): Promise<string> {
  const approval = await db.approval.findUnique({ where: { id: approvalId } });
  if (!approval) return "AI action request rejected.";
  const payload = loadPayload(approval);
  const toolName = payload?.tool ?? approval.title;
  try {
    if (payload?.sessionId) {
      await db.chatMessage.create({
        data: {
          sessionId: payload.sessionId,
          role: "ASSISTANT",
          content: `Your request to run "${toolName}" was rejected by an administrator. Nothing was executed.`,
          meta: JSON.stringify({ tools: [{ tool: payload.tool, title: approval.title, pending: false, rejected: true, approvalId }] }),
        },
      });
    }
    if (payload?.userId) {
      await db.notification.create({
        data: { userId: payload.userId, type: "SYSTEM", title: "AI request rejected", body: `"${toolName}" was not executed — an admin rejected the approval request.` },
      });
    }
  } catch {
    // never block approval resolution
  }
  return `AI action "${toolName}" rejected — nothing was executed.`;
}
