"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadInitialInvestmentsData } from "@/lib/supabase/investments-loader";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  FairValueProfile,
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

async function requireAuthenticatedInvestmentsClient() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, error: "Supabase no configurado" };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false as const, error: "No se pudo inicializar sesión" };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, error: "Sesión expirada. Volvé a ingresar." };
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
    return {
      ok: false as const,
      error: "Se requiere completar la verificación en dos pasos (2FA).",
    };
  }

  return { ok: true as const, supabase, user };
}

function isMissingColumnError(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return (
    error.code === "42703" ||
    error.code === "PGRST204" ||
    /column|schema cache/i.test(error.message ?? "")
  );
}

const FixedIncomeMetaSchema = z.object({
  fechaEmision: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  fechaVencimiento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cuponAnualPct: z.number().min(0).max(100),
  frecuenciaCupon: z.enum([
    "MENSUAL",
    "TRIMESTRAL",
    "SEMESTRAL",
    "ANUAL",
    "BULLET",
  ]),
  tipoAmortizacion: z.enum(["BULLET", "ESCALONADA"]),
  monedaPago: z.enum(["ARS", "USD"]),
  amortizacionesPersonalizadas: z
    .array(
      z.object({
        fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        porcentajeVn: z.number().min(0).max(100),
      })
    )
    .max(60)
    .optional(),
  notas: z.string().trim().max(500).optional(),
});

const SettingsSchema = z.object({
  dolar_referencia: z.enum(["CCL", "MEP"]),
  moneda_display: z.enum(["ARS", "USD"]),
  comision_broker_pct: z.number().min(0).max(20),
  derechos_mercado_pct: z.number().min(0).max(10),
  iva_comisiones_pct: z.number().min(0).max(50),
  swr_default_pct: z.number().positive().max(20),
  featured_watchlist: z.array(z.string().trim().min(1).max(24)).max(100).optional(),
  telegram_alerts_enabled: z.boolean().optional(),
  target_weights_json: z
    .record(z.string().max(40), z.number().min(0).max(100))
    .optional(),
});

const AssetInputSchema = z.object({
  id: z.string().uuid().optional(),
  ticker: z.string().trim().min(1).max(32),
  ticker_usd: z.string().trim().max(32).nullable().optional(),
  ticker_usa: z.string().trim().max(32).nullable().optional(),
  fci_slug: z.string().trim().max(160).nullable().optional(),
  nombre: z.string().trim().min(1).max(160),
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
  ratio_cedear: z.number().positive().nullable().optional(),
  quote_unit_divisor: z.number().positive().default(1),
  sector: z.string().trim().max(80).nullable().optional(),
  en_watchlist: z.boolean().optional(),
  precio_manual_ars: z.number().positive().nullable().optional(),
  precio_manual_usd: z.number().positive().nullable().optional(),
  fixed_income_meta: FixedIncomeMetaSchema.nullable().optional(),
});

const TransactionInputSchema = z.object({
  asset_id: z.string().uuid().optional(),
  new_asset: AssetInputSchema.omit({ id: true }).optional(),
  tipo: z.enum(["COMPRA", "VENTA", "DIVIDENDO", "SPLIT"]),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cantidad: z.number().min(0),
  precio_unitario: z.number().min(0),
  moneda: z.enum(["ARS", "USD"]),
  comision: z.number().min(0).default(0),
  impuestos: z.number().min(0).default(0),
  fx_rate_snapshot: z.number().positive(),
  fx_rate_tipo: z.enum([
    "CCL",
    "MEP",
    "CRIPTO",
    "OFICIAL",
    "MANUAL",
    "USD_DIRECTO",
  ]),
  split_factor: z.number().positive().nullable().optional(),
  broker: z.string().trim().max(80).nullable().optional(),
  notas: z.string().trim().max(500).nullable().optional(),
});

function revalidateInvestmentsRoutes() {
  revalidatePath("/inversiones");
  revalidatePath("/inversiones/destacados");
  revalidatePath("/inversiones/fair-value");
  revalidatePath("/inversiones/arbitraje");
  revalidatePath("/inversiones/renta-fija");
  revalidatePath("/inversiones/rebalanceo");
  revalidatePath("/inversiones/impuestos");
  revalidatePath("/inversiones/retiro");
  revalidatePath("/inversiones/ajustes");
}

