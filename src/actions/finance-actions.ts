"use server";

import { revalidatePath } from "next/cache";
import {
  applyKeywordRules,
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateUnifiedBudget,
  toArs,
} from "@/lib/finance/budget";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestExchangeRate,
} from "@/lib/finance/exchange-rate";
import {
  normalizeCategoryNameKey,
  parseAndValidateLocalBackup,
} from "@/lib/finance/cloud-migration";
import {
  generateInstallments,
  rebuildInstallmentsForPlanEdit,
  suggestFirstStatementPeriod,
} from "@/lib/finance/installments";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadInitialFinanceData } from "@/lib/supabase/data-loader";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram/api";
import {
  addMonthsToPeriod,
  formatMoney,
  getCurrentPeriod,
  getTodayIso,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  CreditCard,
  Currency,
  ExchangeRate,
  ExchangeRateType,
  FundOrigin,
  Installment,
  InstallmentPlan,
  KeywordRule,
  PaymentMethod,
  ReimbursementMode,
  Transaction,
  TransactionStatus,
  TransactionType,
  Workspace,
} from "@/types/finance";

async function getAuthenticatedSupabase() {
  if (!isSupabaseConfigured()) {
    return { supabase: null, user: null };
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return { supabase: null, user: null };
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

type AuthenticatedSupabaseClient = NonNullable<
  Awaited<ReturnType<typeof createServerSupabaseClient>>
>;

async function loadOrFetchExchangeRates(
  supabase: AuthenticatedSupabaseClient,
  limit = 60
): Promise<ExchangeRate[]> {
  const { data } = await supabase
    .from("exchange_rates")
    .select("*")
    .order("fecha", { ascending: false })
    .limit(limit);

  if (data && data.length > 0) {
    return data as ExchangeRate[];
  }

  try {
    const liveRates = await fetchDolarApiRates();
    if (liveRates.length > 0) {
      try {
        await supabase.rpc("upsert_daily_exchange_rates", {
          p_rates: liveRates,
        });
      } catch {
        // Ignorar si falla persistencia RPC
      }
      return liveRates;
    }
  } catch {
    // Si DolarApi falla, devolvemos vacío para que opere el fallback
  }

  return [];
}

export async function createTransactionAction(input: {
  workspace_id: string;
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  fx_rate_snapshot?: number;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  fecha: string;
  periodo_presupuestario?: string | null;
  estado?: TransactionStatus;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) {
    return { ok: false, mode: "demo" as const };
  }

  const [{ data: ws }, rates, { data: rules }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", input.workspace_id).single(),
    loadOrFetchExchangeRates(supabase, 30),
    supabase.from("keyword_rules").select("*").eq("workspace_id", input.workspace_id),
  ]);

  const workspace = ws as Workspace;
  const fxRate =
    typeof input.fx_rate_snapshot === "number" && input.fx_rate_snapshot > 0
      ? input.fx_rate_snapshot
      : getLatestExchangeRate(
          rates,
          workspace?.tipo_dolar_referencia ?? "MEP",
          input.fecha
        );

  let categoryId = input.category_id;
  let esFijo = input.es_fijo;
  let esNecesario = input.es_necesario;

  if (!categoryId) {
    const match = applyKeywordRules(
      input.descripcion,
      (rules ?? []) as KeywordRule[],
      input.workspace_id
    );
    if (match) {
      categoryId = match.category_id;
      esFijo = match.es_fijo;
      esNecesario = match.es_necesario;
    }
  }

  const isShared = workspace?.tipo === "SHARED";
  const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
  const modo = isShared
    ? origen === "BOLSILLO_PERSONAL"
      ? (input.modo_reintegro ?? "DESDE_POZO")
      : "NO_APLICA"
    : "NO_APLICA";
  const estadoReintegro =
    isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
      ? "PENDIENTE"
      : "NO_APLICA";

  const { data: created, error } = await supabase
    .from("transactions")
    .insert({
      workspace_id: input.workspace_id,
      created_by_user_id: user.id,
      paid_by_user_id: user.id,
      tipo: input.tipo,
      descripcion: input.descripcion,
      monto: input.monto,
      moneda: input.moneda,
      fx_rate_snapshot: fxRate,
      es_fijo: esFijo,
      es_necesario: esNecesario,
      category_id: categoryId,
      metodo_pago: input.metodo_pago,
      fecha: input.fecha,
      periodo_presupuestario:
        input.periodo_presupuestario ?? input.fecha.slice(0, 7),
      estado: input.estado ?? "CONFIRMADO",
      origen_fondos: origen,
      modo_reintegro: modo,
      estado_reintegro: estadoReintegro,
    })
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  // Alerta en tiempo real si gastos evitables superan el 80%
  if (input.tipo === "EGRESO" && !esNecesario && workspace) {
    const period = input.fecha.slice(0, 7);
    const [{ data: txs }, { data: plans }, { data: insts }, { data: cards }] =
      await Promise.all([
        supabase.from("transactions").select("*").eq("workspace_id", workspace.id),
        supabase.from("installment_plans").select("*").eq("workspace_id", workspace.id),
        supabase.from("installments").select("*").eq("periodo_resumen", period),
        supabase.from("credit_cards").select("*").eq("workspace_id", workspace.id),
      ]);

    const summary = calculateUnifiedBudget({
      workspace,
      transactions: (txs ?? []) as Transaction[],
      plans: (plans ?? []) as InstallmentPlan[],
      installments: (insts ?? []) as Installment[],
      cards: (cards ?? []) as CreditCard[],
      period,
      displayCurrency: workspace.moneda_principal,
      currentFxRate: fxRate,
    });

    if (summary.alertaEvitables80) {
      let chatId = workspace.telegram_chat_id;
      if (!chatId) {
        const { data: prof } = await supabase
          .from("profiles")
          .select("telegram_chat_id")
          .eq("id", user.id)
          .single();
        chatId = prof?.telegram_chat_id ?? null;
      }
      if (chatId) {
        const pct = Math.round(
          (summary.evitablesGastado / Math.max(1, summary.evitablesTope)) * 100
        );
        await sendTelegramMessage({
          chatId,
          text: `⚠️ *Alerta Presupuesto (${workspace.nombre})*\nLos gastos evitables de *${period}* alcanzaron el *${pct}%* del tope (${formatMoney(summary.evitablesGastado, workspace.moneda_principal)} / ${formatMoney(summary.evitablesTope, workspace.moneda_principal)}).`,
        });
      }
    }
  }

  revalidatePath("/");
  return { ok: true, transaction: created as Transaction };
}

export async function createSharedContributionAction(input: {
  personalWorkspaceId: string;
  sharedWorkspaceId: string;
  monto: number;
  moneda: Currency;
  descripcion?: string;
  fecha?: string;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const fecha = input.fecha ?? getTodayIso();
  const [{ data: sharedWs }, rates, { data: prof }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", input.sharedWorkspaceId).single(),
    loadOrFetchExchangeRates(supabase, 20),
    supabase.from("profiles").select("nombre").eq("id", user.id).single(),
  ]);

  const rate = getLatestExchangeRate(
    rates,
    (sharedWs as Workspace | null)?.tipo_dolar_referencia ?? "MEP",
    fecha
  );

  const { data: personalTx, error: err1 } = await supabase
    .from("transactions")
    .insert({
      workspace_id: input.personalWorkspaceId,
      created_by_user_id: user.id,
      paid_by_user_id: user.id,
      tipo: "EGRESO",
      descripcion: input.descripcion || `Aporte a ${(sharedWs as Workspace)?.nombre ?? "Fondo Casa"}`,
      monto: input.monto,
      moneda: input.moneda,
      fx_rate_snapshot: rate,
      es_fijo: true,
      es_necesario: true,
      metodo_pago: "TRANSFERENCIA",
      fecha,
      periodo_presupuestario: fecha.slice(0, 7),
      estado: "CONFIRMADO",
      origen_fondos: null,
      modo_reintegro: "NO_APLICA",
      estado_reintegro: "NO_APLICA",
    })
    .select("*")
    .single();

  if (err1 || !personalTx) {
    return { ok: false, error: err1?.message ?? "Error creando egreso personal" };
  }

  const { data: sharedTx, error: err2 } = await supabase
    .from("transactions")
    .insert({
      workspace_id: input.sharedWorkspaceId,
      created_by_user_id: user.id,
      paid_by_user_id: user.id,
      tipo: "INGRESO",
      descripcion: `Aporte de ${prof?.nombre ?? "Miembro"}`,
      monto: input.monto,
      moneda: input.moneda,
      fx_rate_snapshot: rate,
      es_fijo: true,
      es_necesario: true,
      metodo_pago: "TRANSFERENCIA",
      fecha,
      periodo_presupuestario: fecha.slice(0, 7),
      estado: "CONFIRMADO",
      origen_fondos: "POZO_COMUN",
      modo_reintegro: "NO_APLICA",
      estado_reintegro: "NO_APLICA",
      linked_transaction_id: personalTx.id,
    })
    .select("*")
    .single();

  if (err2 || !sharedTx) {
    return { ok: false, error: err2?.message ?? "Error creando ingreso compartido" };
  }

  await supabase
    .from("transactions")
    .update({ linked_transaction_id: sharedTx.id })
    .eq("id", personalTx.id);

  revalidatePath("/");
  return { ok: true, personalTx, sharedTx };
}

export async function reconcileCashWalletAction(input: {
  workspaceId: string;
  actualPhysicalArs: number;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const [{ data: txs }, rates, { data: ws }] = await Promise.all([
    supabase.from("transactions").select("*").eq("workspace_id", input.workspaceId),
    loadOrFetchExchangeRates(supabase, 20),
    supabase.from("workspaces").select("*").eq("id", input.workspaceId).single(),
  ]);

  const cashSummary = calculateCashWalletBalance(
    (txs ?? []) as Transaction[],
    input.workspaceId
  );
  const adj = buildCashReconciliationAdjustment({
    theoreticalArs: cashSummary.saldoTeoricoArs,
    actualPhysicalArs: input.actualPhysicalArs,
  });

  if (!adj.needsAdjustment) {
    return { ok: true, adjusted: false };
  }

  const today = getTodayIso();
  const rate = getLatestExchangeRate(
    rates,
    (ws as Workspace)?.tipo_dolar_referencia ?? "MEP",
    today
  );

  const { data: created, error } = await supabase
    .from("transactions")
    .insert({
      workspace_id: input.workspaceId,
      created_by_user_id: user.id,
      paid_by_user_id: user.id,
      tipo: adj.tipo,
      descripcion: adj.descripcion,
      monto: adj.monto,
      moneda: "ARS",
      fx_rate_snapshot: rate,
      es_fijo: false,
      es_necesario: false,
      metodo_pago: "EFECTIVO",
      fecha: today,
      estado: "CONFIRMADO",
      origen_fondos: (ws as Workspace)?.tipo === "SHARED" ? "BOLSILLO_PERSONAL" : null,
      modo_reintegro: "NO_APLICA",
      estado_reintegro: "NO_APLICA",
    })
    .select("*")
    .single();

  if (error) return { ok: false, error: error.message };

  revalidatePath("/");
  return { ok: true, adjusted: true, transaction: created as Transaction };
}

export async function createInstallmentPlanAction(input: {
  workspace_id: string;
  card_id: string;
  descripcion: string;
  monto_total: number;
  moneda: Currency;
  cantidad_cuotas: number;
  fecha_compra: string;
  es_fijo?: boolean;
  es_necesario: boolean;
  category_id: string | null;
  first_period_override?: string;
  markPriorPaidBeforePeriod?: string | null;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const [{ data: card }, { data: ws }, rates] = await Promise.all([
    supabase.from("credit_cards").select("*").eq("id", input.card_id).single(),
    supabase
      .from("workspaces")
      .select("tipo, tipo_dolar_referencia")
      .eq("id", input.workspace_id)
      .single(),
    input.markPriorPaidBeforePeriod
      ? loadOrFetchExchangeRates(supabase, 20)
      : Promise.resolve([] as ExchangeRate[]),
  ]);

  const firstPeriod =
    input.first_period_override ||
    suggestFirstStatementPeriod(
      input.fecha_compra,
      (card as CreditCard | null)?.dia_cierre_habitual ?? 20,
      (card as CreditCard | null)?.dia_vencimiento_habitual ?? 5
    );

  const isShared = ws?.tipo === "SHARED";
  const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
  const modo = isShared
    ? origen === "BOLSILLO_PERSONAL"
      ? (input.modo_reintegro ?? "DESDE_POZO")
      : "NO_APLICA"
    : "NO_APLICA";

  const { data: plan, error: planError } = await supabase
    .from("installment_plans")
    .insert({
      workspace_id: input.workspace_id,
      card_id: input.card_id,
      paid_by_user_id: user.id,
      descripcion: input.descripcion,
      monto_total: input.monto_total,
      moneda: input.moneda,
      cantidad_cuotas: input.cantidad_cuotas,
      fecha_compra: input.fecha_compra,
      es_fijo: Boolean(input.es_fijo),
      es_necesario: input.es_necesario,
      category_id: input.category_id,
      origen_fondos: origen,
      modo_reintegro: modo,
      estado_reintegro:
        isShared && origen === "BOLSILLO_PERSONAL" ? "PENDIENTE" : "NO_APLICA",
    })
    .select("*")
    .single();

  if (planError || !plan) {
    return { ok: false, error: planError?.message ?? "Error creando plan" };
  }

  const sealedRate = input.markPriorPaidBeforePeriod
    ? getLatestExchangeRate(
        rates,
        (ws as { tipo_dolar_referencia?: ExchangeRateType } | null)
          ?.tipo_dolar_referencia ?? "MEP",
        input.fecha_compra
      )
    : null;

  const generated = generateInstallments(plan as InstallmentPlan, firstPeriod).map(
    (inst) => {
      const isPriorPaid =
        Boolean(input.markPriorPaidBeforePeriod) &&
        inst.periodo_resumen < input.markPriorPaidBeforePeriod!;
      return {
        plan_id: plan.id,
        numero_cuota: inst.numero_cuota,
        monto_cuota: inst.monto_cuota,
        periodo_resumen: inst.periodo_resumen,
        estado: isPriorPaid ? "PAGADA" : "PENDIENTE",
        fx_rate_snapshot: isPriorPaid ? sealedRate : null,
        paid_at: isPriorPaid ? `${inst.periodo_resumen}-28T12:00:00Z` : null,
      };
    }
  );

  const { data: insertedInstallments, error: instError } = await supabase
    .from("installments")
    .insert(generated)
    .select("*");

  if (instError) {
    return { ok: false, error: instError.message };
  }

  revalidatePath("/");
  return {
    ok: true,
    plan: plan as InstallmentPlan,
    installments: (insertedInstallments ?? []) as Installment[],
  };
}

export async function markStatementPaidAction(input: {
  workspaceId: string;
  cardId: string;
  period: string;
  dolarTipo: ExchangeRateType;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const [{ data: plans }, rates] = await Promise.all([
    supabase
      .from("installment_plans")
      .select("id")
      .eq("workspace_id", input.workspaceId)
      .eq("card_id", input.cardId),
    loadOrFetchExchangeRates(supabase, 20),
  ]);

  const planIds = (plans ?? []).map((p) => p.id);
  if (planIds.length === 0) return { ok: true, count: 0 };

  const today = getTodayIso();
  const sealedRate = getLatestExchangeRate(
    rates,
    input.dolarTipo,
    today
  );

  const { error } = await supabase
    .from("installments")
    .update({
      estado: "PAGADA",
      fx_rate_snapshot: sealedRate,
      paid_at: new Date().toISOString(),
    })
    .in("plan_id", planIds)
    .eq("periodo_resumen", input.period)
    .eq("estado", "PENDIENTE");

  if (error) return { ok: false, error: error.message };

  revalidatePath("/");
  return { ok: true, sealedRate };
}

export async function settleReimbursementsAction(input: {
  workspaceId: string;
  transactionIds: string[];
  planIds: string[];
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  if (input.transactionIds.length > 0) {
    await supabase
      .from("transactions")
      .update({ estado_reintegro: "REINTEGRADO" })
      .in("id", input.transactionIds)
      .eq("workspace_id", input.workspaceId);
  }

  if (input.planIds.length > 0) {
    await supabase
      .from("installment_plans")
      .update({ estado_reintegro: "REINTEGRADO" })
      .in("id", input.planIds)
      .eq("workspace_id", input.workspaceId);
  }

  revalidatePath("/");
  return { ok: true };
}

export async function confirmPendingTransactionAction(
  transactionId: string,
  newMonto?: number
) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const updatePayload: Partial<Transaction> = { estado: "CONFIRMADO" };
  if (typeof newMonto === "number" && newMonto > 0) {
    updatePayload.monto = newMonto;
  }

  const { error } = await supabase
    .from("transactions")
    .update(updatePayload)
    .eq("id", transactionId);

  if (error) return { ok: false, error: error.message };
  revalidatePath("/");
  return { ok: true };
}

export async function createSharedWorkspaceAction(input: {
  nombre: string;
  porcentajeAporteUsuario?: number;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const { data, error } = await supabase.rpc("create_shared_workspace", {
    p_nombre: input.nombre || "Fondo Común / Casa",
    p_porcentaje_aporte: input.porcentajeAporteUsuario ?? 50,
  });

  if (error || !data) {
    return { ok: false, error: error?.message ?? "No se pudo crear el espacio" };
  }

  revalidatePath("/");
  return { ok: true, workspace: data as Workspace };
}

export async function joinSharedWorkspaceAction(inviteCode: string) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const { data, error } = await supabase.rpc("join_workspace_by_invite_code", {
    code: inviteCode.trim(),
  });

  if (error) return { ok: false, error: error.message };
  revalidatePath("/");
  return { ok: true, workspaceId: data as string };
}

export async function regenerateInviteCodeAction(workspaceId: string) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const { data, error } = await supabase.rpc("regenerate_workspace_invite_code", {
    p_workspace_id: workspaceId,
  });

  if (error || !data) {
    return { ok: false, error: error?.message ?? "No se pudo regenerar el código" };
  }

  revalidatePath("/");
  return { ok: true, code: data as string };
}

export async function leaveSharedWorkspaceAction(workspaceId: string) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const { data: shouldDeleteWorkspace, error: prepErr } = await supabase.rpc(
    "promote_next_owner_before_leave",
    { p_workspace_id: workspaceId }
  );

  if (prepErr) {
    return { ok: false, error: prepErr.message };
  }

  if (shouldDeleteWorkspace) {
    const { error: delWsErr } = await supabase
      .from("workspaces")
      .delete()
      .eq("id", workspaceId);
    if (delWsErr) return { ok: false, error: delWsErr.message };
  } else {
    const { error: delMemErr } = await supabase
      .from("workspace_members")
      .delete()
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id);
    if (delMemErr) return { ok: false, error: delMemErr.message };
  }

  revalidatePath("/");
  return { ok: true };
}

export async function removeWorkspaceMemberAction(
  workspaceId: string,
  memberUserId: string
) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  if (memberUserId === user.id) {
    return { ok: false, error: "Usá la opción Salir del espacio." };
  }

  const { error } = await supabase
    .from("workspace_members")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", memberUserId);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/");
  return { ok: true };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeUuid(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

function sanitizeIsoDate(value: string | null | undefined, fallback: string): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return value.trim();
  }
  return fallback;
}

