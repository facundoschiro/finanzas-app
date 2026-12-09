import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { resolveQuotesForAssets } from "@/lib/investments/market-quotes";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";
import type { ExchangeRate } from "@/types/finance";
import type { InvestmentAsset } from "@/types/investments";

const AssetSchema = z.object({
  id: z.string().min(1),
  user_id: z.string().default(""),
  ticker: z.string().min(1),
  ticker_usd: z.string().nullable().default(null),
  ticker_usa: z.string().nullable().default(null),
  fci_slug: z.string().nullable().default(null),
  nombre: z.string().default(""),
  asset_class: z.enum([
    "CEDEAR",
    "ETF",
    "ACCION_AR",
    "ACCION_US",
    "ON",
    "BONO",
    "FCI",
    "CRIPTO",
    "OTRO",
  ]),
  valuation_profile: z
    .enum(["OPERATIVA", "BANCO", "ETF", "RENTA_FIJA", "CRIPTO"])
    .default("OPERATIVA"),
  moneda_cotizacion: z.enum(["ARS", "USD"]).default("ARS"),
  ratio_cedear: z.number().nullable().default(null),
  quote_unit_divisor: z.number().positive().default(1),
  sector: z.string().nullable().default(null),
  en_watchlist: z.boolean().default(false),
  precio_manual_ars: z.number().nullable().default(null),
  precio_manual_usd: z.number().nullable().default(null),
  updated_at: z.string().optional(),
});

const QuotesRequestSchema = z.object({
  assets: z.array(AssetSchema).optional(),
  forceRefresh: z.boolean().optional(),
});

async function authorizeRequest() {
  if (!isSupabaseConfigured()) {
    return { ok: true as const, supabase: null, userId: null };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false as const, status: 401, error: "Sesión inválida" };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, status: 401, error: "No autenticado" };
  }

  const hasVerifiedFactor = (user.factors ?? []).some(
    (factor) => factor.status === "verified"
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
    return { ok: false as const, status: 403, error: "Se requiere 2FA" };
  }

  return { ok: true as const, supabase, userId: user.id };
}

async function getCurrentRatesMap(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>> | null
) {
  let rates: ExchangeRate[] = [];
  const today = getTodayIso();

  if (supabase) {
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
        const admin = createAdminClient();
        if (admin) {
          void admin
            .from("exchange_rates")
            .upsert(liveRates, { onConflict: "fecha,tipo" });
        } else if (supabase) {
          void supabase.rpc("upsert_daily_exchange_rates", {
            p_rates: liveRates,
          });
        }
      }
    } catch {
      // Fallback
    }
  }

  return rates.length > 0 ? getLatestRatesMap(rates) : DEFAULT_FALLBACK_RATES;
}

export async function GET() {
  const auth = await authorizeRequest();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  let assets: InvestmentAsset[] = [];
  if (auth.supabase && auth.userId) {
    const { data } = await auth.supabase
      .from("inv_assets")
      .select("*")
      .eq("user_id", auth.userId);
    assets = (data ?? []) as InvestmentAsset[];
  }

  const ratesMap = await getCurrentRatesMap(auth.supabase);
  const result = await resolveQuotesForAssets({
    assets,
    ratesMap,
    forceRefresh: false,
  });

  return NextResponse.json({
    ok: true,
    ...result,
  });
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRequest();
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = QuotesRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Payload inválido para cotizaciones" },
      { status: 400 }
    );
  }

  let assets = (parsed.data.assets ?? []) as InvestmentAsset[];
  if (assets.length === 0 && auth.supabase && auth.userId) {
    const { data } = await auth.supabase
      .from("inv_assets")
      .select("*")
      .eq("user_id", auth.userId);
    assets = (data ?? []) as InvestmentAsset[];
  }

  const ratesMap = await getCurrentRatesMap(auth.supabase);
  const result = await resolveQuotesForAssets({
    assets,
    ratesMap,
    forceRefresh: Boolean(parsed.data.forceRefresh),
  });

  return NextResponse.json({
    ok: true,
    ...result,
  });
}