function normalizeNumericAsset(row: Record<string, unknown>): InvestmentAsset {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    ticker: String(row.ticker).toUpperCase(),
    ticker_usd: row.ticker_usd ? String(row.ticker_usd).toUpperCase() : null,
    ticker_usa: row.ticker_usa ? String(row.ticker_usa).toUpperCase() : null,
    fci_slug: row.fci_slug ? String(row.fci_slug) : null,
    nombre: String(row.nombre),
    asset_class: row.asset_class as InvestmentAsset["asset_class"],
    valuation_profile:
      row.valuation_profile as InvestmentAsset["valuation_profile"],
    moneda_cotizacion:
      row.moneda_cotizacion as InvestmentAsset["moneda_cotizacion"],
    ratio_cedear:
      row.ratio_cedear !== null && row.ratio_cedear !== undefined
        ? Number(row.ratio_cedear)
        : null,
    quote_unit_divisor: Number(row.quote_unit_divisor) || 1,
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

function normalizeNumericTx(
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
    moneda: row.moneda as InvestmentTransaction["moneda"],
    comision: Number(row.comision) || 0,
    impuestos: Number(row.impuestos) || 0,
    fx_rate_snapshot: Number(row.fx_rate_snapshot) || 1,
    fx_rate_tipo: row.fx_rate_tipo as InvestmentTransaction["fx_rate_tipo"],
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

export async function upsertInvestmentSettingsAction(
  input: z.infer<typeof SettingsSchema>
): Promise<
  { ok: true; settings: InvestmentSettings } | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = SettingsSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Configuración inválida." };
  }

  const basePayload = {
    user_id: auth.user.id,
    dolar_referencia: parsed.data.dolar_referencia,
    moneda_display: parsed.data.moneda_display,
    comision_broker_pct: parsed.data.comision_broker_pct,
    derechos_mercado_pct: parsed.data.derechos_mercado_pct,
    iva_comisiones_pct: parsed.data.iva_comisiones_pct,
    swr_default_pct: parsed.data.swr_default_pct,
  };

  const extPayload: Record<string, unknown> = { ...basePayload };
  if (parsed.data.featured_watchlist !== undefined) {
    extPayload.featured_watchlist = Array.from(
      new Set(
        parsed.data.featured_watchlist.map((t) => t.trim().toUpperCase()).filter(Boolean)
      )
    );
  }
  if (parsed.data.telegram_alerts_enabled !== undefined) {
    extPayload.telegram_alerts_enabled = parsed.data.telegram_alerts_enabled;
  }
  if (parsed.data.target_weights_json !== undefined) {
    extPayload.target_weights_json = parsed.data.target_weights_json;
  }

  let { data, error } = await auth.supabase
    .from("inv_user_settings")
    .upsert(extPayload, { onConflict: "user_id" })
    .select("*")
    .single();

  if (error && isMissingColumnError(error)) {
    const fallback = await auth.supabase
      .from("inv_user_settings")
      .upsert(basePayload, { onConflict: "user_id" })
      .select("*")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo guardar la configuración.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    settings: {
      user_id: auth.user.id,
      dolar_referencia: data.dolar_referencia,
      moneda_display: data.moneda_display,
      comision_broker_pct: Number(data.comision_broker_pct),
      derechos_mercado_pct: Number(data.derechos_mercado_pct),
      iva_comisiones_pct: Number(data.iva_comisiones_pct),
      swr_default_pct: Number(data.swr_default_pct),
      featured_watchlist: Array.isArray(data.featured_watchlist)
        ? data.featured_watchlist.filter((x: unknown): x is string => typeof x === "string")
        : parsed.data.featured_watchlist ?? [],
      telegram_alerts_enabled:
        typeof data.telegram_alerts_enabled === "boolean"
          ? data.telegram_alerts_enabled
          : parsed.data.telegram_alerts_enabled ?? true,
      target_weights_json:
        data.target_weights_json && typeof data.target_weights_json === "object"
          ? (data.target_weights_json as Record<string, number>)
          : parsed.data.target_weights_json ?? {},
      created_at: data.created_at,
      updated_at: data.updated_at,
    },
  };
}

