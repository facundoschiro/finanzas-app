import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { DEFAULT_INVESTMENT_SETTINGS } from "@/lib/investments/catalog";
import { getCachedCedearRatiosSnapshot } from "@/lib/investments/cedear-ratios-sync";
import { resolveQuotesForAssets } from "@/lib/investments/market-quotes";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExchangeRate, Profile } from "@/types/finance";
import type {
  FairValueProfile,
  HydratedInvestmentsData,
  InvestmentAsset,
  InvestmentSettings,
  InvestmentTransaction,
  QualityLabel,
  RetirementScenario,
  RetirementWindowMonths,
  SavedValuation,
  ValuationConviction,
  ValuationMoat,
  ValuationThesisState,
} from "@/types/investments";

function normalizeAssetRow(row: Record<string, unknown>): InvestmentAsset {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    ticker: String(row.ticker ?? "").toUpperCase(),
    ticker_usd: row.ticker_usd ? String(row.ticker_usd).toUpperCase() : null,
    ticker_usa: row.ticker_usa ? String(row.ticker_usa).toUpperCase() : null,
    fci_slug: row.fci_slug ? String(row.fci_slug) : null,
    nombre: String(row.nombre ?? ""),
    asset_class: row.asset_class as InvestmentAsset["asset_class"],
    valuation_profile:
      (row.valuation_profile as InvestmentAsset["valuation_profile"]) ??
      "OPERATIVA",
    moneda_cotizacion:
      (row.moneda_cotizacion as InvestmentAsset["moneda_cotizacion"]) ?? "ARS",
    ratio_cedear:
      row.ratio_cedear !== null && row.ratio_cedear !== undefined
        ? Number(row.ratio_cedear)
        : null,
    quote_unit_divisor:
      row.quote_unit_divisor !== null && row.quote_unit_divisor !== undefined
        ? Number(row.quote_unit_divisor) || 1
        : 1,
    sector: row.sector ? String(row.sector) : null,
    en_watchlist: Boolean(row.en_watchlist),
    precio_manual_ars:
      row.precio_manual_ars !== null && row.precio_manual_ars !== undefined
        ? Number(row.precio_manual_ars)
        : null,
    precio_manual_usd:
      row.precio_manual_usd !== null && row.precio_manual_usd !== undefined
        ? Number(row.precio_manual_usd)
        : null,
    fixed_income_meta:
      row.fixed_income_meta &&
      typeof row.fixed_income_meta === "object" &&
      !Array.isArray(row.fixed_income_meta)
        ? (row.fixed_income_meta as InvestmentAsset["fixed_income_meta"])
        : null,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function normalizeTransactionRow(
  row: Record<string, unknown>
): InvestmentTransaction {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    asset_id: String(row.asset_id),
    tipo: row.tipo as InvestmentTransaction["tipo"],
    fecha: String(row.fecha),
    cantidad: Number(row.cantidad) || 0,
    precio_unitario: Number(row.precio_unitario) || 0,
    moneda: (row.moneda as InvestmentTransaction["moneda"]) ?? "ARS",
    comision: Number(row.comision) || 0,
    impuestos: Number(row.impuestos) || 0,
    fx_rate_snapshot: Number(row.fx_rate_snapshot) || 1,
    fx_rate_tipo:
      (row.fx_rate_tipo as InvestmentTransaction["fx_rate_tipo"]) ?? "MEP",
    split_factor:
      row.split_factor !== null && row.split_factor !== undefined
        ? Number(row.split_factor)
        : null,
    broker: row.broker ? String(row.broker) : null,
    notas: row.notas ? String(row.notas) : null,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function normalizeSettingsRow(
  row: Record<string, unknown> | null | undefined,
  userId: string
): InvestmentSettings {
  if (!row) {
    return {
      user_id: userId,
      ...DEFAULT_INVESTMENT_SETTINGS,
    };
  }

  return {
    user_id: userId,
    dolar_referencia:
      row.dolar_referencia === "CCL" ? "CCL" : "MEP",
    moneda_display: row.moneda_display === "ARS" ? "ARS" : "USD",
    comision_broker_pct:
      row.comision_broker_pct !== undefined
        ? Number(row.comision_broker_pct)
        : DEFAULT_INVESTMENT_SETTINGS.comision_broker_pct,
    derechos_mercado_pct:
      row.derechos_mercado_pct !== undefined
        ? Number(row.derechos_mercado_pct)
        : DEFAULT_INVESTMENT_SETTINGS.derechos_mercado_pct,
    iva_comisiones_pct:
      row.iva_comisiones_pct !== undefined
        ? Number(row.iva_comisiones_pct)
        : DEFAULT_INVESTMENT_SETTINGS.iva_comisiones_pct,
    swr_default_pct:
      row.swr_default_pct !== undefined
        ? Number(row.swr_default_pct)
        : DEFAULT_INVESTMENT_SETTINGS.swr_default_pct,
    featured_watchlist: Array.isArray(row.featured_watchlist)
      ? row.featured_watchlist
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean)
      : [],
    telegram_alerts_enabled:
      typeof row.telegram_alerts_enabled === "boolean"
        ? row.telegram_alerts_enabled
        : true,
    target_weights_json:
      row.target_weights_json &&
      typeof row.target_weights_json === "object" &&
      !Array.isArray(row.target_weights_json)
        ? Object.fromEntries(
            Object.entries(row.target_weights_json as Record<string, unknown>)
              .map(([k, v]): [string, number] => [k, Number(v)])
              .filter(
                (entry): entry is [string, number] =>
                  Number.isFinite(entry[1]) && entry[1] >= 0
              )
          )
        : {},
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function normalizeRetirementScenarioRow(
  row: Record<string, unknown>
): RetirementScenario {
  const rawWindow = Number(row.ventana_finanzas_meses);
  const ventana: RetirementWindowMonths =
    rawWindow === 3 || rawWindow === 12 ? rawWindow : 6;
  return {
    id: String(row.id),
    user_id: row.user_id ? String(row.user_id) : undefined,
    nombre: String(row.nombre ?? "Plan de retiro"),
    capital_inicial_usd: Number(row.capital_inicial_usd) || 0,
    aporte_mensual_usd: Number(row.aporte_mensual_usd) || 0,
    tasa_real_anual_pct: Number(row.tasa_real_anual_pct) || 7,
    anios: Math.max(1, Math.round(Number(row.anios) || 20)),
    gasto_mensual_objetivo_usd: Number(row.gasto_mensual_objetivo_usd) || 1500,
    swr_pct: Number(row.swr_pct) || 4,
    capitalizacion: row.capitalizacion === "ANUAL" ? "ANUAL" : "MENSUAL",
    usar_datos_finanzas: Boolean(row.usar_datos_finanzas),
    ventana_finanzas_meses: ventana,
    es_principal: Boolean(row.es_principal),
    volatilidad_anual_pct:
      row.volatilidad_anual_pct !== undefined &&
      row.volatilidad_anual_pct !== null
        ? Number(row.volatilidad_anual_pct)
        : 15,
    ingreso_pasivo_extra_usd:
      row.ingreso_pasivo_extra_usd !== undefined &&
      row.ingreso_pasivo_extra_usd !== null
        ? Number(row.ingreso_pasivo_extra_usd)
        : 0,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

function normalizeValuationRow(row: Record<string, unknown>): SavedValuation {
  const profile: FairValueProfile =
    row.valuation_profile === "BANCO" || row.valuation_profile === "ETF"
      ? row.valuation_profile
      : "OPERATIVA";
  const qualityLabel: QualityLabel =
    row.quality_label === "ALTA" || row.quality_label === "TRAMPA"
      ? row.quality_label
      : "ACEPTABLE";
  const snapJson =
    row.fundamentals_snapshot_json &&
    typeof row.fundamentals_snapshot_json === "object"
      ? (row.fundamentals_snapshot_json as Record<string, unknown>)
      : {};
  const radarMeta =
    snapJson._radar && typeof snapJson._radar === "object"
      ? (snapJson._radar as Record<string, unknown>)
      : {};

  const rawRefFv =
    row.fair_value_referencia_usd ?? radarMeta.fair_value_referencia_usd;
  const rawRefSrc = row.referencia_fuente ?? radarMeta.referencia_fuente;
  const rawPais = row.pais ?? radarMeta.pais;
  const rawEstado = row.estado_tesis ?? radarMeta.estado_tesis;
  const rawConv = row.conviccion ?? radarMeta.conviccion;
  const rawMoat = row.moat_manual ?? radarMeta.moat_manual;
  const rawFav =
    row.es_favorito !== undefined ? row.es_favorito : radarMeta.es_favorito;

  const estadoTesis: ValuationThesisState =
    rawEstado === "COMPRAR" || rawEstado === "DESCARTADA" ? rawEstado : "RADAR";
  const conviccion: ValuationConviction | null =
    rawConv === "ALTA" || rawConv === "MEDIA" || rawConv === "BAJA"
      ? rawConv
      : null;
  const moatManual: ValuationMoat | null =
    rawMoat === "AMPLIO" || rawMoat === "ESTRECHO" || rawMoat === "NINGUNO"
      ? rawMoat
      : null;

  return {
    id: String(row.id),
    user_id: row.user_id ? String(row.user_id) : undefined,
    ticker: String(row.ticker ?? "").toUpperCase(),
    ticker_cedear: row.ticker_cedear ? String(row.ticker_cedear).toUpperCase() : null,
    nombre: String(row.nombre ?? ""),
    valuation_profile: profile,
    ratio_cedear:
      row.ratio_cedear !== null && row.ratio_cedear !== undefined
        ? Number(row.ratio_cedear)
        : null,
    sector: row.sector ? String(row.sector) : null,
    pais: rawPais ? String(rawPais) : null,
    moneda_analisis: String(row.moneda_analisis ?? "USD"),
    precio_actual_usd: Number(row.precio_actual_usd) || 0,
    fair_value_usd: Number(row.fair_value_usd) || 0,
    fair_value_conservador_usd:
      row.fair_value_conservador_usd !== null &&
      row.fair_value_conservador_usd !== undefined
        ? Number(row.fair_value_conservador_usd)
        : null,
    fair_value_optimista_usd:
      row.fair_value_optimista_usd !== null &&
      row.fair_value_optimista_usd !== undefined
        ? Number(row.fair_value_optimista_usd)
        : null,
    fair_value_referencia_usd:
      rawRefFv !== null && rawRefFv !== undefined && Number.isFinite(Number(rawRefFv))
        ? Number(rawRefFv)
        : null,
    referencia_fuente: rawRefSrc ? String(rawRefSrc) : null,
    estado_tesis: estadoTesis,
    conviccion,
    moat_manual: moatManual,
    es_favorito: Boolean(rawFav),
    margen_seguridad_pct: Number(row.margen_seguridad_pct) || 0,
    upside_pct: Number(row.upside_pct) || 0,
    cagr_proyectado_pct:
      row.cagr_proyectado_pct !== null && row.cagr_proyectado_pct !== undefined
        ? Number(row.cagr_proyectado_pct)
        : null,
    quality_score: Number(row.quality_score) || 0,
    quality_label: qualityLabel,
    inputs_json:
      row.inputs_json && typeof row.inputs_json === "object"
        ? (row.inputs_json as Record<string, unknown>)
        : {},
    fundamentals_snapshot_json: snapJson,
    notas: row.notas ? String(row.notas) : null,
    valuated_at: row.valuated_at
      ? String(row.valuated_at)
      : new Date().toISOString(),
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export function buildEmptyInvestmentsSnapshot(): HydratedInvestmentsData {
  return {
    mode: "demo",
    currentUser: {
      id: "local-user",
      nombre: "Modo Local",
      email: "local@bitacora.app",
      telegram_chat_id: null,
    },
    settings: { ...DEFAULT_INVESTMENT_SETTINGS },
    assets: [],
    transactions: [],
    retirementScenarios: [],
    valuations: [],
    exchangeRates: [],
    initialQuotes: {},
    cedearRatiosSnapshot: null,
  };
}

export async function loadInvestmentsDataForUser(
  supabase: SupabaseClient,
  userId: string,
  options?: {
    email?: string;
    userMetadata?: Record<string, unknown>;
    skipQuoteResolution?: boolean;
  }
): Promise<HydratedInvestmentsData> {
  const [
    { data: profileData },
    { data: settingsData },
    { data: assetsData },
    { data: txData },
    { data: scenariosData },
    { data: valuationsData },
    { data: ratesData },
    cedearRatiosSnapshot,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase
      .from("inv_user_settings")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle()
      .then((res) => (res.error ? { data: null } : res)),
    supabase
      .from("inv_assets")
      .select("*")
      .eq("user_id", userId)
      .order("ticker", { ascending: true })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("inv_transactions")
      .select("*")
      .eq("user_id", userId)
      .order("fecha", { ascending: false })
      .order("created_at", { ascending: false })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("inv_retirement_scenarios")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("inv_valuations")
      .select("*")
      .eq("user_id", userId)
      .order("margen_seguridad_pct", { ascending: false })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("exchange_rates")
      .select("*")
      .order("fecha", { ascending: false })
      .limit(150)
      .then((res) => (res.error ? { data: [] } : res)),
    getCachedCedearRatiosSnapshot(supabase).catch(() => null),
  ]);

  const currentUser: Profile = (profileData as Profile | null) ?? {
    id: userId,
    nombre:
      (options?.userMetadata?.full_name as string | undefined) ||
      (options?.userMetadata?.name as string | undefined) ||
      options?.email?.split("@")[0] ||
      "Usuario",
    email: options?.email ?? "",
    telegram_chat_id: null,
  };

  let exchangeRates: ExchangeRate[] = (
    (ratesData ?? []) as Array<Record<string, unknown>>
  ).map((r) => ({
    ...(r.id ? { id: String(r.id) } : {}),
    fecha: String(r.fecha),
    tipo: r.tipo as ExchangeRate["tipo"],
    compra: Number(r.compra) || 0,
    venta: Number(r.venta) || 0,
  }));

  const today = getTodayIso();
  const hasTodayMep = exchangeRates.some(
    (r) => r.tipo === "MEP" && r.fecha === today
  );
  const hasTodayCcl = exchangeRates.some(
    (r) => r.tipo === "CCL" && r.fecha === today
  );
  if (exchangeRates.length === 0 || !hasTodayMep || !hasTodayCcl) {
    try {
      const liveRates = await fetchDolarApiRates();
      if (liveRates.length > 0) {
        exchangeRates = [...liveRates, ...exchangeRates];
        const admin = createAdminClient();
        if (admin) {
          void admin
            .from("exchange_rates")
            .upsert(liveRates, { onConflict: "fecha,tipo" });
        } else {
          void supabase.rpc("upsert_daily_exchange_rates", {
            p_rates: liveRates,
          });
        }
      }
    } catch {
      // Fallback al mapa estático
    }
  }

  const assets = ((assetsData ?? []) as Array<Record<string, unknown>>).map(
    normalizeAssetRow
  );
  const transactions = ((txData ?? []) as Array<Record<string, unknown>>).map(
    normalizeTransactionRow
  );
  const retirementScenarios = (
    (scenariosData ?? []) as Array<Record<string, unknown>>
  ).map(normalizeRetirementScenarioRow);
  const valuations = (
    (valuationsData ?? []) as Array<Record<string, unknown>>
  ).map(normalizeValuationRow);
  const settings = normalizeSettingsRow(
    settingsData as Record<string, unknown> | null,
    userId
  );

  const ratesMap =
    exchangeRates.length > 0
      ? getLatestRatesMap(exchangeRates)
      : DEFAULT_FALLBACK_RATES;

  let initialQuotes = {};
  if (!options?.skipQuoteResolution && assets.length > 0) {
    try {
      const resolved = await resolveQuotesForAssets({
        assets,
        ratesMap,
        forceRefresh: false,
      });
      initialQuotes = resolved.quotes;
    } catch {
      // El cliente reintenta sin bloquear el render inicial
    }
  }

  return {
    mode: "supabase",
    currentUser,
    settings,
    assets,
    transactions,
    retirementScenarios,
    valuations,
    exchangeRates,
    initialQuotes,
    cedearRatiosSnapshot,
  };
}

export async function loadInitialInvestmentsData(): Promise<HydratedInvestmentsData | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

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
    return null;
  }

  return loadInvestmentsDataForUser(supabase, user.id, {
    email: user.email,
    userMetadata: user.user_metadata,
  });
}
