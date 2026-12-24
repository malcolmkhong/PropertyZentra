/**
 * [INPUT]: no runtime dependencies; receives consent booleans, user id, account role and route path
 * [OUTPUT]: exports canCaptureAiMetadata, canCaptureAiContent and shouldRecordReplay
 * [POS]: pure consent decision rules shared by server AI observability and unit tests; fail closed when a required consent flag is absent
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { isReplayPath } from "./paths";

export function canCaptureAiMetadata(input: { userId?: string | null; aiProductAnalysis: boolean }): boolean {
  return Boolean(input.userId && input.aiProductAnalysis === true);
}

export function canCaptureAiContent(input: {
  userId?: string | null;
  aiProductAnalysis: boolean;
  aiContentDiagnostics: boolean;
  accountRole?: string | null;
}): boolean {
  if (!canCaptureAiMetadata(input)) return false;
  if (input.aiContentDiagnostics !== true) return false;
  return String(input.accountRole ?? "").toUpperCase() !== "ADMIN";
}

export function shouldRecordReplay(input: {
  webAnalytics: boolean;
  sessionReplay: boolean;
  pathname: string;
}): boolean {
  return input.webAnalytics === true && input.sessionReplay === true && isReplayPath(input.pathname);
}
