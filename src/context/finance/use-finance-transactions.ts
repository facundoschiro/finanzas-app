"use client";

import { useCallback } from "react";
import {
  confirmPendingTransactionAction,
  createSharedContributionAction,
  createTransactionAction,
  reconcileCashWalletAction,
  updateTransactionAction,
} from "@/actions/finance-actions";
import type { FinanceStateSnapshot } from "@/lib/demo-data";
import {
  applyKeywordRules,
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateUnifiedBudget,
} from "@/lib/finance/budget";
import { getLatestExchangeRate } from "@/lib/finance/exchange-rate";
import {
  calculateProportionalDistribution,
  convertGoalCurrency,
} from "@/lib/finance/savings";
import { createClient } from "@/lib/supabase/client";
import { getTodayIso } from "@/lib/utils";
import type {
  Currency,
  PaymentMethod,
  RecurringTemplate,
  Transaction,
  TransactionType,
  Workspace,
} from "@/types/finance";
import type { AddTransactionInput, UpdateTransactionInput } from "./types";
import type { GoalBalanceUpdate } from "./use-finance-savings";

export function useFinanceTransactions(params: {
  state: FinanceStateSnapshot;
  setState: React.Dispatch<React.SetStateAction<FinanceStateSnapshot>>;
  activeWorkspace: Workspace;
  displayCurrency: Currency;
  cashWalletSaldoTeoricoArs: number;
  setLastAlertMessage: (msg: string | null) => void;
  applyGoalBalanceUpdates: (updates: GoalBalanceUpdate[]) => Promise<void>;
}) {
  const {
    state,
    setState,
    activeWorkspace,
    displayCurrency,
    cashWalletSaldoTeoricoArs,
    setLastAlertMessage,
    applyGoalBalanceUpdates,
  } = params;

  const addRecurringTemplate = useCallback(
    async (input: {
      tipo: TransactionType;
      descripcion: string;
      monto: number;
      moneda: Currency;
      category_id: string | null;
      metodo_pago: PaymentMethod;
      es_necesario: boolean;
      dia_habitual: number;
      workspaceId?: string;
    }) => {
      const targetWsId = input.workspaceId ?? activeWorkspace.id;

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("recurring_templates")
          .insert({
            workspace_id: targetWsId,
            tipo: input.tipo,
            descripcion: input.descripcion,
            monto: input.monto,
            moneda: input.moneda,
            category_id: input.category_id,
            metodo_pago: input.metodo_pago,
            es_necesario: input.es_necesario,
            dia_habitual: input.dia_habitual,
            activo: true,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            recurringTemplates: [
              ...prev.recurringTemplates,
              data as RecurringTemplate,
            ],
          }));
        }
        return;
      }

      const tpl: RecurringTemplate = {
        id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: targetWsId,
        tipo: input.tipo,
        descripcion: input.descripcion,
        monto: input.monto,
        moneda: input.moneda,
        category_id: input.category_id,
        metodo_pago: input.metodo_pago,
        es_necesario: input.es_necesario,
        dia_habitual: Math.min(31, Math.max(1, Math.round(input.dia_habitual))),
        activo: true,
      };
      setState((prev) => ({
        ...prev,
        recurringTemplates: [...prev.recurringTemplates, tpl],
      }));
    },
    [state.mode, activeWorkspace.id, setState]
  );

  const updateRecurringTemplate = useCallback(
    async (templateId: string, patch: Partial<RecurringTemplate>) => {
      setState((prev) => ({
        ...prev,
        recurringTemplates: prev.recurringTemplates.map((t) =>
          t.id === templateId ? { ...t, ...patch } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("recurring_templates")
          .update(patch)
          .eq("id", templateId);
      }
    },
    [state.mode, setState]
  );

  const deleteRecurringTemplate = useCallback(
    async (templateId: string) => {
      setState((prev) => ({
        ...prev,
        recurringTemplates: prev.recurringTemplates.filter(
          (t) => t.id !== templateId
        ),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("recurring_templates").delete().eq("id", templateId);
      }
    },
    [state.mode, setState]
  );

  const allocateSavingsForTransaction = useCallback(
    async (p: {
      workspaceId: string;
      amount: number;
      currency: Currency;
      fxRate: number;
      allocation?: AddTransactionInput["savingsAllocation"];
    }) => {
      const { workspaceId, amount, currency, fxRate, allocation } = p;
      if (!allocation || allocation.mode === "UNASSIGNED") return;
      const wsGoals = state.savingsGoals.filter(
        (g) => g.workspace_id === workspaceId
      );
      if (wsGoals.length === 0) return;

      const buildUpdatedEntry = (
        goal: (typeof wsGoals)[number],
        delta: number
      ) => {
        const roundVal = (v: number) =>
          goal.moneda === "USD" ? Number(v.toFixed(2)) : Math.round(v);
        const nextAsignado = Math.max(
          0,
          roundVal(goal.monto_asignado + delta)
        );
        const completada =
          goal.monto_objetivo !== null && goal.monto_objetivo > 0
            ? nextAsignado >= goal.monto_objetivo
            : goal.completada;
        return {
          goalId: goal.id,
          nextAsignado,
          completada,
        };
      };

      if (allocation.mode === "AUTO_PCT") {
        const slices = calculateProportionalDistribution({
          amount,
          currency,
          goals: wsGoals,
          fxRate,
        });
        const updates = slices
          .map((slice) => {
            const goal = wsGoals.find((g) => g.id === slice.goalId);
            return goal
              ? buildUpdatedEntry(goal, slice.deltaInGoalCurrency)
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        await applyGoalBalanceUpdates(updates);
      } else if (allocation.mode === "SINGLE_GOAL" && allocation.goalId) {
        const goal = wsGoals.find((g) => g.id === allocation.goalId);
        if (!goal) return;
        const delta = convertGoalCurrency(amount, currency, goal.moneda, fxRate);
        if (delta > 0) {
          await applyGoalBalanceUpdates([buildUpdatedEntry(goal, delta)]);
        }
      }
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const insertTransactionCore = useCallback(
    async (input: AddTransactionInput): Promise<Transaction | null> => {
      const targetWs =
        (input.workspaceId
          ? state.workspaces.find((w) => w.id === input.workspaceId)
          : undefined) ?? activeWorkspace;

      const ruleMatch = !input.category_id
        ? applyKeywordRules(
            input.descripcion,
            state.keywordRules,
            targetWs.id
          )
        : null;

      const finalCategoryId = input.category_id ?? ruleMatch?.category_id ?? null;
      const finalFijo = ruleMatch ? ruleMatch.es_fijo : input.es_fijo;
      const finalNecesario = ruleMatch ? ruleMatch.es_necesario : input.es_necesario;

      if (input.saveAsRecurring) {
        const dayNum = Number(input.fecha.split("-")[2]) || 1;
        await addRecurringTemplate({
          workspaceId: targetWs.id,
          tipo: input.tipo,
          descripcion: input.descripcion,
          monto: input.monto,
          moneda: input.moneda,
          category_id: finalCategoryId,
          metodo_pago: input.metodo_pago,
          es_necesario: finalNecesario,
          dia_habitual: dayNum,
        });
      }

      if (state.mode === "supabase") {
        const {
          savingsAllocation,
          autoSaveFromIncome: _ignoredAutoSave,
          ...txFields
        } = input;
        void _ignoredAutoSave;
        const res = await createTransactionAction({
          workspace_id: targetWs.id,
          ...txFields,
          category_id: finalCategoryId,
          es_fijo: finalFijo,
          es_necesario: finalNecesario,
        });
        if (res.ok && "transaction" in res && res.transaction) {
          setState((prev) => ({
            ...prev,
            transactions: [res.transaction!, ...prev.transactions],
          }));
          if (res.transaction.tipo === "AHORRO" && savingsAllocation) {
            await allocateSavingsForTransaction({
              workspaceId: targetWs.id,
              amount: res.transaction.monto,
              currency: res.transaction.moneda,
              fxRate: res.transaction.fx_rate_snapshot,
              allocation: savingsAllocation,
            });
          }
          return res.transaction;
        }
        return null;
      }

      const isShared = targetWs.tipo === "SHARED";
      const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
      const modo = isShared
        ? origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA"
        : "NO_APLICA";

      const fx =
        typeof input.fx_rate_snapshot === "number" && input.fx_rate_snapshot > 0
          ? Number(input.fx_rate_snapshot.toFixed(2))
          : getLatestExchangeRate(
              state.exchangeRates,
              targetWs.tipo_dolar_referencia,
              input.fecha
            );

      const created: Transaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: targetWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: input.tipo,
        descripcion: input.descripcion,
        monto: input.monto,
        moneda: input.moneda,
        fx_rate_snapshot: fx,
        es_fijo: finalFijo,
        es_necesario: finalNecesario,
        category_id: finalCategoryId,
        metodo_pago: input.metodo_pago,
        fecha: input.fecha,
        periodo_presupuestario:
          input.periodo_presupuestario ?? input.fecha.slice(0, 7),
        estado: input.estado ?? "CONFIRMADO",
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro:
          isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
            ? "PENDIENTE"
            : "NO_APLICA",
        linked_transaction_id: null,
      };

      setState((prev) => {
        const nextTxs = [created, ...prev.transactions];
        if (created.tipo === "EGRESO" && !created.es_necesario) {
          const effPeriod =
            created.periodo_presupuestario ?? created.fecha.slice(0, 7);
          const nextBudget = calculateUnifiedBudget({
            workspace: targetWs,
            transactions: nextTxs,
            plans: prev.installmentPlans,
            installments: prev.installments,
            cards: prev.creditCards,
            period: effPeriod,
            displayCurrency,
            currentFxRate: fx,
            statementOverrides: prev.cardStatementOverrides,
          });
          if (nextBudget.alertaEvitables80) {
            const pct = Math.round(
              (nextBudget.evitablesGastado /
                Math.max(1, nextBudget.evitablesTope)) *
                100
            );
            setLastAlertMessage(
              `Alerta: Tus gastos evitables en ${targetWs.nombre} llegaron al ${pct}% del presupuesto del mes.`
            );
          }
        }
        return { ...prev, transactions: nextTxs };
      });

      if (created.tipo === "AHORRO" && input.savingsAllocation) {
        await allocateSavingsForTransaction({
          workspaceId: targetWs.id,
          amount: created.monto,
          currency: created.moneda,
          fxRate: fx,
          allocation: input.savingsAllocation,
        });
      }

      return created;
    },
    [
      state,
      setState,
      activeWorkspace,
      displayCurrency,
      addRecurringTemplate,
      allocateSavingsForTransaction,
      setLastAlertMessage,
    ]
  );

  const addTransaction = useCallback(
    async (input: AddTransactionInput): Promise<Transaction | null> => {
      const created = await insertTransactionCore(input);
      if (
        created &&
        created.tipo === "INGRESO" &&
        input.autoSaveFromIncome?.enabled &&
        input.autoSaveFromIncome.pct > 0
      ) {
        const pct = input.autoSaveFromIncome.pct;
        const saveAmount =
          created.moneda === "USD"
            ? Number(((created.monto * pct) / 100).toFixed(2))
            : Math.round((created.monto * pct) / 100);
        if (saveAmount > 0) {
          const savingsCatId =
            state.categories.find((c) => /ahorro/i.test(c.nombre))?.id ?? null;
          await insertTransactionCore({
            workspaceId: created.workspace_id,
            tipo: "AHORRO",
            descripcion: `Ahorro automático (${pct}% de ${created.descripcion})`,
            monto: saveAmount,
            moneda: created.moneda,
            fx_rate_snapshot: created.fx_rate_snapshot,
            es_fijo: true,
            es_necesario: true,
            category_id: savingsCatId,
            metodo_pago: created.metodo_pago,
            fecha: created.fecha,
            periodo_presupuestario:
              created.periodo_presupuestario ?? created.fecha.slice(0, 7),
            saveAsRecurring: false,
            estado: "CONFIRMADO",
            savingsAllocation: {
              mode: input.autoSaveFromIncome.allocationMode ?? "UNASSIGNED",
              goalId: input.autoSaveFromIncome.goalId,
            },
          });
        }
      }
      return created;
    },
    [insertTransactionCore, state.categories]
  );

  const confirmRecurringTemplateForPeriod = useCallback(
    async (p: {
      templateId: string;
      period: string;
      customMonto?: number;
      updateBaseAmount?: boolean;
      autoSavePct?: number;
      autoSaveAllocMode?: "AUTO_PCT" | "UNASSIGNED";
    }) => {
      const tpl = state.recurringTemplates.find((t) => t.id === p.templateId);
      if (!tpl) return;

      const finalMonto =
        p.customMonto && p.customMonto > 0 ? p.customMonto : tpl.monto;

      if (p.updateBaseAmount && finalMonto !== tpl.monto) {
        await updateRecurringTemplate(tpl.id, { monto: finalMonto });
      }

      const day = String(Math.min(28, Math.max(1, tpl.dia_habitual))).padStart(
        2,
        "0"
      );
      await addTransaction({
        workspaceId: tpl.workspace_id,
        tipo: tpl.tipo,
        descripcion: tpl.descripcion,
        monto: finalMonto,
        moneda: tpl.moneda,
        es_fijo: true,
        es_necesario: tpl.es_necesario,
        category_id: tpl.category_id,
        metodo_pago: tpl.metodo_pago,
        fecha: `${p.period}-${day}`,
        periodo_presupuestario: p.period,
        estado: "CONFIRMADO",
        autoSaveFromIncome:
          tpl.tipo === "INGRESO" && p.autoSavePct && p.autoSavePct > 0
            ? {
                enabled: true,
                pct: p.autoSavePct,
                allocationMode: p.autoSaveAllocMode ?? "UNASSIGNED",
              }
            : undefined,
      });
    },
    [state.recurringTemplates, updateRecurringTemplate, addTransaction]
  );

  const toggleTransactionFijo = useCallback(
    async (txId: string) => {
      const target = state.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextVal = !target.es_fijo;

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, es_fijo: nextVal } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ es_fijo: nextVal })
          .eq("id", txId);
      }
    },
    [state.transactions, state.mode, setState]
  );

  const toggleTransactionNecesario = useCallback(
    async (txId: string) => {
      const target = state.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextVal = !target.es_necesario;

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, es_necesario: nextVal } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ es_necesario: nextVal })
          .eq("id", txId);
      }
    },
    [state.transactions, state.mode, setState]
  );

  const updateTransactionCategory = useCallback(
    async (txId: string, categoryId: string | null) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, category_id: categoryId } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ category_id: categoryId })
          .eq("id", txId);
      }
    },
    [state.mode, setState]
  );

  const updateTransaction = useCallback(
    async (
      txId: string,
      input: UpdateTransactionInput
    ): Promise<{ ok: boolean; error?: string }> => {
      const existing = state.transactions.find((t) => t.id === txId);
      if (!existing) {
        return { ok: false, error: "Movimiento no encontrado." };
      }

      if (state.mode === "supabase") {
        const res = await updateTransactionAction({
          id: txId,
          workspace_id: existing.workspace_id,
          ...input,
        });
        if (!res.ok) {
          return {
            ok: false,
            error: "error" in res ? res.error : "Error al actualizar.",
          };
        }
        setState((prev) => ({
          ...prev,
          transactions: prev.transactions.map((t) =>
            t.id === txId ? res.transaction : t
          ),
        }));
        return { ok: true };
      }

      const ws =
        state.workspaces.find((w) => w.id === existing.workspace_id) ??
        activeWorkspace;
      const fxRate =
        typeof input.fx_rate_snapshot === "number" && input.fx_rate_snapshot > 0
          ? input.fx_rate_snapshot
          : getLatestExchangeRate(
              state.exchangeRates,
              ws.tipo_dolar_referencia,
              input.fecha
            );
      const isShared = ws.tipo === "SHARED";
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
      const estadoReintegro =
        isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
          ? existing.estado_reintegro === "REINTEGRADO"
            ? "REINTEGRADO"
            : "PENDIENTE"
          : "NO_APLICA";

      const updated: Transaction = {
        ...existing,
        tipo: input.tipo,
        descripcion: input.descripcion.trim(),
        monto: input.monto,
        moneda: input.moneda,
        fx_rate_snapshot: fxRate,
        es_fijo: input.tipo === "EGRESO" ? Boolean(input.es_fijo) : true,
        es_necesario: input.tipo === "EGRESO" ? Boolean(input.es_necesario) : true,
        category_id: input.category_id,
        metodo_pago: input.metodo_pago,
        fecha: input.fecha,
        periodo_presupuestario:
          input.periodo_presupuestario || input.fecha.slice(0, 7),
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro: estadoReintegro,
      };

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === txId ? updated : t)),
      }));
      return { ok: true };
    },
    [
      state.transactions,
      state.workspaces,
      state.exchangeRates,
      state.mode,
      activeWorkspace,
      setState,
    ]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      const target = state.transactions.find((t) => t.id === txId);
      const linkedId = target?.linked_transaction_id;

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter(
          (t) => t.id !== txId && t.id !== linkedId
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("transactions").delete().eq("id", txId);
        if (linkedId) {
          await sb?.from("transactions").delete().eq("id", linkedId);
        }
      }
    },
    [state.transactions, state.mode, setState]
  );

  const clearTransactionsBulk = useCallback(
    async (p: {
      transactionIds: string[];
      planIds?: string[];
      overrideIds?: string[];
      includePeriodCardItems?: { period: string };
    }): Promise<{ deletedTransactions: number; deletedPlans: number }> => {
      const txIdsToDelete = new Set<string>(p.transactionIds);
      for (const t of state.transactions) {
        if (txIdsToDelete.has(t.id) && t.linked_transaction_id) {
          txIdsToDelete.add(t.linked_transaction_id);
        }
      }

      const planIdsToDelete = new Set<string>(p.planIds ?? []);
      const overrideIdsToDelete = new Set<string>(p.overrideIds ?? []);
      const targetPeriod = p.includePeriodCardItems?.period;

      if (targetPeriod) {
        const wsPlanIds = new Set(
          state.installmentPlans
            .filter((pl) => pl.workspace_id === activeWorkspace.id)
            .map((pl) => pl.id)
        );
        for (const inst of state.installments) {
          if (
            inst.periodo_resumen === targetPeriod &&
            wsPlanIds.has(inst.plan_id)
          ) {
            planIdsToDelete.add(inst.plan_id);
          }
        }
        for (const ov of state.cardStatementOverrides) {
          if (
            ov.workspace_id === activeWorkspace.id &&
            ov.periodo === targetPeriod
          ) {
            overrideIdsToDelete.add(ov.id);
          }
        }
      }

      if (
        txIdsToDelete.size === 0 &&
        planIdsToDelete.size === 0 &&
        overrideIdsToDelete.size === 0
      ) {
        return { deletedTransactions: 0, deletedPlans: 0 };
      }

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => !txIdsToDelete.has(t.id)),
        installmentPlans:
          planIdsToDelete.size > 0
            ? prev.installmentPlans.filter((pl) => !planIdsToDelete.has(pl.id))
            : prev.installmentPlans,
        installments:
          planIdsToDelete.size > 0
            ? prev.installments.filter((i) => !planIdsToDelete.has(i.plan_id))
            : prev.installments,
        cardStatementOverrides:
          overrideIdsToDelete.size > 0
            ? prev.cardStatementOverrides.filter(
                (o) => !overrideIdsToDelete.has(o.id)
              )
            : prev.cardStatementOverrides,
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        if (txIdsToDelete.size > 0) {
          await sb
            ?.from("transactions")
            .delete()
            .in("id", Array.from(txIdsToDelete));
        }
        if (planIdsToDelete.size > 0) {
          await sb
            ?.from("installment_plans")
            .delete()
            .in("id", Array.from(planIdsToDelete));
        }
        if (overrideIdsToDelete.size > 0) {
          await sb
            ?.from("card_statement_overrides")
            .delete()
            .in("id", Array.from(overrideIdsToDelete));
        }
      }

      return {
        deletedTransactions: p.transactionIds.length,
        deletedPlans: planIdsToDelete.size,
      };
    },
    [
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.cardStatementOverrides,
      state.mode,
      activeWorkspace.id,
      setState,
    ]
  );

  const confirmPendingTransaction = useCallback(
    async (txId: string, newMonto?: number) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId
            ? {
                ...t,
                estado: "CONFIRMADO",
                monto: newMonto && newMonto > 0 ? newMonto : t.monto,
              }
            : t
        ),
      }));

      if (state.mode === "supabase") {
        await confirmPendingTransactionAction(txId, newMonto);
      }
    },
    [state.mode, setState]
  );

  const createSharedContribution = useCallback(
    async (p: { monto: number; moneda: Currency; descripcion?: string }) => {
      const personalWs = state.workspaces.find((w) => w.tipo === "PERSONAL");
      const sharedWs = state.workspaces.find((w) => w.tipo === "SHARED");
      if (!personalWs || !sharedWs) return;

      if (state.mode === "supabase") {
        const res = await createSharedContributionAction({
          personalWorkspaceId: personalWs.id,
          sharedWorkspaceId: sharedWs.id,
          monto: p.monto,
          moneda: p.moneda,
          descripcion: p.descripcion,
        });
        if (res.ok && "personalTx" in res && res.personalTx && res.sharedTx) {
          setState((prev) => ({
            ...prev,
            transactions: [
              res.sharedTx as Transaction,
              res.personalTx as Transaction,
              ...prev.transactions,
            ],
          }));
        }
        return;
      }

      const today = getTodayIso();
      const fx = getLatestExchangeRate(
        state.exchangeRates,
        sharedWs.tipo_dolar_referencia,
        today
      );
      const personalId = `tx-${crypto.randomUUID().slice(0, 8)}`;
      const sharedId = `tx-${crypto.randomUUID().slice(0, 8)}`;

      const personalTx: Transaction = {
        id: personalId,
        workspace_id: personalWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: "EGRESO",
        descripcion: p.descripcion || `Aporte a ${sharedWs.nombre}`,
        monto: p.monto,
        moneda: p.moneda,
        fx_rate_snapshot: fx,
        es_fijo: true,
        es_necesario: true,
        category_id: "cat-aporte",
        metodo_pago: "TRANSFERENCIA",
        fecha: today,
        periodo_presupuestario: today.slice(0, 7),
        estado: "CONFIRMADO",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: sharedId,
      };

      const sharedTx: Transaction = {
        id: sharedId,
        workspace_id: sharedWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: "INGRESO",
        descripcion: `Aporte de ${state.currentUser.nombre}`,
        monto: p.monto,
        moneda: p.moneda,
        fx_rate_snapshot: fx,
        es_fijo: true,
        es_necesario: true,
        category_id: "cat-aporte",
        metodo_pago: "TRANSFERENCIA",
        fecha: today,
        periodo_presupuestario: today.slice(0, 7),
        estado: "CONFIRMADO",
        origen_fondos: "POZO_COMUN",
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: personalId,
      };

      setState((prev) => ({
        ...prev,
        transactions: [sharedTx, personalTx, ...prev.transactions],
      }));
    },
    [state, setState]
  );

  const reconcileCashWallet = useCallback(
    async (actualPhysicalArs: number, workspaceId?: string) => {
      const targetWs =
        (workspaceId
          ? state.workspaces.find((w) => w.id === workspaceId)
          : undefined) ?? activeWorkspace;
      const theoretical =
        targetWs.id === activeWorkspace.id
          ? cashWalletSaldoTeoricoArs
          : calculateCashWalletBalance(state.transactions, targetWs.id)
              .saldoTeoricoArs;

      const adj = buildCashReconciliationAdjustment({
        theoreticalArs: theoretical,
        actualPhysicalArs,
      });

      if (!adj.needsAdjustment) {
        return { adjusted: false, differenceArs: 0 };
      }

      if (state.mode === "supabase") {
        const res = await reconcileCashWalletAction({
          workspaceId: targetWs.id,
          actualPhysicalArs,
        });
        if (res.ok && "transaction" in res && res.transaction) {
          setState((prev) => ({
            ...prev,
            transactions: [res.transaction!, ...prev.transactions],
          }));
        }
        return { adjusted: true, differenceArs: adj.differenceArs };
      }

      const today = getTodayIso();
      const fx = getLatestExchangeRate(
        state.exchangeRates,
        targetWs.tipo_dolar_referencia,
        today
      );
      const tx: Transaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: targetWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: adj.tipo,
        descripcion: adj.descripcion,
        monto: adj.monto,
        moneda: "ARS",
        fx_rate_snapshot: fx,
        es_fijo: false,
        es_necesario: false,
        category_id: null,
        metodo_pago: "EFECTIVO",
        fecha: today,
        periodo_presupuestario: today.slice(0, 7),
        estado: "CONFIRMADO",
        origen_fondos: targetWs.tipo === "SHARED" ? "BOLSILLO_PERSONAL" : null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: null,
      };

      setState((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
      }));

      return { adjusted: true, differenceArs: adj.differenceArs };
    },
    [cashWalletSaldoTeoricoArs, state, activeWorkspace, setState]
  );

  return {
    addRecurringTemplate,
    updateRecurringTemplate,
    deleteRecurringTemplate,
    addTransaction,
    confirmRecurringTemplateForPeriod,
    toggleTransactionFijo,
    toggleTransactionNecesario,
    updateTransactionCategory,
    updateTransaction,
    deleteTransaction,
    clearTransactionsBulk,
    confirmPendingTransaction,
    createSharedContribution,
    reconcileCashWallet,
  };
}
