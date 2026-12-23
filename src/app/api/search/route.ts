import { NextResponse, type NextRequest } from "next/server";
import { searchSymbols } from "@/lib/yahoo";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get("q")?.trim();
  if (!q) return NextResponse.json([]);
  try {
    return NextResponse.json(await searchSymbols(q));
  } catch {
    return NextResponse.json([], { status: 502 });
  }
}
