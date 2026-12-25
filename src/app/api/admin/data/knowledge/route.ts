/**
 * [INPUT]: requires fresh admin session, knowledge-base admin workflow services, search test and pagination helpers
 * [OUTPUT]: GET list/detail; POST import/edit/search-test/import-seed; PATCH publish/archive/stale/rollback/mark-overdue
 * [POS]: admin knowledge-base API boundary; every mutation stays server-validated and audited through KbChange
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { readPagination } from "@/lib/core/pagination";
import {
  archiveDocument,
  getDocumentDetail,
  importDocument,
  importSeedDocuments,
  listDocuments,
  markDocumentStale,
  markOverdueDocumentsStale,
  publishDocument,
  rollbackDocument,
  searchKnowledgeTest,
  updateDocument,
} from "@/features/knowledge-base";
import type { KnowledgeRole } from "@/features/knowledge-base";

export const dynamic = "force-dynamic";

const ROLES: readonly KnowledgeRole[] = ["MEMBER", "INVESTOR", "AGENT", "ADMIN", "VISITOR"];
const SCOPES = ["MEMBER", "INVESTOR", "AGENT", "ADMIN", "ORG"] as const;
const ACCESS_LEVELS = ["public", "role", "org", "admin", "private"] as const;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function optionalDate(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" ? value : undefined;
}

export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const params = req.nextUrl.searchParams;
  const id = text(params.get("id"));
  if (id) {
    const detail = await getDocumentDetail(id);
    return NextResponse.json(detail, { status: detail.ok ? 200 : 404 });
  }
  const { page, pageSize, skip } = readPagination(params, { defaultPageSize: 25, maxPageSize: 100 });
  const result = await listDocuments({
    search: text(params.get("search")) || undefined,
    status: text(params.get("status")) || undefined,
    scope: text(params.get("scope")) || undefined,
    limit: pageSize,
    offset: skip,
  });
  return NextResponse.json({ ...result, page, pageSize });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = record(await req.json().catch(() => ({})));
  const action = text(body.action) || "import";
  if (action === "search") {
    const query = text(body.query);
    const role = text(body.role) as KnowledgeRole;
    if (query.length < 2) return NextResponse.json({ ok: false, error: "query must contain at least 2 characters" }, { status: 400 });
    if (!ROLES.includes(role)) return NextResponse.json({ ok: false, error: "invalid preview role" }, { status: 400 });
    const result = await searchKnowledgeTest(query, role);
    return NextResponse.json({ ok: !result.unavailable, ...result });
  }
  if (action === "import_seed") {
    const result = await importSeedDocuments(user.id);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  if (action === "edit") {
    const documentId = text(body.documentId);
    if (!documentId) return NextResponse.json({ ok: false, error: "documentId is required" }, { status: 400 });
    const scope = text(body.scope) as (typeof SCOPES)[number];
    const accessLevel = text(body.accessLevel) || "role";
    if (!SCOPES.includes(scope)) return NextResponse.json({ ok: false, error: "invalid scope" }, { status: 400 });
    if (!(ACCESS_LEVELS as readonly string[]).includes(accessLevel)) return NextResponse.json({ ok: false, error: "invalid access level" }, { status: 400 });
    const result = await updateDocument(
      documentId,
      {
        title: text(body.title),
        text: typeof body.text === "string" ? body.text : "",
        scope,
        language: text(body.language) || "en",
        sourceType: text(body.sourceType) || "manual",
        sourcePath: optionalDate(body.sourcePath),
        sourceUrl: optionalDate(body.sourceUrl),
        accessLevel,
        effectiveAt: optionalDate(body.effectiveAt),
        reviewAt: optionalDate(body.reviewAt),
        expiresAt: optionalDate(body.expiresAt),
      },
      user.id,
      text(body.reason) || "admin edit",
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  const scope = text(body.scope) as (typeof SCOPES)[number];
  const accessLevel = text(body.accessLevel) || "role";
  if (!SCOPES.includes(scope)) return NextResponse.json({ ok: false, error: "invalid scope" }, { status: 400 });
  if (!(ACCESS_LEVELS as readonly string[]).includes(accessLevel)) return NextResponse.json({ ok: false, error: "invalid access level" }, { status: 400 });
  const result = await importDocument({
    title: text(body.title),
    text: typeof body.text === "string" ? body.text : "",
    scope,
    language: text(body.language) || "en",
    sourceType: text(body.sourceType) || "manual",
    sourcePath: typeof body.sourcePath === "string" ? body.sourcePath : null,
    sourceUrl: typeof body.sourceUrl === "string" ? body.sourceUrl : null,
    accessLevel,
    effectiveAt: optionalDate(body.effectiveAt),
    reviewAt: optionalDate(body.reviewAt),
    expiresAt: optionalDate(body.expiresAt),
    actorId: user.id,
  });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = record(await req.json().catch(() => ({})));
  const action = text(body.action) || "publish";
  const reason = text(body.reason) || undefined;
  if (action === "mark_overdue") {
    const result = await markOverdueDocumentsStale(user.id, reason);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  const documentId = text(body.documentId);
  if (!documentId) return NextResponse.json({ ok: false, error: "documentId is required" }, { status: 400 });
  if (action === "archive") {
    const result = await archiveDocument(documentId, user.id, reason);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  if (action === "stale") {
    const result = await markDocumentStale(documentId, user.id, reason);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  if (action === "rollback") {
    const version = Number(body.version);
    if (!Number.isInteger(version) || version < 1) return NextResponse.json({ ok: false, error: "valid version is required" }, { status: 400 });
    const result = await rollbackDocument(documentId, version, user.id, reason);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }
  const result = await publishDocument(documentId, user.id, reason);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
