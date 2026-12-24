/**
 * [INPUT]: depends on admin session and ai-gateway-routes service
 * [OUTPUT]: exports GET/PUT/DELETE /api/admin/ai/gateway-routes
 * [POS]: admin API boundary for gateway-specific provider route mappings
 * [PROTOCOL]: Update this header on change, then check CLAUDE.md
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdminFresh } from "@/lib/auth/server/session";
import { listGatewayRoutes, setGatewayRoute, deleteGatewayRoute } from "@/lib/services/ai-gateway-routes";
import { serviceErrorBody } from "@/lib/services/service-utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { error } = await requireAdminFresh();
  if (error) return error;
  try {
    const gatewayId = req.nextUrl.searchParams.get("gatewayId") ?? undefined;
    return NextResponse.json({ routes: await listGatewayRoutes(gatewayId) });
  } catch (e) {
    const serviceError = serviceErrorBody(e);
    if (serviceError) return NextResponse.json(serviceError.body, { status: serviceError.status });
    console.error("GET /api/admin/ai/gateway-routes", e);
    return NextResponse.json({ error: "Failed to load gateway routes" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as { gatewayId?: unknown; providerId?: unknown; providerPath?: unknown };
    const route = await setGatewayRoute(body, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true, route });
  } catch (e) {
    const serviceError = serviceErrorBody(e);
    if (serviceError) return NextResponse.json(serviceError.body, { status: serviceError.status });
    console.error("PUT /api/admin/ai/gateway-routes", e);
    return NextResponse.json({ error: "Failed to save gateway route" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const { user, error } = await requireAdminFresh();
  if (error) return error;
  try {
    const body = (await req.json().catch(() => ({}))) as { gatewayId?: unknown; providerId?: unknown };
    await deleteGatewayRoute(body, { id: user.id, name: user.name });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const serviceError = serviceErrorBody(e);
    if (serviceError) return NextResponse.json(serviceError.body, { status: serviceError.status });
    console.error("DELETE /api/admin/ai/gateway-routes", e);
    return NextResponse.json({ error: "Failed to remove gateway route" }, { status: 500 });
  }
}
