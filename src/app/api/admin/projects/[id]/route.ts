/**
 * [INPUT]: depends on admin auth, project services and public cache invalidation
 * [OUTPUT]: PATCH and DELETE admin project handlers
 * [POS]: admin project write route; invalidates the public projects cache after deletes
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/core/db";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { auditLog } from "@/lib/core/audit";
import { errorMessage } from "@/lib/core/api-client";
import { serviceErrorBody } from "@/lib/services/service-utils";
import { PROJECT_INCLUDE, PROJECT_MODERATION_FIELDS, checkProjectModeration, checkProjectUpdate, moderateProject, updateProjectDetails } from "@/lib/services/projects";
import { invalidatePublicCache, PUBLIC_CACHE_TAGS } from "@/lib/core/public-cache";

/** PATCH /api/admin/projects/[id] — details and/or status + verified (rules in src/lib/services/projects.ts). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    const { status, verified, ...details } = body;
    const moderation = { status, verified };
    const editsDetails = Object.values(details).some((v) => v !== undefined);
    const moderates = PROJECT_MODERATION_FIELDS.some((k) => body[k] !== undefined);
    if (!editsDetails && !moderates) return NextResponse.json({ error: "No fields to update" }, { status: 400 });
    // check both parts before writing either
    if (editsDetails) await checkProjectUpdate(id, details);
    if (moderates) await checkProjectModeration(id, moderation);
    const actor = { id: user.id, name: user.name };
    if (editsDetails) await updateProjectDetails(id, details, actor);
    if (moderates) await moderateProject(id, moderation, actor);
    const item = await db.project.findUnique({ where: { id }, include: PROJECT_INCLUDE });
    return NextResponse.json({ item });
  } catch (err) {
    const refused = serviceErrorBody(err);
    if (refused) return NextResponse.json(refused.body, { status: refused.status });
    return NextResponse.json({ error: errorMessage(err, "Failed to update project") }, { status: 500 });
  }
}
/** DELETE /api/admin/projects/[id] */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  const { id } = await params;

  try {
    const existing = await db.project.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) return NextResponse.json({ error: "Project not found" }, { status: 404 });

    // Deleting would silently detach these records from the project — refuse while anything still uses it
    const [listings, transactions] = await Promise.all([
      db.property.count({ where: { projectId: id } }),
      db.transaction.count({ where: { projectId: id } }),
    ]);
    const inUse = [listings && `${listings} listing(s)`, transactions && `${transactions} transaction(s)`].filter(Boolean);
    if (inUse.length > 0) {
      return NextResponse.json(
        { error: `"${existing.name}" is still used by ${inUse.join(", ")}. Move them to another project (or clear their project) first, then delete it.` },
        { status: 409 }
      );
    }

    await db.project.delete({ where: { id } });
    await auditLog({ source: "admin", action: "delete", message: `Project deleted by ${user.name}`, meta: { id, name: existing.name } });
    invalidatePublicCache(PUBLIC_CACHE_TAGS.projects);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: errorMessage(err, "Failed to delete project") },
      { status: 500 }
    );
  }
}
