import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const bad = (error: string, field?: string) =>
  NextResponse.json(field ? { error, field } : { error }, { status: 400 });

/**
 * POST /api/auth/register
 * body: { name, email, password, phone?, newsletter? }
 * 201 -> { id, email }
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return bad("Invalid request body.");

    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const phone = typeof body.phone === "string" ? body.phone.trim().slice(0, 20) : "";
    const newsletter = body.newsletter === true;

    if (name.length < 2 || name.length > 80) {
      return bad("Please enter your full name (2-80 characters).", "name");
    }
    if (!EMAIL_RE.test(email) || email.length > 160) {
      return bad("Please enter a valid email address.", "email");
    }
    if (password.length < 8 || password.length > 72) {
      return bad("Password must be between 8 and 72 characters.", "password");
    }

    const existing = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists. Try signing in instead." },
        { status: 409 }
      );
    }

    const user = await db.user.create({
      data: {
        name,
        email,
        password: bcrypt.hashSync(password, 10),
        phone: phone || null,
        role: "USER",
        newsletter,
      },
      select: { id: true, email: true },
    });

    return NextResponse.json({ id: user.id, email: user.email }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return NextResponse.json(
        { error: "An account with this email already exists. Try signing in instead." },
        { status: 409 }
      );
    }
    console.error("[api/auth/register] POST failed:", e);
    return NextResponse.json({ error: "Could not create your account. Please try again." }, { status: 500 });
  }
}
