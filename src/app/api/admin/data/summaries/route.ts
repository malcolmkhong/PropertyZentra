/**
 * [INPUT]: requires fresh admin session, pagination helper and chat-summary admin governance services
 * [OUTPUT]: GET paginated summary metadata list; POST reason-gated summary detail with audit
 * [POS]: admin chat-summary inspection API; never returns summary text in list responses
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { readPagination } from "@/lib/core/pagination";
import { getAdminChatSummary, listAdminChatSummaries } from "@/features/chat-summary";

export const dynamic = "force-dynamic";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const params = req.nextUrl.searchParams;
  const { page, pageSize, skip } = readPagination(params, { defaultPageSize: 25, maxPageSize: 100 });
  const result = await listAdminChatSummaries({
    status: text(params.get("status")) || undefined,
    search: text(params.get("search")) || undefined,
    assistant: text(params.get("assistant")) || undefined,
    limit: pageSize,
    offset: skip,
  });
  return NextResponse.json({ ...result, page, pageSize });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const result = await getAdminChatSummary(text(body.id), user.id, text(body.reason));
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
