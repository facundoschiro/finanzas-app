import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { resolveArbitrageSnapshot } from "@/lib/investments/market-quotes";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";
import type { ExchangeRate } from "@/types/finance";
import type { InvestmentAsset } from "@/types/investments";

const ArbitrageRequestSchema = z.object({
  asset: z.object({
    id: z.string().min(1).default("__arb__"),
    user_id: z.string().default(""),
    ticker: z.string().trim().min(1).max(32),
    ticker_usd: z.string().trim().max(32).nullable().default(null),
    ticker_usa: z.string().trim().max(32).nullable().default(null),
    fci_slug: z.string().nullable().default(null),
    nombre: z.string().default(""),
    asset_class: z.enum(["CEDEAR", "ETF", "BONO", "ON"]),
    valuation_profile: z
      .enum(["OPERATIVA", "BANCO", "ETF", "RENTA_FIJA", "CRIPTO"])
      .default("OPERATIVA"),
    moneda_cotizacion: z.enum(["ARS", "USD"]).default("ARS"),
    ratio_cedear: z.number().positive().nullable().default(null),
    quote_unit_divisor: z.number().positive().default(1),
    sector: z.string().nullable().default(null),
    en_watchlist: z.boolean().default(false),
    precio_manual_ars: z.number().nullable().default(null),
    precio_manual_usd: z.number().nullable().default(null),
  }),
  forceRefresh: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  let supabase: Awaited<ReturnType<typeof createServerSupabaseClient>> | null =
    null;

  if (isSupabaseConfigured()) {
    supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { ok: false, error: "Sesión inválida" },
        { status: 401 }
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { ok: false, error: "No autenticado" },
        { status: 401 }
      );
    }

    const hasVerifiedFactor = (user.factors ?? []).some(
      (f) => f.status === "verified"
    );
    const { data: aalData } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      isMfaChallengeRequired({
        currentLevel: aalData?.currentLevel,
        nextLevel: aalData?.nextLevel,
        hasVerifiedFactor,
      })
    ) {
      return NextResponse.json(
        { ok: false, error: "Se requiere 2FA" },
        { status: 403 }
      );
    }
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload inválido" },
      { status: 400 }
    );
  }

  const parsed = ArbitrageRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Datos del instrumento inválidos" },
      { status: 400 }
    );
  }

  let rates: ExchangeRate[] = [];
  const today = getTodayIso();

  const persistLiveRates = async (liveRates: ExchangeRate[]) => {
    if (liveRates.length === 0) return;
    try {
      const admin = createAdminClient();
      if (admin) {
        await admin
          .from("exchange_rates")
          .upsert(liveRates, { onConflict: "fecha,tipo" });
      } else if (supabase) {
        await supabase.rpc("upsert_daily_exchange_rates", {
          p_rates: liveRates,
        });
      }
    } catch {
      // No bloquear si falla el cacheado en DB
    }
  };

  if (parsed.data.forceRefresh) {
    try {
      rates = await fetchDolarApiRates();
      void persistLiveRates(rates);
    } catch {
      // Fallback a DB
    }
  }

  if (rates.length === 0 && supabase) {
    const { data } = await supabase
      .from("exchange_rates")
      .select("*")
      .order("fecha", { ascending: false })
      .limit(30);
    if (data && data.length > 0) {
      rates = data as ExchangeRate[];
    }
  }

  const hasTodayMep = rates.some((r) => r.tipo === "MEP" && r.fecha === today);
  const hasTodayCcl = rates.some((r) => r.tipo === "CCL" && r.fecha === today);

  if (rates.length === 0 || !hasTodayMep || !hasTodayCcl) {
    try {
      const liveRates = await fetchDolarApiRates();
      if (liveRates.length > 0) {
        rates = [...liveRates, ...rates];
        void persistLiveRates(liveRates);
      }
    } catch {
      // Fallback a DB o estático
    }
  }

  const ratesMap =
    rates.length > 0 ? getLatestRatesMap(rates) : DEFAULT_FALLBACK_RATES;

  const snapshot = await resolveArbitrageSnapshot({
    asset: parsed.data.asset as InvestmentAsset,
    ratesMap,
    forceRefresh: Boolean(parsed.data.forceRefresh),
  });

  return NextResponse.json({
    ok: true,
    ...snapshot,
    ratesMap,
  });
}
