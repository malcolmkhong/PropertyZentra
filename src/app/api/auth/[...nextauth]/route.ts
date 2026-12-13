import { NextRequest } from "next/server";
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth/server/auth";
import { betterAuthServer } from "@/lib/auth/better";

const nextAuthHandler = NextAuth(authOptions) as (req: NextRequest, ctx?: unknown) => Response | Promise<Response>;

const BETTER_AUTH_PATHS = new Set(["dash", "get-session", "ok", "one-tap", "capabilities"]);

function isBetterAuthPath(parts: string[] | undefined): boolean {
  return BETTER_AUTH_PATHS.has(parts?.[0] ?? "");
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ nextauth: string[] }> }) {
  const parts = (await ctx.params).nextauth;
  if (isBetterAuthPath(parts)) return betterAuthServer.handler(req);
  return nextAuthHandler(req, ctx);
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ nextauth: string[] }> }) {
  const parts = (await ctx.params).nextauth;
  if (isBetterAuthPath(parts)) return betterAuthServer.handler(req);
  return nextAuthHandler(req, ctx);
}
