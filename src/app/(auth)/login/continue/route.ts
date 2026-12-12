import { NextRequest, NextResponse } from "next/server";
import { getFreshUser } from "@/lib/auth/server/session";
import { LOGIN_ERROR_CODES, isLoginMethodKey, resolveLoginLanding } from "@/lib/auth/permissions";

/**
 * GET /login/continue?portal=&callbackUrl=
 * Landing step after a Google sign-in (the OAuth round-trip cannot run the
 * login form's client-side checks). Applies the same portal/role rules as the
 * email/password form against the fresh DB record, then redirects.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const portalParam = params.get("portal");
  const portal = isLoginMethodKey(portalParam) ? portalParam : "user";
  const to = (path: string) => NextResponse.redirect(new URL(path, req.nextUrl.origin));

  const user = await getFreshUser();
  if (!user) return to(`/login?portal=${portal}`);
  if (user.status !== "ACTIVE") return to(`/login?portal=${portal}&error=${LOGIN_ERROR_CODES.suspended}`);

  const landing = resolveLoginLanding(portal, user.role, params.get("callbackUrl"));
  return to(landing.href);
}
