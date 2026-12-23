import { connection, NextResponse } from "next/server";
import { authState, signIn, signOut } from "@/lib/auth";

/** Who am I? → { state: "open" | "signed-in" | "signed-out" | "not-configured" } */
export async function GET() {
  await connection();
  return NextResponse.json({ state: await authState() });
}

/** Sign in with { password }. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { password?: unknown } | null;
  const attempt = typeof body?.password === "string" ? body.password : "";
  if (await signIn(attempt)) return NextResponse.json({ state: "signed-in" });
  await new Promise((r) => setTimeout(r, 800)); // slow down guessing
  return NextResponse.json({ error: "Wrong password." }, { status: 401 });
}

/** Sign out. */
export async function DELETE() {
  await signOut();
  return NextResponse.json({ state: "signed-out" });
}
