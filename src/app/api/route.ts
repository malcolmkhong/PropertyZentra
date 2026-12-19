import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ name: "PropertyZentra API", version: "v1", docs: "/api/v1" });
}