export async function updateFeaturedWatchlistAction(
  tickers: string[]
): Promise<{ ok: true; watchlist: string[] } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const clean = Array.from(
    new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean))
  ).slice(0, 100);

  const { error } = await auth.supabase
    .from("inv_user_settings")
    .upsert(
      { user_id: auth.user.id, featured_watchlist: clean },
      { onConflict: "user_id" }
    );

  if (error) {
    return {
      ok: false,
      error: isMissingColumnError(error)
        ? "Falta aplicar la migración 0011_investments_suite_v4.sql en Supabase."
        : error.message,
    };
  }

  revalidateInvestmentsRoutes();
  return { ok: true, watchlist: clean };
}

export async function saveTargetWeightsAction(
  weights: Record<string, number>
): Promise<{ ok: true; weights: Record<string, number> } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const sanitized: Record<string, number> = {};
  for (const [k, val] of Object.entries(weights)) {
    const key = k.trim();
    if (!key) continue;
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0 && num <= 100) {
      sanitized[key] = Math.round(num * 100) / 100;
    }
  }

  const { error } = await auth.supabase
    .from("inv_user_settings")
    .upsert(
      { user_id: auth.user.id, target_weights_json: sanitized },
      { onConflict: "user_id" }
    );

  if (error) {
    return {
      ok: false,
      error: isMissingColumnError(error)
        ? "Falta aplicar la migración 0011_investments_suite_v4.sql en Supabase."
        : error.message,
    };
  }

  revalidateInvestmentsRoutes();
  return { ok: true, weights: sanitized };
}

export async function upsertInvestmentAssetAction(
  input: z.infer<typeof AssetInputSchema>
): Promise<{ ok: true; asset: InvestmentAsset } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = AssetInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos del activo inválidos." };
  }

  const v = parsed.data;
  const ticker = v.ticker.toUpperCase();
  const basePayload = {
    user_id: auth.user.id,
    ticker,
    ticker_usd: v.ticker_usd ? v.ticker_usd.toUpperCase() : null,
    ticker_usa: v.ticker_usa ? v.ticker_usa.toUpperCase() : null,
    fci_slug: v.fci_slug ?? null,
    nombre: v.nombre,
    asset_class: v.asset_class,
    valuation_profile: v.valuation_profile,
    moneda_cotizacion: v.moneda_cotizacion,
    ratio_cedear: v.ratio_cedear ?? null,
    quote_unit_divisor: v.quote_unit_divisor,
    sector: v.sector ?? null,
    en_watchlist: v.en_watchlist ?? false,
    precio_manual_ars: v.precio_manual_ars ?? null,
    precio_manual_usd: v.precio_manual_usd ?? null,
  };
  const payload =
    v.fixed_income_meta !== undefined
      ? { ...basePayload, fixed_income_meta: v.fixed_income_meta }
      : basePayload;

  const runSave = (body: Record<string, unknown>) =>
    (v.id
      ? auth.supabase
          .from("inv_assets")
          .update(body)
          .eq("id", v.id)
          .eq("user_id", auth.user.id)
      : auth.supabase
          .from("inv_assets")
          .upsert(body, { onConflict: "user_id,ticker" })
    )
      .select("*")
      .single();

  let { data, error } = await runSave(payload);
  if (error && isMissingColumnError(error) && v.fixed_income_meta !== undefined) {
    const fallback = await runSave(basePayload);
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo guardar el activo.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    asset: normalizeNumericAsset(data as Record<string, unknown>),
  };
}

export async function updateAssetFixedIncomeMetaAction(params: {
  assetId: string;
  fixed_income_meta: InvestmentAsset["fixed_income_meta"];
}): Promise<{ ok: true; asset: InvestmentAsset } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  if (params.fixed_income_meta !== null && params.fixed_income_meta !== undefined) {
    const parsed = FixedIncomeMetaSchema.safeParse(params.fixed_income_meta);
    if (!parsed.success) {
      return { ok: false, error: "Metadatos de renta fija inválidos." };
    }
  }

  const { data, error } = await auth.supabase
    .from("inv_assets")
    .update({ fixed_income_meta: params.fixed_income_meta ?? null })
    .eq("id", params.assetId)
    .eq("user_id", auth.user.id)
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: isMissingColumnError(error)
        ? "Falta aplicar la migración 0011_investments_suite_v4.sql en Supabase."
        : error?.message ?? "No se pudo guardar el cronograma.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    asset: normalizeNumericAsset(data as Record<string, unknown>),
  };
}

