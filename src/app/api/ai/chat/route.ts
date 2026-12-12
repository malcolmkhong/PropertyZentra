import { NextRequest, NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth/server/session";
import type { ChatTurnEvent } from "@/lib/ai/chat-engine";
import { GENERIC_FAILURE, completeChatTurn, prepareChatTurn, type ChatTurnRequest, type PreparedTurn } from "@/lib/ai/chat-turn";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** A client that accepts this media type receives the turn as newline-delimited JSON events (see `streamTurn`). */
const STREAM_MEDIA_TYPE = "application/x-ndjson";

// POST /api/ai/chat — { assistant ("admin" | "agent" | "member"; else from `path`, else the account's own), sessionId?, message, language?, model? ("provider:model" | "auto"),
//   context? ({blockId, action, payload?}: a block's prompt action — the block must be in this chat, else 400 INVALID_CONTEXT) }
// Assistant-aware (eligibility, profile, model, price), gate-enforced, credit-metered conversation endpoint.
// With `Accept: application/x-ndjson` the reply is streamed as progress events; otherwise one JSON body.
// Validation, eligibility, model, credit and session errors are answered before the turn starts (plain JSON with their status).
// The client going away (request abort / stream cancel) stops the turn before its next AI call or tool step
// (stored as a "Stopped" reply, only completed AI calls charged); POST /api/ai/chat/stop does the same.
export async function POST(req: NextRequest) {
  const { user, error } = await requireActiveUser();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as ChatTurnRequest;
    const prepared = await prepareChatTurn(user, body ?? {});
    if ("outcome" in prepared) return NextResponse.json(prepared.outcome.body, { status: prepared.outcome.status });
    if (req.headers.get("accept")?.includes(STREAM_MEDIA_TYPE)) return streamTurn(prepared.turn, req.signal);
    const outcome = await completeChatTurn(prepared.turn, undefined, undefined, req.signal);
    return NextResponse.json(outcome.body, { status: outcome.status });
  } catch (e) {
    console.error("POST /api/ai/chat", e);
    return NextResponse.json({ error: GENERIC_FAILURE }, { status: 500 });
  }
}

/**
 * The turn as it happens: started → thinking / reasoning_delta / step_started / block_start /
 * step_finished / block_patch / block_end / action_proposed … → message (with the reply's final
 * `blocks`) or error, one JSON object per line. GenUI block events: src/lib/genui/types.ts.
 */
function streamTurn(turn: PreparedTurn, requestSignal: AbortSignal): Response {
  const encoder = new TextEncoder();
  let readerConnected = true;
  // the reader went away (Stop, closed tab, reload) or the request was aborted: stop the turn
  const stop = new AbortController();
  const abort = () => stop.abort();
  requestSignal.addEventListener("abort", abort, { once: true });
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: { type: string } & Record<string, unknown>) => {
        if (!readerConnected) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          readerConnected = false; // the page went away: stop the turn (what was done is stored)
          stop.abort();
        }
      };
      send({ type: "started", sessionId: turn.input.sessionId, assistant: turn.key, model: turn.selection.model });
      const outcome = await completeChatTurn(turn, (event: ChatTurnEvent) => send(event), undefined, stop.signal);
      requestSignal.removeEventListener("abort", abort);
      send(outcome.status === 200 ? { type: "message", ...outcome.body } : { type: "error", status: outcome.status, ...outcome.body });
      if (readerConnected) controller.close();
    },
    cancel() {
      readerConnected = false;
      stop.abort();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": `${STREAM_MEDIA_TYPE}; charset=utf-8`, "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" },
  });
}
