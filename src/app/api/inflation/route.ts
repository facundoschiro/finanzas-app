import { NextResponse } from "next/server";
import type { InflationRate } from "@/types/finance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ArgentinaDatosIpcItem {
  fecha?: string;
  valor?: number;
}

export async function GET() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(
      "https://api.argentinadatos.com/v1/finanzas/indices/inflacion",
      {
        signal: controller.signal,
        headers: { Accept: "application/json" },
        cache: "no-store",
      }
    );
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`ArgentinaDatos IPC HTTP ${res.status}`);
    }

    const raw = (await res.json()) as ArgentinaDatosIpcItem[];
    const items: InflationRate[] = raw
      .filter((r) => typeof r.fecha === "string" && typeof r.valor === "number")
      .slice(-18)
      .map((r) => ({
        periodo: String(r.fecha).slice(0, 7),
        ipc_mensual_pct: Number(Number(r.valor).toFixed(2)),
      }));

    return NextResponse.json({
      source: "argentinadatos.com",
      items,
    });
  } catch (error) {
    return NextResponse.json(
      {
        source: "fallback",
        error: error instanceof Error ? error.message : "No se pudo consultar IPC",
        items: [],
      },
      { status: 200 }
    );
  }
}