export async function updateAssetManualPriceAction(params: {
  assetId: string;
  precio_manual_ars: number | null;
  precio_manual_usd: number | null;
}): Promise<{ ok: true; asset: InvestmentAsset } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const { data, error } = await auth.supabase
    .from("inv_assets")
    .update({
      precio_manual_ars:
        params.precio_manual_ars && params.precio_manual_ars > 0
          ? params.precio_manual_ars
          : null,
      precio_manual_usd:
        params.precio_manual_usd && params.precio_manual_usd > 0
          ? params.precio_manual_usd
          : null,
    })
    .eq("id", params.assetId)
    .eq("user_id", auth.user.id)
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo actualizar el precio manual.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    asset: normalizeNumericAsset(data as Record<string, unknown>),
  };
}

export async function deleteInvestmentAssetAction(
  assetId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const { error } = await auth.supabase
    .from("inv_assets")
    .delete()
    .eq("id", assetId)
    .eq("user_id", auth.user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateInvestmentsRoutes();
  return { ok: true };
}

export async function createInvestmentTransactionAction(
  input: z.infer<typeof TransactionInputSchema>
): Promise<
  | { ok: true; asset: InvestmentAsset; transaction: InvestmentTransaction }
  | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = TransactionInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Revisá los datos de la operación." };
  }

  const v = parsed.data;
  if ((v.tipo === "COMPRA" || v.tipo === "VENTA") && v.cantidad <= 0) {
    return { ok: false, error: "La cantidad debe ser mayor a 0." };
  }
  if (v.tipo === "SPLIT" && (!v.split_factor || v.split_factor <= 0)) {
    return { ok: false, error: "Ingresá un factor de split válido (ej. 2)." };
  }
  if (v.tipo === "DIVIDENDO" && v.precio_unitario <= 0) {
    return { ok: false, error: "Ingresá el monto del dividendo." };
  }

  let resolvedAsset: InvestmentAsset | null = null;
  if (v.asset_id) {
    const { data: existingAsset } = await auth.supabase
      .from("inv_assets")
      .select("*")
      .eq("id", v.asset_id)
      .eq("user_id", auth.user.id)
      .maybeSingle();

    if (existingAsset) {
      resolvedAsset = normalizeNumericAsset(
        existingAsset as Record<string, unknown>
      );
    }
  }

  if (!resolvedAsset && v.new_asset) {
    const assetResult = await upsertInvestmentAssetAction(v.new_asset);
    if (!assetResult.ok) {
      return assetResult;
    }
    resolvedAsset = assetResult.asset;
  }

  if (!resolvedAsset) {
    return { ok: false, error: "Seleccioná o creá un activo válido." };
  }

  const { data: txData, error: txError } = await auth.supabase
    .from("inv_transactions")
    .insert({
      user_id: auth.user.id,
      asset_id: resolvedAsset.id,
      tipo: v.tipo,
      fecha: v.fecha,
      cantidad: v.cantidad,
      precio_unitario: v.precio_unitario,
      moneda: v.moneda,
      comision: v.comision,
      impuestos: v.impuestos,
      fx_rate_snapshot: v.fx_rate_snapshot,
      fx_rate_tipo: v.fx_rate_tipo,
      split_factor: v.split_factor ?? null,
      broker: v.broker ?? null,
      notas: v.notas ?? null,
    })
    .select("*")
    .single();

  if (txError || !txData) {
    return {
      ok: false,
      error: txError?.message ?? "No se pudo guardar la operación.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    asset: resolvedAsset,
    transaction: normalizeNumericTx(txData as Record<string, unknown>),
  };
}

