import { NextRequest } from "next/server";
import NextAuth from "next-auth";
import { authOptions } from "@/lib/auth/server/auth";
import { betterAuthServer } from "@/lib/auth/better";

const nextAuthHandler = NextAuth(authOptions);

const BETTER_AUTH_PATHS = new Set(["dash", "get-session", "ok", "one-tap", "capabilities"]);

function isBetterAuthPath(parts: string[] | undefined): boolean {
  const first = parts?.[0] ?? "";
  return BETTER_AUTH_PATHS.has(first);
}

function nextAuthArgs(req: NextRequest, ctx: { params: Promise<{ nextauth: string[] }> }) {
  return [req, ctx] as const;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ nextauth: string[] }> }) {
  const parts = (await ctx.params).nextauth;
  if (isBetterAuthPath(parts)) return betterAuthServer.handler(req);
  return (nextAuthHandler as any).GET(...nextAuthArgs(req, ctx));
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ nextauth: string[] }> }) {
  const parts = (await ctx.params).nextauth;
  if (isBetterAuthPath(parts)) return betterAuthServer.handler(req);
  return (nextAuthHandler as any).POST(...nextAuthArgs(req, ctx));
}
