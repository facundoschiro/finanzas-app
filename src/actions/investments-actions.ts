"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadInitialInvestmentsData } from "@/lib/supabase/investments-loader";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  InvestmentAsset,
  InvestmentSettings,
  InvestmentTransaction,
  RetirementScenario,
  RetirementWindowMonths,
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

const SettingsSchema = z.object({
  dolar_referencia: z.enum(["CCL", "MEP"]),
  moneda_display: z.enum(["ARS", "USD"]),
  comision_broker_pct: z.number().min(0).max(20),
  derechos_mercado_pct: z.number().min(0).max(10),
  iva_comisiones_pct: z.number().min(0).max(50),
  swr_default_pct: z.number().positive().max(20),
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
  revalidatePath("/inversiones/arbitraje");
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

  const { data, error } = await auth.supabase
    .from("inv_user_settings")
    .upsert(
      {
        user_id: auth.user.id,
        ...parsed.data,
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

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
      created_at: data.created_at,
      updated_at: data.updated_at,
    },
  };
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
  const payload = {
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

  const query = v.id
    ? auth.supabase
        .from("inv_assets")
        .update(payload)
        .eq("id", v.id)
        .eq("user_id", auth.user.id)
    : auth.supabase
        .from("inv_assets")
        .upsert(payload, { onConflict: "user_id,ticker" });

  const { data, error } = await query.select("*").single();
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
  const payload = {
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

  const query = v.id
    ? auth.supabase
        .from("inv_retirement_scenarios")
        .update(payload)
        .eq("id", v.id)
        .eq("user_id", auth.user.id)
    : auth.supabase.from("inv_retirement_scenarios").insert(payload);

  const { data, error } = await query.select("*").single();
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

export async function reloadInvestmentsDataAction() {
  return await loadInitialInvestmentsData();
}