export async function bulkCreateInvestmentTransactionsAction(
  inputs: z.infer<typeof TransactionInputSchema>[]
): Promise<
  | {
      ok: true;
      assets: InvestmentAsset[];
      transactions: InvestmentTransaction[];
    }
  | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = z.array(TransactionInputSchema).min(1).max(500).safeParse(inputs);
  if (!parsed.success) {
    return { ok: false, error: "El lote contiene filas con formato inválido." };
  }

  for (const v of parsed.data) {
    if ((v.tipo === "COMPRA" || v.tipo === "VENTA") && v.cantidad <= 0) {
      return { ok: false, error: "Todas las compras/ventas deben tener cantidad mayor a 0." };
    }
    if (v.tipo === "SPLIT" && (!v.split_factor || v.split_factor <= 0)) {
      return { ok: false, error: "Factor de split inválido en el lote." };
    }
    if (v.tipo === "DIVIDENDO" && v.precio_unitario <= 0) {
      return { ok: false, error: "Todos los dividendos deben tener monto mayor a 0." };
    }
  }

  const { data: existingAssetsData, error: existingErr } = await auth.supabase
    .from("inv_assets")
    .select("*")
    .eq("user_id", auth.user.id);

  if (existingErr) {
    return { ok: false, error: existingErr.message };
  }

  const byId = new Map<string, InvestmentAsset>();
  const byTicker = new Map<string, InvestmentAsset>();
  for (const rawRow of existingAssetsData ?? []) {
    const asset = normalizeNumericAsset(rawRow as Record<string, unknown>);
    byId.set(asset.id, asset);
    byTicker.set(asset.ticker.toUpperCase(), asset);
  }

  const touchedAssets = new Map<string, InvestmentAsset>();
  const txPayloads: Record<string, unknown>[] = [];

  for (const v of parsed.data) {
    let resolvedAsset: InvestmentAsset | null = v.asset_id
      ? byId.get(v.asset_id) ?? null
      : null;

    if (!resolvedAsset && v.new_asset) {
      const upperTicker = v.new_asset.ticker.trim().toUpperCase();
      resolvedAsset = byTicker.get(upperTicker) ?? null;
      if (!resolvedAsset) {
        const assetResult = await upsertInvestmentAssetAction(v.new_asset);
        if (!assetResult.ok) {
          return assetResult;
        }
        resolvedAsset = assetResult.asset;
        byId.set(resolvedAsset.id, resolvedAsset);
        byTicker.set(resolvedAsset.ticker.toUpperCase(), resolvedAsset);
      }
    }

    if (!resolvedAsset) {
      return { ok: false, error: "No se pudo resolver uno de los activos del lote." };
    }

    touchedAssets.set(resolvedAsset.id, resolvedAsset);
    txPayloads.push({
      user_id: auth.user.id,
      asset_id: resolvedAsset.id,
      tipo: v.tipo,
      fecha: v.fecha,
      cantidad: v.cantidad,
      precio_unitario: v.precio_unitario,
      moneda: v.moneda,
      comision: v.comision,
      impuestos: v.impuestos,
      fx_rate_snapshot: v.fx_rate_snapshot,
      fx_rate_tipo: v.fx_rate_tipo,
      split_factor: v.split_factor ?? null,
      broker: v.broker ?? null,
      notas: v.notas ?? null,
    });
  }

  const { data: insertedRows, error: insertErr } = await auth.supabase
    .from("inv_transactions")
    .insert(txPayloads)
    .select("*");

  if (insertErr || !insertedRows) {
    return {
      ok: false,
      error: insertErr?.message ?? "No se pudo guardar el lote de operaciones.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    assets: Array.from(touchedAssets.values()),
    transactions: insertedRows.map((r) =>
      normalizeNumericTx(r as Record<string, unknown>)
    ),
  };
}

