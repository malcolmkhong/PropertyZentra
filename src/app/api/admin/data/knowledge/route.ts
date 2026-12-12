import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { importDocument, publishDocument } from "@/features/knowledge-base";

export const dynamic = "force-dynamic";

export async function GET() {
  const { error } = await requireAdminFresh();
  if (error) return error;
  const store = (db as unknown as { kbDocument?: any }).kbDocument;
  if (!store) return NextResponse.json({ documents: [], note: "Knowledge tables are not available yet" });
  const documents = await store.findMany({ orderBy: { updatedAt: "desc" }, take: 100 });
  return NextResponse.json({ documents });
}

export async function POST(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const result = await importDocument({ ...(body as any), actorId: user.id });
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}

export async function PATCH(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const body = await req.json().catch(() => ({}));
  const documentId = typeof (body as any).documentId === "string" ? (body as any).documentId : "";
  if (!documentId) return NextResponse.json({ error: "documentId is required" }, { status: 400 });
  const result = await publishDocument(documentId, user.id);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
