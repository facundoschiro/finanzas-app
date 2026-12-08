import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestExchangeRate,
} from "@/lib/finance/exchange-rate";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";
import type { ExchangeRate, ExchangeRateType } from "@/types/finance";

const TYPE_TO_ARGENTINADATOS: Partial<Record<ExchangeRateType, string>> = {
  CCL: "contadoconliqui",
  MEP: "bolsa",
  CRIPTO: "cripto",
  OFICIAL: "oficial",
  BLUE: "blue",
};

function subtractDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() - days);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

async function fetchArgentinaDatosHistorical(
  isoDate: string,
  tipo: ExchangeRateType
): Promise<{ rate: number; resolvedDate: string } | null> {
  const casa = TYPE_TO_ARGENTINADATOS[tipo];
  if (!casa) return null;

  for (let offset = 0; offset <= 4; offset++) {
    const probeDate = offset === 0 ? isoDate : subtractDaysIso(isoDate, offset);
    const [yyyy, mm, dd] = probeDate.split("-");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    try {
      const res = await fetch(
        `https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}/${yyyy}/${mm}/${dd}`,
        {
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: controller.signal,
        }
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { venta?: number; compra?: number };
      const venta = Number(json.venta) || Number(json.compra);
      if (venta > 0) {
        return { rate: venta, resolvedDate: probeDate };
      }
    } catch {
      // Probar día hábil previo
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

export async function GET(request: NextRequest) {
  const dateParam = request.nextUrl.searchParams.get("date") ?? getTodayIso();
  const rawType = (request.nextUrl.searchParams.get("type") ?? "CCL").toUpperCase();
  const validTypes: ExchangeRateType[] = ["CCL", "MEP", "CRIPTO", "OFICIAL", "BLUE"];
  const rateType: ExchangeRateType = validTypes.includes(rawType as ExchangeRateType)
    ? (rawType as ExchangeRateType)
    : "CCL";

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
    return NextResponse.json(
      { ok: false, error: "Fecha inválida (se espera YYYY-MM-DD)" },
      { status: 400 }
    );
  }

  let supabase: Awaited<ReturnType<typeof createServerSupabaseClient>> | null = null;
  if (isSupabaseConfigured()) {
    supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ ok: false, error: "Sesión inválida" }, { status: 401 });
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ ok: false, error: "No autenticado" }, { status: 401 });
    }

    const hasVerifiedFactor = (user.factors ?? []).some(
      (f) => f.status === "verified"
    );
    const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      isMfaChallengeRequired({
        currentLevel: aalData?.currentLevel,
        nextLevel: aalData?.nextLevel,
        hasVerifiedFactor,
      })
    ) {
      return NextResponse.json({ ok: false, error: "Se requiere 2FA" }, { status: 403 });
    }

    // 1. Buscar coincidencia exacta o reciente en exchange_rates
    const { data: exactDb } = await supabase
      .from("exchange_rates")
      .select("fecha, tipo, compra, venta")
      .eq("tipo", rateType)
      .eq("fecha", dateParam)
      .maybeSingle();

    if (exactDb && Number(exactDb.venta) > 0) {
      return NextResponse.json({
        ok: true,
        rate: Number(exactDb.venta),
        resolvedDate: exactDb.fecha,
        source: "supabase",
      });
    }
  }

  // 2. Si es fecha pasada, consultar ArgentinaDatos histórico
  const today = getTodayIso();
  if (dateParam < today) {
    const hist = await fetchArgentinaDatosHistorical(dateParam, rateType);
    if (hist) {
      return NextResponse.json({
        ok: true,
        rate: hist.rate,
        resolvedDate: hist.resolvedDate,
        source: "argentinadatos",
      });
    }
  }

  // 3. Fallback a último registro de DB o DolarApi en vivo
  if (supabase) {
    const { data: priorDb } = await supabase
      .from("exchange_rates")
      .select("fecha, tipo, compra, venta")
      .eq("tipo", rateType)
      .lte("fecha", dateParam)
      .order("fecha", { ascending: false })
      .limit(1);

    if (priorDb && priorDb.length > 0 && Number(priorDb[0].venta) > 0) {
      return NextResponse.json({
        ok: true,
        rate: Number(priorDb[0].venta),
        resolvedDate: priorDb[0].fecha,
        source: "supabase_prior",
      });
    }
  }

  try {
    const live = (await fetchDolarApiRates()) as ExchangeRate[];
    if (live.length > 0) {
      return NextResponse.json({
        ok: true,
        rate: getLatestExchangeRate(live, rateType),
        resolvedDate: today,
        source: "dolarapi",
      });
    }
  } catch {
    // Fallback estático
  }

  return NextResponse.json({
    ok: true,
    rate: DEFAULT_FALLBACK_RATES[rateType],
    resolvedDate: today,
    source: "fallback",
  });
}