function chunkArray<T>(items: T[], chunkSize = 500): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export interface ImportStatementLineInput {
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  fecha: string;
  cuotaActual?: number;
  cantidadCuotas?: number;
}

export async function importReconciledStatementAction(input: {
  workspaceId: string;
  cardId?: string | null;
  period: string;
  closingDate?: string | null;
  dueDate?: string | null;
  fallbackFxRate?: number;
  newLines: ImportStatementLineInput[];
  taxLines: ImportStatementLineInput[];
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) {
    return {
      ok: false as const,
      mode: "demo" as const,
      error: "Sesión no autenticada.",
    };
  }

  if (!/^\d{4}-\d{2}$/.test(input.period)) {
    return {
      ok: false as const,
      error: "El período presupuestario destino es inválido.",
    };
  }

  const cardId = sanitizeUuid(input.cardId);
  const newLines = input.newLines ?? [];
  const taxLines = input.taxLines ?? [];
  const closingDate =
    typeof input.closingDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.closingDate)
      ? input.closingDate
      : null;
  const dueDate =
    typeof input.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate)
      ? input.dueDate
      : null;

  if (newLines.length === 0 && taxLines.length === 0 && !closingDate && !dueDate) {
    return {
      ok: true as const,
      transactions: [] as Transaction[],
      plans: [] as InstallmentPlan[],
      installments: [] as Installment[],
      cardStatementOverride: null as CardStatementOverride | null,
      importedCount: 0,
      taxAddedArs: 0,
    };
  }

  const [{ data: wsData, error: wsError }, rates, { data: overrideData }] =
    await Promise.all([
      supabase
        .from("workspaces")
        .select("*")
        .eq("id", input.workspaceId)
        .single(),
      loadOrFetchExchangeRates(supabase, 60),
      cardId
        ? supabase
            .from("card_statement_overrides")
            .select("*")
            .eq("card_id", cardId)
            .eq("periodo", input.period)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  if (wsError || !wsData) {
    return {
      ok: false as const,
      error: wsError?.message ?? "No se encontró el espacio de trabajo.",
    };
  }

  const workspace = wsData as Workspace;
  const refRateType = workspace.tipo_dolar_referencia ?? "MEP";
  const isShared = workspace.tipo === "SHARED";
  const fallbackDate = `${input.period}-10`;
  const resolveRate = (fecha?: string) => {
    if (rates.length > 0) {
      return getLatestExchangeRate(rates, refRateType, fecha);
    }
    if (typeof input.fallbackFxRate === "number" && input.fallbackFxRate > 0) {
      return input.fallbackFxRate;
    }
    return DEFAULT_FALLBACK_RATES[refRateType];
  };
  const latestFx = resolveRate(fallbackDate);

  const planSpecs: Array<{
    line: ImportStatementLineInput;
    firstPeriod: string;
    cantidadCuotas: number;
    fechaCompra: string;
  }> = [];
  const txSpecs: ImportStatementLineInput[] = [];

  for (const line of newLines) {
    if (
      cardId &&
      line.tipo === "EGRESO" &&
      typeof line.cantidadCuotas === "number" &&
      line.cantidadCuotas > 1 &&
      typeof line.cuotaActual === "number" &&
      line.cuotaActual >= 1
    ) {
      const cantidadCuotas = Math.min(60, Math.max(2, Math.round(line.cantidadCuotas)));
      const cuotaActual = Math.min(cantidadCuotas, Math.max(1, Math.round(line.cuotaActual)));
      planSpecs.push({
        line,
        cantidadCuotas,
        firstPeriod: addMonthsToPeriod(input.period, -(cuotaActual - 1)),
        fechaCompra: sanitizeIsoDate(line.fecha, fallbackDate),
      });
    } else {
      txSpecs.push(line);
    }
  }

  if (!cardId && taxLines.length > 0) {
    for (const tax of taxLines) {
      txSpecs.push({
        ...tax,
        es_fijo: true,
        es_necesario: true,
        category_id: null,
      });
    }
  }

  const createdPlans: InstallmentPlan[] = [];
  const createdInstallments: Installment[] = [];
  const createdTransactions: Transaction[] = [];

  // 1. Bulk insert de planes en cuotas y sus cuotas generadas
  if (planSpecs.length > 0 && cardId) {
    const planRows = planSpecs.map(({ line, cantidadCuotas, fechaCompra }) => {
      const montoCuota = Math.max(0.01, Number(line.monto) || 0.01);
      return {
        workspace_id: input.workspaceId,
        card_id: cardId,
        paid_by_user_id: user.id,
        descripcion: String(line.descripcion || "Compra en cuotas").trim(),
        monto_total: Number((montoCuota * cantidadCuotas).toFixed(2)),
        moneda: line.moneda === "USD" ? "USD" : "ARS",
        cantidad_cuotas: cantidadCuotas,
        fecha_compra: fechaCompra,
        es_fijo: Boolean(line.es_fijo),
        es_necesario: Boolean(line.es_necesario),
        category_id: sanitizeUuid(line.category_id),
        origen_fondos: isShared ? "BOLSILLO_PERSONAL" : null,
        modo_reintegro: isShared ? "DESDE_POZO" : "NO_APLICA",
        estado_reintegro: isShared ? "PENDIENTE" : "NO_APLICA",
      };
    });

    const { data: insertedPlansData, error: plansErr } = await supabase
      .from("installment_plans")
      .insert(planRows)
      .select("*");

    if (plansErr || !insertedPlansData) {
      return {
        ok: false as const,
        error: plansErr?.message ?? "Error importando compras en cuotas.",
      };
    }

    const insertedPlans = insertedPlansData as InstallmentPlan[];
    createdPlans.push(...insertedPlans);

    const installmentsToInsert: Array<{
      plan_id: string;
      numero_cuota: number;
      monto_cuota: number;
      periodo_resumen: string;
      estado: "PAGADA" | "PENDIENTE";
      fx_rate_snapshot: number | null;
      paid_at: string | null;
    }> = [];

    insertedPlans.forEach((plan, idx) => {
      const spec = planSpecs[idx];
      if (!spec) return;
      const sealedRate = resolveRate(spec.fechaCompra);
      const generated = generateInstallments(plan, spec.firstPeriod);
      for (const inst of generated) {
        const isPriorPaid = inst.periodo_resumen < input.period;
        installmentsToInsert.push({
          plan_id: plan.id,
          numero_cuota: inst.numero_cuota,
          monto_cuota: inst.monto_cuota,
          periodo_resumen: inst.periodo_resumen,
          estado: isPriorPaid ? "PAGADA" : "PENDIENTE",
          fx_rate_snapshot: isPriorPaid ? sealedRate : null,
          paid_at: isPriorPaid ? `${inst.periodo_resumen}-28T12:00:00Z` : null,
        });
      }
    });

    for (const batch of chunkArray(installmentsToInsert, 500)) {
      const { data: insertedInstsData, error: instErr } = await supabase
        .from("installments")
        .insert(batch)
        .select("*");
      if (instErr) {
        return {
          ok: false as const,
          error: `Error generando cuotas: ${instErr.message}`,
        };
      }
      if (insertedInstsData) {
        createdInstallments.push(...(insertedInstsData as Installment[]));
      }
    }
  }

  // 2. Bulk insert de movimientos comunes (1 pago / cuenta bancaria)
  if (txSpecs.length > 0) {
    const txRows = txSpecs.map((line) => {
      const fecha = sanitizeIsoDate(line.fecha, fallbackDate);
      const fxRate = resolveRate(fecha);
      const tipo = line.tipo === "INGRESO" || line.tipo === "AHORRO" ? line.tipo : "EGRESO";
      const origen = isShared ? "BOLSILLO_PERSONAL" : null;
      const modo = isShared
        ? tipo === "EGRESO"
          ? "DESDE_POZO"
          : "NO_APLICA"
        : "NO_APLICA";
      const estadoReintegro =
        isShared && tipo === "EGRESO" ? "PENDIENTE" : "NO_APLICA";

      return {
        workspace_id: input.workspaceId,
        created_by_user_id: user.id,
        paid_by_user_id: user.id,
        tipo,
        descripcion: String(line.descripcion || "Movimiento importado").trim(),
        monto: Math.max(0.01, Number(line.monto) || 0.01),
        moneda: line.moneda === "USD" ? "USD" : "ARS",
        fx_rate_snapshot: fxRate,
        es_fijo: Boolean(line.es_fijo),
        es_necesario: Boolean(line.es_necesario),
        category_id: sanitizeUuid(line.category_id),
        metodo_pago: line.metodo_pago ?? (cardId ? "CREDITO" : "TRANSFERENCIA"),
        fecha,
        periodo_presupuestario: input.period,
        estado: "CONFIRMADO" as const,
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro: estadoReintegro,
      };
    });

    for (const batch of chunkArray(txRows, 500)) {
      const { data: insertedTxsData, error: txErr } = await supabase
        .from("transactions")
        .insert(batch)
        .select("*");
      if (txErr) {
        return {
          ok: false as const,
          error: `Error importando movimientos: ${txErr.message}`,
        };
      }
      if (insertedTxsData) {
        createdTransactions.push(...(insertedTxsData as Transaction[]));
      }
    }
  }

  // 3. Upsert único de card_statement_overrides (fechas e impuestos netos)
  const existingOverride = (overrideData ?? null) as CardStatementOverride | null;
  const netTaxDeltaArs = cardId
    ? taxLines.reduce(
        (acc, t) =>
          acc +
          (t.tipo === "INGRESO" ? -1 : 1) *
            toArs(Math.max(0, Number(t.monto) || 0), t.moneda === "USD" ? "USD" : "ARS", latestFx),
        0
      )
    : 0;

  let savedOverride: CardStatementOverride | null = existingOverride;
  if (cardId && (taxLines.length > 0 || closingDate || dueDate)) {
    const nextImpuestos = Math.max(
      0,
      Math.round((existingOverride?.impuestos_resumen_ars ?? 0) + netTaxDeltaArs)
    );
    const { data: upsertedOv, error: ovErr } = await supabase
      .from("card_statement_overrides")
      .upsert(
        {
          workspace_id: input.workspaceId,
          card_id: cardId,
          periodo: input.period,
          fecha_cierre_real:
            closingDate ?? existingOverride?.fecha_cierre_real ?? null,
          fecha_vencimiento_real:
            dueDate ?? existingOverride?.fecha_vencimiento_real ?? null,
          impuestos_resumen_ars: nextImpuestos,
        },
        { onConflict: "card_id,periodo" }
      )
      .select("*")
      .single();

    if (ovErr) {
      return {
        ok: false as const,
        error: `Error guardando impuestos del resumen: ${ovErr.message}`,
      };
    }
    savedOverride = (upsertedOv ?? null) as CardStatementOverride | null;
  }

  // 4. Alerta 80% evitables en Telegram: 1 sola evaluación al final si aplica
  const hasEvitableExpense =
    createdTransactions.some((t) => t.tipo === "EGRESO" && !t.es_necesario) ||
    createdPlans.some((p) => !p.es_necesario);

  if (hasEvitableExpense) {
    let chatId = workspace.telegram_chat_id;
    if (!chatId) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("telegram_chat_id")
        .eq("id", user.id)
        .single();
      chatId = prof?.telegram_chat_id ?? null;
    }

    if (chatId) {
      const [{ data: txs }, { data: plans }, { data: insts }, { data: cards }] =
        await Promise.all([
          supabase.from("transactions").select("*").eq("workspace_id", workspace.id),
          supabase.from("installment_plans").select("*").eq("workspace_id", workspace.id),
          supabase.from("installments").select("*").eq("periodo_resumen", input.period),
          supabase.from("credit_cards").select("*").eq("workspace_id", workspace.id),
        ]);

      const summary = calculateUnifiedBudget({
        workspace,
        transactions: (txs ?? []) as Transaction[],
        plans: (plans ?? []) as InstallmentPlan[],
        installments: (insts ?? []) as Installment[],
        cards: (cards ?? []) as CreditCard[],
        period: input.period,
        displayCurrency: workspace.moneda_principal,
        currentFxRate: latestFx,
      });

      if (summary.alertaEvitables80) {
        const pct = Math.round(
          (summary.evitablesGastado / Math.max(1, summary.evitablesTope)) * 100
        );
        await sendTelegramMessage({
          chatId,
          text: `⚠️ *Alerta Presupuesto (${workspace.nombre})*\nLos gastos evitables de *${input.period}* alcanzaron el *${pct}%* del tope (${formatMoney(summary.evitablesGastado, workspace.moneda_principal)} / ${formatMoney(summary.evitablesTope, workspace.moneda_principal)}).`,
        });
      }
    }
  }

  revalidatePath("/");
  return {
    ok: true as const,
    transactions: createdTransactions,
    plans: createdPlans,
    installments: createdInstallments,
    cardStatementOverride: savedOverride,
    importedCount:
      createdPlans.length + createdTransactions.length,
    taxAddedArs: cardId ? Math.round(netTaxDeltaArs) : 0,
  };
}

