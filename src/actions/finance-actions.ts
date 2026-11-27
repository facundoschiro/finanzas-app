"use server";

import { revalidatePath } from "next/cache";
import {
  applyKeywordRules,
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateUnifiedBudget,
} from "@/lib/finance/budget";
import { getLatestExchangeRate } from "@/lib/finance/exchange-rate";
import { generateInstallments, suggestFirstStatementPeriod } from "@/lib/finance/installments";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sendTelegramMessage } from "@/lib/telegram/api";
import { formatMoney, getCurrentPeriod, getTodayIso } from "@/lib/utils";
import type {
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
  estado?: TransactionStatus;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) {
    return { ok: false, mode: "demo" as const };
  }

  const [{ data: ws }, { data: rates }, { data: rules }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", input.workspace_id).single(),
    supabase
      .from("exchange_rates")
      .select("*")
      .order("fecha", { ascending: false })
      .limit(30),
    supabase.from("keyword_rules").select("*").eq("workspace_id", input.workspace_id),
  ]);

  const workspace = ws as Workspace;
  const fxRate =
    typeof input.fx_rate_snapshot === "number" && input.fx_rate_snapshot > 0
      ? input.fx_rate_snapshot
      : getLatestExchangeRate(
          (rates ?? []) as ExchangeRate[],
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
  const [{ data: sharedWs }, { data: rates }, { data: prof }] = await Promise.all([
    supabase.from("workspaces").select("*").eq("id", input.sharedWorkspaceId).single(),
    supabase.from("exchange_rates").select("*").order("fecha", { ascending: false }).limit(20),
    supabase.from("profiles").select("nombre").eq("id", user.id).single(),
  ]);

  const rate = getLatestExchangeRate(
    (rates ?? []) as ExchangeRate[],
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

  const [{ data: txs }, { data: rates }, { data: ws }] = await Promise.all([
    supabase.from("transactions").select("*").eq("workspace_id", input.workspaceId),
    supabase.from("exchange_rates").select("*").order("fecha", { ascending: false }).limit(20),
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
    (rates ?? []) as ExchangeRate[],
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
  es_necesario: boolean;
  category_id: string | null;
  first_period_override?: string;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}) {
  const { supabase, user } = await getAuthenticatedSupabase();
  if (!supabase || !user) return { ok: false, mode: "demo" as const };

  const [{ data: card }, { data: ws }] = await Promise.all([
    supabase.from("credit_cards").select("*").eq("id", input.card_id).single(),
    supabase.from("workspaces").select("tipo").eq("id", input.workspace_id).single(),
  ]);

  const firstPeriod =
    input.first_period_override ||
    suggestFirstStatementPeriod(
      input.fecha_compra,
      (card as CreditCard | null)?.dia_cierre_habitual ?? 20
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

  const generated = generateInstallments(plan as InstallmentPlan, firstPeriod).map(
    (inst) => ({
      plan_id: plan.id,
      numero_cuota: inst.numero_cuota,
      monto_cuota: inst.monto_cuota,
      periodo_resumen: inst.periodo_resumen,
      estado: "PENDIENTE",
      fx_rate_snapshot: null,
    })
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

  const [{ data: plans }, { data: rates }] = await Promise.all([
    supabase
      .from("installment_plans")
      .select("id")
      .eq("workspace_id", input.workspaceId)
      .eq("card_id", input.cardId),
    supabase.from("exchange_rates").select("*").order("fecha", { ascending: false }).limit(20),
  ]);

  const planIds = (plans ?? []).map((p) => p.id);
  if (planIds.length === 0) return { ok: true, count: 0 };

  const today = getTodayIso();
  const sealedRate = getLatestExchangeRate(
    (rates ?? []) as ExchangeRate[],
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

  const { data: ws, error } = await supabase
    .from("workspaces")
    .insert({
      nombre: input.nombre || "Fondo Común / Casa",
      tipo: "SHARED",
      moneda_principal: "ARS",
      tipo_dolar_referencia: "MEP",
      pct_ahorro: 20,
      pct_necesarios: 55,
      pct_evitables: 25,
      porcentaje_aporte_default: 50,
    })
    .select("*")
    .single();

  if (error || !ws) {
    return { ok: false, error: error?.message ?? "No se pudo crear el espacio" };
  }

  await supabase.from("workspace_members").insert({
    workspace_id: ws.id,
    user_id: user.id,
    rol: "OWNER",
    porcentaje_aporte: input.porcentajeAporteUsuario ?? 50,
  });

  revalidatePath("/");
  return { ok: true, workspace: ws as Workspace };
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
