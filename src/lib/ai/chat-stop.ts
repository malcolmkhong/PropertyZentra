/**
 * Running chat turns by session, so a turn can be stopped (Q1/N2): the dock's Stop aborts the
 * stream (the route aborts the turn's controller) and also calls POST /api/ai/chat/stop, which
 * reaches the turn even after the stream was detached (page reload, closed tab).
 *
 * The registry lives on globalThis so every route bundle of the same server process shares it.
 * A stopped turn ends before its next AI call or tool step and stores a "Stopped" reply with what
 * was done (chat-engine.ts); only the AI calls that completed are charged.
 */
type TurnRegistry = Map<string, AbortController>;

const REGISTRY_KEY = Symbol.for("propertyzentra.chat.runningTurns");

function registry(): TurnRegistry {
  const holder = globalThis as typeof globalThis & { [REGISTRY_KEY]?: TurnRegistry };
  holder[REGISTRY_KEY] ??= new Map();
  return holder[REGISTRY_KEY];
}

/** Track the running turn of a session; returns the function that forgets it when the turn ends. */
export function trackRunningTurn(sessionId: string, controller: AbortController): () => void {
  registry().set(sessionId, controller);
  return () => {
    if (registry().get(sessionId) === controller) registry().delete(sessionId);
  };
}

/** Stop the running turn of a session. False when nothing is running there (it already finished). */
export function stopRunningTurn(sessionId: string): boolean {
  const controller = registry().get(sessionId);
  if (!controller || controller.signal.aborted) return false;
  controller.abort();
  return true;
}