export async function reloadCloudDataAction() {
  const data = await loadInitialFinanceData();
  if (!data) {
    return { ok: false as const };
  }
  return { ok: true as const, data };
}

export async function importLocalBackupAction(input: {
  snapshot: unknown;
  importShared?: boolean;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) {
    return { ok: false as const, error: "Sesión no autenticada." };
  }

  const validated = parseAndValidateLocalBackup(input.snapshot);
  if (!validated.ok) {
    return { ok: false as const, error: validated.error };
  }

  const snap = validated.snapshot;
  await supabase.rpc("ensure_user_bootstrap");

  const [{ data: cloudWsRaw }, { data: cloudCatsRaw }] = await Promise.all([
    supabase.from("workspaces").select("*").order("created_at", { ascending: true }),
    supabase.from("categories").select("*"),
  ]);

  const cloudWorkspaces = (cloudWsRaw ?? []) as Workspace[];
  const personalCloud = cloudWorkspaces.find((w) => w.tipo === "PERSONAL");
  if (!personalCloud) {
    return {
      ok: false as const,
      error: "No se encontró tu espacio personal en la nube.",
    };
  }

  let sharedCloud = cloudWorkspaces.find((w) => w.tipo === "SHARED") ?? null;
  let createdSharedWorkspace = false;

  const localPersonalWs = snap.workspaces.filter((w) => w.tipo === "PERSONAL");
  const localSharedWs = snap.workspaces.filter((w) => w.tipo === "SHARED");

  const wsMap = new Map<string, string>();
  for (const lw of localPersonalWs) {
    wsMap.set(lw.id, personalCloud.id);
  }

  if (input.importShared && localSharedWs.length > 0 && validated.summary.hasSharedData) {
    if (!sharedCloud) {
      const { data: createdWs } = await supabase.rpc("create_shared_workspace", {
        p_nombre: localSharedWs[0].nombre || "Fondo Común / Casa",
        p_porcentaje_aporte: 50,
      });
      if (createdWs) {
        sharedCloud = createdWs as Workspace;
        createdSharedWorkspace = true;
      }
    }
    if (sharedCloud) {
      for (const lw of localSharedWs) {
        wsMap.set(lw.id, sharedCloud.id);
      }
    }
  }

  // Mapa de categorías: por nombre normalizado (globales + existentes del workspace)
  const existingCats = (cloudCatsRaw ?? []) as Array<{
    id: string;
    workspace_id: string | null;
    nombre: string;
  }>;
  const catMap = new Map<string, string>();
  const categoriesToCreate: Array<{
    oldId: string;
    workspace_id: string;
    nombre: string;
    icono: string;
    color: string;
    es_fijo_default: boolean;
    es_necesario_default: boolean;
  }> = [];

  for (const localCat of snap.categories ?? []) {
    const targetWsId =
      localCat.workspace_id === null
        ? null
        : wsMap.get(localCat.workspace_id) ?? null;

    if (localCat.workspace_id !== null && !targetWsId) {
      continue;
    }

    const norm = normalizeCategoryNameKey(String(localCat.nombre ?? ""));
    const match = existingCats.find(
      (c) =>
        normalizeCategoryNameKey(c.nombre) === norm &&
        (c.workspace_id === null || c.workspace_id === targetWsId)
    );
    if (match) {
      catMap.set(localCat.id, match.id);
    } else if (norm) {
      categoriesToCreate.push({
        oldId: localCat.id,
        workspace_id: targetWsId ?? personalCloud.id,
        nombre: String(localCat.nombre).trim(),
        icono: String(localCat.icono || "tag"),
        color: String(localCat.color || "#6366f1"),
        es_fijo_default: Boolean(localCat.es_fijo_default),
        es_necesario_default: localCat.es_necesario_default ?? true,
      });
    }
  }

  let createdCatsCount = 0;
  if (categoriesToCreate.length > 0) {
    const { data: insertedCats } = await supabase
      .from("categories")
      .insert(
        categoriesToCreate.map(({ oldId: _ignored, ...rest }) => {
          void _ignored;
          return rest;
        })
      )
      .select("id");
    if (insertedCats) {
      insertedCats.forEach((row, idx) => {
        const src = categoriesToCreate[idx];
        if (src) catMap.set(src.oldId, row.id);
      });
      createdCatsCount = insertedCats.length;
    }
  }

  // Tarjetas de crédito
  const cardMap = new Map<string, string>();
  const cardsToInsert = (snap.creditCards ?? [])
    .map((c) => {
      const targetWs = wsMap.get(c.workspace_id);
      if (!targetWs) return null;
      return {
        oldId: c.id,
        workspace_id: targetWs,
        owner_user_id: user.id,
        nombre: String(c.nombre),
        dia_cierre_habitual: Math.min(31, Math.max(1, Number(c.dia_cierre_habitual) || 20)),
        dia_vencimiento_habitual: Math.min(31, Math.max(1, Number(c.dia_vencimiento_habitual) || 5)),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (cardsToInsert.length > 0) {
    const { data: insertedCards, error: cardsErr } = await supabase
      .from("credit_cards")
      .insert(
        cardsToInsert.map(({ oldId: _ignored, ...rest }) => {
          void _ignored;
          return rest;
        })
      )
      .select("id");
    if (cardsErr) {
      return { ok: false as const, error: `Error importando tarjetas: ${cardsErr.message}` };
    }
    (insertedCards ?? []).forEach((row, idx) => {
      const src = cardsToInsert[idx];
      if (src) cardMap.set(src.oldId, row.id);
    });
  }

  // Planes en cuotas
  const planMap = new Map<string, string>();
  const plansToInsert = (snap.installmentPlans ?? [])
    .map((p) => {
      const targetWs = wsMap.get(p.workspace_id);
      const targetCard = cardMap.get(p.card_id);
      if (!targetWs || !targetCard) return null;
      return {
        oldId: p.id,
        workspace_id: targetWs,
        card_id: targetCard,
        paid_by_user_id: user.id,
        descripcion: String(p.descripcion),
        monto_total: Math.max(0.01, Number(p.monto_total) || 0.01),
        moneda: p.moneda === "USD" ? "USD" : "ARS",
        cantidad_cuotas: Math.min(60, Math.max(1, Math.round(Number(p.cantidad_cuotas) || 1))),
        fecha_compra: String(p.fecha_compra || getTodayIso()).slice(0, 10),
        es_fijo: Boolean(p.es_fijo),
        es_necesario: Boolean(p.es_necesario),
        category_id: p.category_id ? (catMap.get(p.category_id) ?? null) : null,
        origen_fondos: p.origen_fondos ?? null,
        modo_reintegro: p.modo_reintegro ?? "NO_APLICA",
        estado_reintegro: p.estado_reintegro ?? "NO_APLICA",
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (plansToInsert.length > 0) {
    const { data: insertedPlans, error: plansErr } = await supabase
      .from("installment_plans")
      .insert(
        plansToInsert.map(({ oldId: _ignored, ...rest }) => {
          void _ignored;
          return rest;
        })
      )
      .select("id");
    if (plansErr) {
      return { ok: false as const, error: `Error importando planes de cuotas: ${plansErr.message}` };
    }
    (insertedPlans ?? []).forEach((row, idx) => {
      const src = plansToInsert[idx];
      if (src) planMap.set(src.oldId, row.id);
    });
  }

  // Cuotas
  const installmentsToInsert = (snap.installments ?? [])
    .map((inst) => {
      const targetPlan = planMap.get(inst.plan_id);
      if (!targetPlan) return null;
      return {
        plan_id: targetPlan,
        numero_cuota: Math.max(1, Math.round(Number(inst.numero_cuota) || 1)),
        monto_cuota: Math.max(0.01, Number(inst.monto_cuota) || 0.01),
        periodo_resumen: String(inst.periodo_resumen),
        estado: inst.estado === "PAGADA" ? "PAGADA" : "PENDIENTE",
        fx_rate_snapshot:
          typeof inst.fx_rate_snapshot === "number" && inst.fx_rate_snapshot > 0
            ? inst.fx_rate_snapshot
            : null,
        paid_at: inst.paid_at ?? null,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (installmentsToInsert.length > 0) {
    const { error: instErr } = await supabase
      .from("installments")
      .insert(installmentsToInsert);
    if (instErr) {
      return { ok: false as const, error: `Error importando cuotas: ${instErr.message}` };
    }
  }

  // Movimientos
  const txMap = new Map<string, string>();
  const txsToInsert = (snap.transactions ?? [])
    .map((tx) => {
      const targetWs = wsMap.get(tx.workspace_id);
      if (!targetWs) return null;
      const fecha = String(tx.fecha || getTodayIso()).slice(0, 10);
      return {
        oldId: tx.id,
        oldLinkedId: tx.linked_transaction_id ?? null,
        workspace_id: targetWs,
        created_by_user_id: user.id,
        paid_by_user_id: user.id,
        tipo: tx.tipo,
        descripcion: String(tx.descripcion),
        monto: Math.max(0.01, Number(tx.monto) || 0.01),
        moneda: tx.moneda === "USD" ? "USD" : "ARS",
        fx_rate_snapshot:
          typeof tx.fx_rate_snapshot === "number" && tx.fx_rate_snapshot > 0
            ? tx.fx_rate_snapshot
            : 1,
        es_fijo: Boolean(tx.es_fijo),
        es_necesario: Boolean(tx.es_necesario),
        category_id: tx.category_id ? (catMap.get(tx.category_id) ?? null) : null,
        metodo_pago: tx.metodo_pago ?? "TRANSFERENCIA",
        fecha,
        periodo_presupuestario: tx.periodo_presupuestario ?? fecha.slice(0, 7),
        estado: tx.estado === "PENDIENTE" ? "PENDIENTE" : "CONFIRMADO",
        origen_fondos: tx.origen_fondos ?? null,
        modo_reintegro: tx.modo_reintegro ?? "NO_APLICA",
        estado_reintegro: tx.estado_reintegro ?? "NO_APLICA",
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (txsToInsert.length > 0) {
    const { data: insertedTxs, error: txErr } = await supabase
      .from("transactions")
      .insert(
        txsToInsert.map(({ oldId: _a, oldLinkedId: _b, ...rest }) => {
          void _a;
          void _b;
          return rest;
        })
      )
      .select("id");
    if (txErr) {
      return { ok: false as const, error: `Error importando movimientos: ${txErr.message}` };
    }
    (insertedTxs ?? []).forEach((row, idx) => {
      const src = txsToInsert[idx];
      if (src) txMap.set(src.oldId, row.id);
    });

    const linkUpdates = txsToInsert
      .filter((src) => src.oldLinkedId && txMap.has(src.oldId) && txMap.has(src.oldLinkedId))
      .map((src) =>
        supabase
          .from("transactions")
          .update({ linked_transaction_id: txMap.get(src.oldLinkedId!)! })
          .eq("id", txMap.get(src.oldId)!)
      );
    if (linkUpdates.length > 0) {
      await Promise.all(linkUpdates);
    }
  }

  // Metas de ahorro
  const goalsToInsert = (snap.savingsGoals ?? [])
    .map((g) => {
      const targetWs = wsMap.get(g.workspace_id);
      if (!targetWs) return null;
      return {
        workspace_id: targetWs,
        nombre: String(g.nombre),
        tipo_meta: g.tipo_meta === "LARGO_PLAZO" ? "LARGO_PLAZO" : "OBJETIVO_FIJO",
        monto_objetivo:
          g.monto_objetivo !== null && Number(g.monto_objetivo) > 0
            ? Number(g.monto_objetivo)
            : null,
        monto_asignado: Math.max(0, Number(g.monto_asignado) || 0),
        monto_usado: Math.max(0, Number(g.monto_usado) || 0),
        moneda: g.moneda === "USD" ? "USD" : "ARS",
        porcentaje_asignacion: Math.min(
          100,
          Math.max(0, Number(g.porcentaje_asignacion) || 0)
        ),
        icono: String(g.icono || "piggy-bank"),
        color: String(g.color || "#10b981"),
        completada: Boolean(g.completada),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (goalsToInsert.length > 0) {
    const { error: goalsErr } = await supabase
      .from("savings_goals")
      .insert(goalsToInsert);
    if (goalsErr) {
      return { ok: false as const, error: `Error importando ahorros: ${goalsErr.message}` };
    }
  }

  // Plantillas recurrentes
  const templatesToInsert = (snap.recurringTemplates ?? [])
    .map((tpl) => {
      const targetWs = wsMap.get(tpl.workspace_id);
      if (!targetWs) return null;
      return {
        workspace_id: targetWs,
        tipo: tpl.tipo,
        descripcion: String(tpl.descripcion),
        monto: Math.max(0.01, Number(tpl.monto) || 0.01),
        moneda: tpl.moneda === "USD" ? "USD" : "ARS",
        category_id: tpl.category_id ? (catMap.get(tpl.category_id) ?? null) : null,
        metodo_pago: tpl.metodo_pago ?? "TRANSFERENCIA",
        es_necesario: Boolean(tpl.es_necesario),
        dia_habitual: Math.min(31, Math.max(1, Math.round(Number(tpl.dia_habitual) || 1))),
        activo: tpl.activo ?? true,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (templatesToInsert.length > 0) {
    await supabase.from("recurring_templates").insert(templatesToInsert);
  }

  // Reglas de autocompletado (requieren category_id válido)
  const rulesToInsert = (snap.keywordRules ?? [])
    .map((r) => {
      const targetWs = wsMap.get(r.workspace_id);
      const targetCat = r.category_id ? catMap.get(r.category_id) : null;
      if (!targetWs || !targetCat) return null;
      return {
        workspace_id: targetWs,
        palabra_clave: String(r.palabra_clave).toLowerCase(),
        category_id: targetCat,
        es_fijo: Boolean(r.es_fijo),
        es_necesario: Boolean(r.es_necesario),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (rulesToInsert.length > 0) {
    await supabase.from("keyword_rules").insert(rulesToInsert);
  }

  // Ajustes reales de resumen
  const overridesToUpsert = (snap.cardStatementOverrides ?? [])
    .map((ov) => {
      const targetWs = wsMap.get(ov.workspace_id);
      const targetCard = cardMap.get(ov.card_id);
      if (!targetWs || !targetCard) return null;
      return {
        workspace_id: targetWs,
        card_id: targetCard,
        periodo: String(ov.periodo),
        fecha_cierre_real: ov.fecha_cierre_real ?? null,
        fecha_vencimiento_real: ov.fecha_vencimiento_real ?? null,
        impuestos_resumen_ars: Math.max(0, Number(ov.impuestos_resumen_ars) || 0),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  if (overridesToUpsert.length > 0) {
    await supabase
      .from("card_statement_overrides")
      .upsert(overridesToUpsert, { onConflict: "card_id,periodo" });
  }

  // Índices de inflación locales si hubiera
  const inflationToUpsert = (snap.inflationRates ?? []).filter(
    (inf) =>
      typeof inf.periodo === "string" &&
      /^\d{4}-\d{2}$/.test(inf.periodo) &&
      typeof inf.ipc_mensual_pct === "number"
  );
  if (inflationToUpsert.length > 0) {
    await supabase
      .from("inflation_rates")
      .upsert(inflationToUpsert, { onConflict: "periodo" });
  }

  revalidatePath("/");
  return {
    ok: true as const,
    createdSharedWorkspace,
    counts: {
      transactions: txsToInsert.length,
      creditCards: cardsToInsert.length,
      installmentPlans: plansToInsert.length,
      installments: installmentsToInsert.length,
      savingsGoals: goalsToInsert.length,
      recurringTemplates: templatesToInsert.length,
      categories: createdCatsCount,
      keywordRules: rulesToInsert.length,
    },
  };
}

const EDIT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function updateTransactionAction(input: {
  id: string;
  workspace_id: string;
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  fx_rate_snapshot?: number;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  fecha: string;
  periodo_presupuestario?: string | null;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) {
    return { ok: false as const, mode: "demo" as const };
  }

  const cleanDesc = input.descripcion.trim();
  const numericMonto = Number(input.monto);
  if (!cleanDesc || !Number.isFinite(numericMonto) || numericMonto <= 0) {
    return { ok: false as const, error: "Datos inválidos para actualizar el movimiento." };
  }

  const [{ data: ws }, { data: currentTx }, rates] = await Promise.all([
    supabase
      .from("workspaces")
      .select("tipo, tipo_dolar_referencia")
      .eq("id", input.workspace_id)
      .single(),
    supabase
      .from("transactions")
      .select("id, estado_reintegro")
      .eq("id", input.id)
      .single(),
    loadOrFetchExchangeRates(supabase, 30),
  ]);

  const workspace = ws as Pick<Workspace, "tipo" | "tipo_dolar_referencia"> | null;
  const fxRate =
    typeof input.fx_rate_snapshot === "number" &&
    Number.isFinite(input.fx_rate_snapshot) &&
    input.fx_rate_snapshot > 0
      ? input.fx_rate_snapshot
      : getLatestExchangeRate(
          rates,
          workspace?.tipo_dolar_referencia ?? "MEP",
          input.fecha
        );

  const sanitizedCategoryId =
    input.category_id && EDIT_UUID_REGEX.test(input.category_id)
      ? input.category_id
      : null;

  const isShared = workspace?.tipo === "SHARED";
  const origen =
    isShared && input.tipo === "EGRESO"
      ? (input.origen_fondos ?? "BOLSILLO_PERSONAL")
      : isShared
        ? (input.origen_fondos ?? "POZO_COMUN")
        : null;
  const modo =
    isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
      ? (input.modo_reintegro ?? "DESDE_POZO")
      : "NO_APLICA";
  const prevEstadoReintegro = (currentTx as { estado_reintegro?: string } | null)
    ?.estado_reintegro;
  const estadoReintegro =
    isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
      ? prevEstadoReintegro === "REINTEGRADO"
        ? "REINTEGRADO"
        : "PENDIENTE"
      : "NO_APLICA";

  const { data: updated, error } = await supabase
    .from("transactions")
    .update({
      tipo: input.tipo,
      descripcion: cleanDesc,
      monto: numericMonto,
      moneda: input.moneda,
      fx_rate_snapshot: fxRate,
      es_fijo: input.tipo === "EGRESO" ? Boolean(input.es_fijo) : true,
      es_necesario: input.tipo === "EGRESO" ? Boolean(input.es_necesario) : true,
      category_id: sanitizedCategoryId,
      metodo_pago: input.metodo_pago,
      fecha: input.fecha,
      periodo_presupuestario:
        input.periodo_presupuestario || input.fecha.slice(0, 7),
      origen_fondos: origen,
      modo_reintegro: modo,
      estado_reintegro: estadoReintegro,
    })
    .eq("id", input.id)
    .select("*")
    .single();

  if (error || !updated) {
    return {
      ok: false as const,
      error: error?.message ?? "No se pudo actualizar el movimiento.",
    };
  }

  revalidatePath("/");
  return { ok: true as const, transaction: updated as Transaction };
}

export async function updateInstallmentPlanAction(input: {
  id: string;
  workspace_id: string;
  card_id: string;
  descripcion: string;
  monto_total: number;
  moneda: Currency;
  cantidad_cuotas: number;
  fecha_compra: string;
  first_period: string;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) {
    return { ok: false as const, mode: "demo" as const };
  }

  const cleanDesc = input.descripcion.trim();
  const numericTotal = Number(input.monto_total);
  const cuotas = Math.max(1, Math.min(36, Math.floor(Number(input.cantidad_cuotas) || 1)));
  if (
    !cleanDesc ||
    !Number.isFinite(numericTotal) ||
    numericTotal <= 0 ||
    !/^\d{4}-\d{2}$/.test(input.first_period)
  ) {
    return { ok: false as const, error: "Datos inválidos para actualizar la compra." };
  }

  const [{ data: ws }, { data: prevPlan }, { data: existingInsts }] =
    await Promise.all([
      supabase
        .from("workspaces")
        .select("tipo")
        .eq("id", input.workspace_id)
        .single(),
      supabase
        .from("installment_plans")
        .select("*")
        .eq("id", input.id)
        .single(),
      supabase
        .from("installments")
        .select("*")
        .eq("plan_id", input.id)
        .order("numero_cuota", { ascending: true }),
    ]);

  if (!prevPlan) {
    return { ok: false as const, error: "No se encontró el plan de cuotas." };
  }

  const prevInstallments = (existingInsts ?? []) as Installment[];
  const prevFirstPeriod = prevInstallments[0]?.periodo_resumen ?? input.first_period;

  const isShared = (ws as { tipo?: string } | null)?.tipo === "SHARED";
  const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
  const modo =
    isShared && origen === "BOLSILLO_PERSONAL"
      ? (input.modo_reintegro ?? "DESDE_POZO")
      : "NO_APLICA";
  const prevEstadoReintegro = (prevPlan as InstallmentPlan).estado_reintegro;
  const estadoReintegro =
    isShared && origen === "BOLSILLO_PERSONAL"
      ? prevEstadoReintegro === "REINTEGRADO"
        ? "REINTEGRADO"
        : "PENDIENTE"
      : "NO_APLICA";

  const sanitizedCategoryId =
    input.category_id && EDIT_UUID_REGEX.test(input.category_id)
      ? input.category_id
      : null;

  const { data: updatedPlan, error: planError } = await supabase
    .from("installment_plans")
    .update({
      card_id: input.card_id,
      descripcion: cleanDesc,
      monto_total: numericTotal,
      moneda: input.moneda,
      cantidad_cuotas: cuotas,
      fecha_compra: input.fecha_compra,
      es_fijo: Boolean(input.es_fijo),
      es_necesario: Boolean(input.es_necesario),
      category_id: sanitizedCategoryId,
      origen_fondos: origen,
      modo_reintegro: modo,
      estado_reintegro: estadoReintegro,
    })
    .eq("id", input.id)
    .select("*")
    .single();

  if (planError || !updatedPlan) {
    return {
      ok: false as const,
      error: planError?.message ?? "No se pudo actualizar la compra.",
    };
  }

  const needsRebuild =
    Math.abs(Number((prevPlan as InstallmentPlan).monto_total) - numericTotal) > 0.009 ||
    Number((prevPlan as InstallmentPlan).cantidad_cuotas) !== cuotas ||
    prevFirstPeriod !== input.first_period ||
    prevInstallments.length !== cuotas;

  let finalInstallments = prevInstallments;

  if (needsRebuild) {
    const rebuilt = rebuildInstallmentsForPlanEdit(
      {
        id: input.id,
        monto_total: numericTotal,
        cantidad_cuotas: cuotas,
        fecha_compra: input.fecha_compra,
      },
      input.first_period,
      prevInstallments
    );

    const { error: delError } = await supabase
      .from("installments")
      .delete()
      .eq("plan_id", input.id);

    if (delError) {
      return { ok: false as const, error: delError.message };
    }

    const { data: inserted, error: insError } = await supabase
      .from("installments")
      .insert(
        rebuilt.map((inst) => ({
          plan_id: input.id,
          numero_cuota: inst.numero_cuota,
          monto_cuota: inst.monto_cuota,
          periodo_resumen: inst.periodo_resumen,
          estado: inst.estado,
          fx_rate_snapshot: inst.fx_rate_snapshot,
          paid_at: inst.paid_at,
        }))
      )
      .select("*");

    if (insError) {
      return { ok: false as const, error: insError.message };
    }

    finalInstallments = (inserted ?? []) as Installment[];
  }

  revalidatePath("/");
  return {
    ok: true as const,
    plan: updatedPlan as InstallmentPlan,
    installments: finalInstallments,
  };
}