export async function updateInvestmentTransactionAction(
  txId: string,
  input: Omit<z.infer<typeof TransactionInputSchema>, "new_asset">
): Promise<
  { ok: true; transaction: InvestmentTransaction } | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = TransactionInputSchema.omit({ new_asset: true }).safeParse(
    input
  );
  if (!parsed.success) {
    return { ok: false, error: "Datos de operación inválidos." };
  }

  const v = parsed.data;
  const { data, error } = await auth.supabase
    .from("inv_transactions")
    .update({
      ...(v.asset_id ? { asset_id: v.asset_id } : {}),
      tipo: v.tipo,
      fecha: v.fecha,
      cantidad: v.cantidad,
      precio_unitario: v.precio_unitario,
      moneda: v.moneda,
      comision: v.comision,
      impuestos: v.impuestos,
      fx_rate_snapshot: v.fx_rate_snapshot,
      fx_rate_tipo: v.fx_rate_tipo,
      split_factor: v.split_factor ?? null,
      broker: v.broker ?? null,
      notas: v.notas ?? null,
    })
    .eq("id", txId)
    .eq("user_id", auth.user.id)
    .select("*")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo actualizar la operación.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    transaction: normalizeNumericTx(data as Record<string, unknown>),
  };
}

export async function deleteInvestmentTransactionAction(
  txId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const { error } = await auth.supabase
    .from("inv_transactions")
    .delete()
    .eq("id", txId)
    .eq("user_id", auth.user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateInvestmentsRoutes();
  return { ok: true };
}

const RetirementScenarioSchema = z.object({
  id: z.string().uuid().optional(),
  nombre: z.string().trim().min(1).max(80),
  capital_inicial_usd: z.number().min(0),
  aporte_mensual_usd: z.number().min(0),
  tasa_real_anual_pct: z.number().min(0).max(30),
  anios: z.number().int().min(1).max(60),
  gasto_mensual_objetivo_usd: z.number().min(0),
  swr_pct: z.number().positive().max(15),
  capitalizacion: z.enum(["MENSUAL", "ANUAL"]).default("MENSUAL"),
  usar_datos_finanzas: z.boolean().default(false),
  ventana_finanzas_meses: z.union([z.literal(3), z.literal(6), z.literal(12)]).default(6),
  es_principal: z.boolean().default(false),
  volatilidad_anual_pct: z.number().min(0).max(80).optional(),
  ingreso_pasivo_extra_usd: z.number().min(0).max(1_000_000).optional(),
});

function normalizeScenarioRow(row: Record<string, unknown>): RetirementScenario {
  const rawW = Number(row.ventana_finanzas_meses);
  const ventana: RetirementWindowMonths = rawW === 3 || rawW === 12 ? rawW : 6;
  return {
    id: String(row.id),
    user_id: row.user_id ? String(row.user_id) : undefined,
    nombre: String(row.nombre),
    capital_inicial_usd: Number(row.capital_inicial_usd) || 0,
    aporte_mensual_usd: Number(row.aporte_mensual_usd) || 0,
    tasa_real_anual_pct: Number(row.tasa_real_anual_pct) || 7,
    anios: Math.max(1, Math.round(Number(row.anios) || 20)),
    gasto_mensual_objetivo_usd: Number(row.gasto_mensual_objetivo_usd) || 0,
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

export async function upsertRetirementScenarioAction(
  input: z.infer<typeof RetirementScenarioSchema>
): Promise<
  { ok: true; scenario: RetirementScenario } | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = RetirementScenarioSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos del escenario de retiro inválidos." };
  }

  const v = parsed.data;
  const basePayload = {
    user_id: auth.user.id,
    nombre: v.nombre,
    capital_inicial_usd: v.capital_inicial_usd,
    aporte_mensual_usd: v.aporte_mensual_usd,
    tasa_real_anual_pct: v.tasa_real_anual_pct,
    anios: v.anios,
    gasto_mensual_objetivo_usd: v.gasto_mensual_objetivo_usd,
    swr_pct: v.swr_pct,
    capitalizacion: v.capitalizacion,
    usar_datos_finanzas: v.usar_datos_finanzas,
    ventana_finanzas_meses: v.ventana_finanzas_meses,
    es_principal: v.es_principal,
  };
  const extPayload = {
    ...basePayload,
    volatilidad_anual_pct: v.volatilidad_anual_pct ?? 15,
    ingreso_pasivo_extra_usd: v.ingreso_pasivo_extra_usd ?? 0,
  };

  const runSave = (body: Record<string, unknown>) =>
    (v.id
      ? auth.supabase
          .from("inv_retirement_scenarios")
          .update(body)
          .eq("id", v.id)
          .eq("user_id", auth.user.id)
      : auth.supabase.from("inv_retirement_scenarios").insert(body)
    )
      .select("*")
      .single();

  let { data, error } = await runSave(extPayload);
  if (error && isMissingColumnError(error)) {
    const fallback = await runSave(basePayload);
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo guardar el escenario.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    scenario: normalizeScenarioRow(data as Record<string, unknown>),
  };
}

export async function deleteRetirementScenarioAction(
  scenarioId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const { error } = await auth.supabase
    .from("inv_retirement_scenarios")
    .delete()
    .eq("id", scenarioId)
    .eq("user_id", auth.user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateInvestmentsRoutes();
  return { ok: true };
}

const SavedValuationSchema = z.object({
  ticker: z.string().trim().min(1).max(20),
  ticker_cedear: z.string().trim().max(20).nullable().optional(),
  nombre: z.string().trim().min(1).max(160),
  valuation_profile: z.enum(["OPERATIVA", "BANCO", "ETF"]).default("OPERATIVA"),
  ratio_cedear: z.number().positive().nullable().optional(),
  sector: z.string().trim().max(120).nullable().optional(),
  pais: z.string().trim().max(80).nullable().optional(),
  moneda_analisis: z.string().trim().max(10).default("USD"),
  precio_actual_usd: z.number().min(0),
  fair_value_usd: z.number().min(0),
  fair_value_conservador_usd: z.number().nullable().optional(),
  fair_value_optimista_usd: z.number().nullable().optional(),
  fair_value_referencia_usd: z.number().min(0).nullable().optional(),
  referencia_fuente: z.string().trim().max(60).nullable().optional(),
  estado_tesis: z.enum(["COMPRAR", "RADAR", "DESCARTADA"]).default("RADAR"),
  conviccion: z.enum(["ALTA", "MEDIA", "BAJA"]).nullable().optional(),
  moat_manual: z.enum(["AMPLIO", "ESTRECHO", "NINGUNO"]).nullable().optional(),
  es_favorito: z.boolean().default(false),
  margen_seguridad_pct: z.number(),
  upside_pct: z.number(),
  cagr_proyectado_pct: z.number().nullable().optional(),
  quality_score: z.number().int().min(0).max(100),
  quality_label: z.enum(["ALTA", "ACEPTABLE", "TRAMPA"]),
  inputs_json: z.record(z.unknown()).default({}),
  fundamentals_snapshot_json: z.record(z.unknown()).default({}),
  notas: z.string().trim().max(2000).nullable().optional(),
});

function parseThesisState(v: unknown): ValuationThesisState {
  return v === "COMPRAR" || v === "DESCARTADA" ? v : "RADAR";
}

function parseConviction(v: unknown): ValuationConviction | null {
  return v === "ALTA" || v === "MEDIA" || v === "BAJA" ? v : null;
}

function parseMoatManual(v: unknown): ValuationMoat | null {
  return v === "AMPLIO" || v === "ESTRECHO" || v === "NINGUNO" ? v : null;
}

function normalizeValuationActionRow(
  row: Record<string, unknown>
): SavedValuation {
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
  const rawConviccion = row.conviccion ?? radarMeta.conviccion;
  const rawMoat = row.moat_manual ?? radarMeta.moat_manual;
  const rawFav =
    row.es_favorito !== undefined ? row.es_favorito : radarMeta.es_favorito;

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
    estado_tesis: parseThesisState(rawEstado),
    conviccion: parseConviction(rawConviccion),
    moat_manual: parseMoatManual(rawMoat),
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

export async function upsertValuationAction(
  input: z.input<typeof SavedValuationSchema>
): Promise<
  { ok: true; valuation: SavedValuation } | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const parsed = SavedValuationSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Datos de valuación inválidos." };
  }

  const v = parsed.data;
  const radarMeta = {
    pais: v.pais ?? null,
    fair_value_referencia_usd: v.fair_value_referencia_usd ?? null,
    referencia_fuente: v.referencia_fuente ?? null,
    estado_tesis: v.estado_tesis,
    conviccion: v.conviccion ?? null,
    moat_manual: v.moat_manual ?? null,
    es_favorito: v.es_favorito,
  };

  const mergedSnapshot = {
    ...v.fundamentals_snapshot_json,
    _radar: radarMeta,
  };

  const basePayload = {
    user_id: auth.user.id,
    ticker: v.ticker.toUpperCase(),
    ticker_cedear: v.ticker_cedear ? v.ticker_cedear.toUpperCase() : null,
    nombre: v.nombre,
    valuation_profile: v.valuation_profile,
    ratio_cedear: v.ratio_cedear ?? null,
    sector: v.sector ?? null,
    moneda_analisis: v.moneda_analisis,
    precio_actual_usd: v.precio_actual_usd,
    fair_value_usd: v.fair_value_usd,
    fair_value_conservador_usd: v.fair_value_conservador_usd ?? null,
    fair_value_optimista_usd: v.fair_value_optimista_usd ?? null,
    margen_seguridad_pct: v.margen_seguridad_pct,
    upside_pct: v.upside_pct,
    cagr_proyectado_pct: v.cagr_proyectado_pct ?? null,
    quality_score: v.quality_score,
    quality_label: v.quality_label,
    inputs_json: v.inputs_json,
    fundamentals_snapshot_json: mergedSnapshot,
    notas: v.notas ?? null,
    valuated_at: new Date().toISOString(),
  };

  const extendedPayload = {
    ...basePayload,
    ...radarMeta,
  };

  let { data, error } = await auth.supabase
    .from("inv_valuations")
    .upsert(extendedPayload, { onConflict: "user_id,ticker" })
    .select("*")
    .single();

  // Retrocompatibilidad si todavía no se aplicó la migración 0010 en Supabase
  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      /column|schema cache/i.test(error.message))
  ) {
    const fallback = await auth.supabase
      .from("inv_valuations")
      .upsert(basePayload, { onConflict: "user_id,ticker" })
      .select("*")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo guardar la valuación.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    valuation: normalizeValuationActionRow(data as Record<string, unknown>),
  };
}

