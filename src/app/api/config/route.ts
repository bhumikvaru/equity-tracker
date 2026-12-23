import { connection, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { clearCache } from "@/lib/cache";
import { readConfig, writeConfig } from "@/lib/config";
import type { AppConfig } from "@/lib/types";

export async function GET() {
  await connection(); // always read the settings at request time
  const denied = await requireAuth();
  if (denied) return denied;
  return NextResponse.json(await readConfig());
}

export async function PUT(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as AppConfig | null;
  if (!Array.isArray(body?.stocks) || !Array.isArray(body?.commodities) || !body.news)
    return NextResponse.json({ error: "Invalid config" }, { status: 400 });

  const sectors = (body.sectors ?? [])
    .filter((x) => x.name?.trim())
    .map((x) => ({ name: x.name.trim(), benchmark: x.benchmark?.trim().toUpperCase() || undefined }))
    .filter((x, i, arr) => arr.findIndex((y) => y.name === x.name) === i);
  const clean: AppConfig = {
    sectors,
    stocks: body.stocks
      .filter((s) => s.symbol?.trim())
      .map((s) => ({
        symbol: s.symbol.trim().toUpperCase(),
        name: s.name?.trim() || undefined,
        holding: !!s.holding,
        avgPrice: s.avgPrice && s.avgPrice > 0 ? Number(s.avgPrice) : undefined,
        sector: sectors.some((x) => x.name === s.sector?.trim()) ? s.sector!.trim() : undefined,
      }))
      .filter((s, i, arr) => arr.findIndex((y) => y.symbol === s.symbol) === i),
    commodities: body.commodities
      .filter((c) => c.symbol?.trim())
      .map((c) => ({ symbol: c.symbol.trim().toUpperCase(), name: c.name?.trim() || c.symbol })),
    news: {
      lookbackDays: Math.min(90, Math.max(1, Number(body.news.lookbackDays) || 21)),
      maxPerStock: Math.min(15, Math.max(1, Number(body.news.maxPerStock) || 4)),
      categories: body.news.categories,
      blockedSources: (body.news.blockedSources ?? []).map((s) => s.trim()).filter(Boolean),
    },
  };
  try {
    await writeConfig(clean);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 503 });
  }
  clearCache(); // so pages reflect the change immediately
  return NextResponse.json(clean);
}
