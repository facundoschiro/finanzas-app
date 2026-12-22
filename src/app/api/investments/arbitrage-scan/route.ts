import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import {
  buildArbitrageScanRows,
  buildMepBondMonitorRows,
} from "@/lib/investments/arbitrage-scanner";
import { getCachedCedearRatiosSnapshot } from "@/lib/investments/cedear-ratios-sync";
import { fetchData912PanelsBatch } from "@/lib/investments/market-quotes";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ExchangeRate, ExchangeRateType } from "@/types/finance";
import type { InvestmentAsset, InvestmentSettings } from "@/types/investments";

export const dynamic = "force-dynamic";

async function resolveScanRates(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  overrideRates?: Partial<Record<ExchangeRateType, number>>
): Promise<Record<ExchangeRateType, number>> {
  const base = { ...DEFAULT_FALLBACK_RATES };

  if (supabase) {
    const { data } = await supabase
      .from("exchange_rates")
      .select("fecha, tipo, compra, venta")
      .order("fecha", { ascending: false })
      .limit(50);

    if (data && data.length > 0) {
      const normalized: ExchangeRate[] = data.map((r) => ({
        fecha: String(r.fecha),
        tipo: r.tipo as ExchangeRateType,
        compra: Number(r.compra) || 0,
        venta: Number(r.venta) || 0,
      }));
      Object.assign(base, getLatestRatesMap(normalized));
    }
  }

  try {
    const live = await fetchDolarApiRates();
    if (live.length > 0) {
      Object.assign(base, getLatestRatesMap(live));
    }
  } catch {
    // Mantiene último registro disponible o fallback
  }

  if (overrideRates) {
    for (const key of Object.keys(overrideRates) as ExchangeRateType[]) {
      const v = overrideRates[key];
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        base[key] = v;
      }
    }
  }

  return base;
}

async function handleScan(params: {
  forceRefresh?: boolean;
  referenceAmountUsd?: number;
  settings?: Partial<InvestmentSettings>;
  userAssets?: InvestmentAsset[];
  overrideRates?: Partial<Record<ExchangeRateType, number>>;
}) {
  const supabase = isSupabaseConfigured()
    ? await createServerSupabaseClient()
    : null;

  if (isSupabaseConfigured()) {
    const {
      data: { user },
    } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
    if (!user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }
  }

  const [panels, ratesMap, ratiosSnapshot] = await Promise.all([
    fetchData912PanelsBatch(
      ["arg_cedears", "arg_bonds", "arg_corp"],
      Boolean(params.forceRefresh)
    ),
    resolveScanRates(supabase, params.overrideRates),
    getCachedCedearRatiosSnapshot(supabase).catch(() => null),
  ]);

  const rows = buildArbitrageScanRows({
    panels,
    mepRate: ratesMap.MEP,
    cclRate: ratesMap.CCL,
    settings: params.settings,
    userAssets: params.userAssets,
    officialRatios: ratiosSnapshot?.ratios,
    referenceAmountUsd: params.referenceAmountUsd,
  });

  const mepBonds = buildMepBondMonitorRows({
    bondsPanel: panels.arg_bonds ?? {},
    settings: params.settings,
  });

  return NextResponse.json({
    ok: true,
    rows,
    mepBonds,
    ratesMap,
    scannedAt: new Date().toISOString(),
  });
}

export async function GET(req: NextRequest) {
  const force = req.nextUrl.searchParams.get("force") === "1";
  const amountRaw = Number(req.nextUrl.searchParams.get("amountUsd") ?? 1000);
  return handleScan({
    forceRefresh: force,
    referenceAmountUsd: Number.isFinite(amountRaw) && amountRaw > 0 ? amountRaw : 1000,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      forceRefresh?: boolean;
      referenceAmountUsd?: number;
      settings?: Partial<InvestmentSettings>;
      userAssets?: InvestmentAsset[];
      ratesMap?: Partial<Record<ExchangeRateType, number>>;
    };
    return handleScan({
      forceRefresh: Boolean(body.forceRefresh),
      referenceAmountUsd: body.referenceAmountUsd,
      settings: body.settings,
      userAssets: Array.isArray(body.userAssets) ? body.userAssets : undefined,
      overrideRates: body.ratesMap,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Error escaneando arbitrajes.",
      },
      { status: 500 }
    );
  }
}