export async function toggleValuationFavoriteAction(params: {
  valuationId: string;
  es_favorito: boolean;
}): Promise<
  { ok: true; valuation: SavedValuation } | { ok: false; error: string }
> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const { data: existing, error: fetchErr } = await auth.supabase
    .from("inv_valuations")
    .select("*")
    .eq("id", params.valuationId)
    .eq("user_id", auth.user.id)
    .single();

  if (fetchErr || !existing) {
    return { ok: false, error: "Valuación no encontrada." };
  }

  const prevSnap =
    existing.fundamentals_snapshot_json &&
    typeof existing.fundamentals_snapshot_json === "object"
      ? (existing.fundamentals_snapshot_json as Record<string, unknown>)
      : {};
  const prevRadar =
    prevSnap._radar && typeof prevSnap._radar === "object"
      ? (prevSnap._radar as Record<string, unknown>)
      : {};
  const nextSnap = {
    ...prevSnap,
    _radar: {
      ...prevRadar,
      es_favorito: params.es_favorito,
    },
  };

  let { data, error } = await auth.supabase
    .from("inv_valuations")
    .update({
      es_favorito: params.es_favorito,
      fundamentals_snapshot_json: nextSnap,
    })
    .eq("id", params.valuationId)
    .eq("user_id", auth.user.id)
    .select("*")
    .single();

  if (
    error &&
    (error.code === "42703" ||
      error.code === "PGRST204" ||
      /column|schema cache/i.test(error.message))
  ) {
    const fallback = await auth.supabase
      .from("inv_valuations")
      .update({ fundamentals_snapshot_json: nextSnap })
      .eq("id", params.valuationId)
      .eq("user_id", auth.user.id)
      .select("*")
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "No se pudo actualizar el favorito.",
    };
  }

  revalidateInvestmentsRoutes();
  return {
    ok: true,
    valuation: normalizeValuationActionRow(data as Record<string, unknown>),
  };
}

export async function deleteValuationAction(
  valuationId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const auth = await requireAuthenticatedInvestmentsClient();
  if (!auth.ok) return auth;

  const { error } = await auth.supabase
    .from("inv_valuations")
    .delete()
    .eq("id", valuationId)
    .eq("user_id", auth.user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidateInvestmentsRoutes();
  return { ok: true };
}

export async function reloadInvestmentsDataAction() {
  return await loadInitialInvestmentsData();
}
