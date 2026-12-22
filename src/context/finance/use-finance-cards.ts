"use client";

import { useCallback } from "react";
import {
  createInstallmentPlanAction,
  importReconciledStatementAction,
  markStatementPaidAction,
  settleReimbursementsAction,
  updateInstallmentPlanAction,
} from "@/actions/finance-actions";
import type { FinanceStateSnapshot } from "@/lib/demo-data";
import { calculateCoupleReimbursements, toArs } from "@/lib/finance/budget";
import { getLatestExchangeRate } from "@/lib/finance/exchange-rate";
import {
  generateInstallments,
  rebuildInstallmentsForPlanEdit,
  suggestFirstStatementPeriod,
} from "@/lib/finance/installments";
import {
  partitionStatementLinesForImport,
  type ReconciledStatementLine,
} from "@/lib/finance/statement-reconciler";
import { createClient } from "@/lib/supabase/client";
import { getTodayIso } from "@/lib/utils";
import type {
  CardStatementOverride,
  CreditCard,
  Installment,
  InstallmentPlan,
  Transaction,
  Workspace,
} from "@/types/finance";
import type {
  AddInstallmentPlanInput,
  UpdateInstallmentPlanInput,
} from "./types";

export function useFinanceCards(params: {
  state: FinanceStateSnapshot;
  setState: React.Dispatch<React.SetStateAction<FinanceStateSnapshot>>;
  activeWorkspace: Workspace;
  currentFxRate: number;
  reimbursements: ReturnType<typeof calculateCoupleReimbursements>;
}) {
  const { state, setState, activeWorkspace, currentFxRate, reimbursements } =
    params;

  const toggleInstallmentPlanFijo = useCallback(
    async (planId: string) => {
      const target = state.installmentPlans.find((p) => p.id === planId);
      if (!target) return;
      const nextVal = !Boolean(target.es_fijo);

      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? { ...p, es_fijo: nextVal } : p
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("installment_plans")
          .update({ es_fijo: nextVal })
          .eq("id", planId);
      }
    },
    [state.installmentPlans, state.mode, setState]
  );

  const toggleInstallmentPlanNecesario = useCallback(
    async (planId: string) => {
      const target = state.installmentPlans.find((p) => p.id === planId);
      if (!target) return;
      const nextVal = !target.es_necesario;

      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? { ...p, es_necesario: nextVal } : p
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("installment_plans")
          .update({ es_necesario: nextVal })
          .eq("id", planId);
      }
    },
    [state.installmentPlans, state.mode, setState]
  );

  const updateInstallmentPlanCategory = useCallback(
    async (planId: string, categoryId: string | null) => {
      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? { ...p, category_id: categoryId } : p
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("installment_plans")
          .update({ category_id: categoryId })
          .eq("id", planId);
      }
    },
    [state.mode, setState]
  );

  const updateInstallmentPlan = useCallback(
    async (
      planId: string,
      input: UpdateInstallmentPlanInput
    ): Promise<{ ok: boolean; error?: string }> => {
      const existing = state.installmentPlans.find((p) => p.id === planId);
      if (!existing) {
        return { ok: false, error: "Compra en tarjeta no encontrada." };
      }

      if (state.mode === "supabase") {
        const res = await updateInstallmentPlanAction({
          id: planId,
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
          installmentPlans: prev.installmentPlans.map((p) =>
            p.id === planId ? res.plan : p
          ),
          installments: [
            ...prev.installments.filter((i) => i.plan_id !== planId),
            ...res.installments,
          ],
        }));
        return { ok: true };
      }

      const ws =
        state.workspaces.find((w) => w.id === existing.workspace_id) ??
        activeWorkspace;
      const isShared = ws.tipo === "SHARED";
      const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
      const modo =
        isShared && origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA";
      const estadoReintegro =
        isShared && origen === "BOLSILLO_PERSONAL"
          ? existing.estado_reintegro === "REINTEGRADO"
            ? "REINTEGRADO"
            : "PENDIENTE"
          : "NO_APLICA";

      const cuotas = Math.max(1, Math.min(36, Math.floor(input.cantidad_cuotas || 1)));
      const updatedPlan: InstallmentPlan = {
        ...existing,
        card_id: input.card_id,
        descripcion: input.descripcion.trim(),
        monto_total: input.monto_total,
        moneda: input.moneda,
        cantidad_cuotas: cuotas,
        fecha_compra: input.fecha_compra,
        es_fijo: Boolean(input.es_fijo),
        es_necesario: Boolean(input.es_necesario),
        category_id: input.category_id,
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro: estadoReintegro,
      };

      const prevInsts = state.installments
        .filter((i) => i.plan_id === planId)
        .sort((a, b) => a.numero_cuota - b.numero_cuota);
      const prevFirstPeriod = prevInsts[0]?.periodo_resumen ?? input.first_period;
      const needsRebuild =
        Math.abs(existing.monto_total - input.monto_total) > 0.009 ||
        existing.cantidad_cuotas !== cuotas ||
        prevFirstPeriod !== input.first_period ||
        prevInsts.length !== cuotas;

      const nextInsts = needsRebuild
        ? rebuildInstallmentsForPlanEdit(updatedPlan, input.first_period, prevInsts)
        : prevInsts;

      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? updatedPlan : p
        ),
        installments: [
          ...prev.installments.filter((i) => i.plan_id !== planId),
          ...nextInsts,
        ],
      }));
      return { ok: true };
    },
    [
      state.installmentPlans,
      state.installments,
      state.workspaces,
      state.mode,
      activeWorkspace,
      setState,
    ]
  );

  const deleteInstallmentPlan = useCallback(
    async (planId: string) => {
      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.filter((p) => p.id !== planId),
        installments: prev.installments.filter((i) => i.plan_id !== planId),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("installment_plans").delete().eq("id", planId);
      }
    },
    [state.mode, setState]
  );

  const addCreditCard = useCallback(
    async (input: {
      nombre: string;
      dia_cierre_habitual: number;
      dia_vencimiento_habitual: number;
    }) => {
      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("credit_cards")
          .insert({
            workspace_id: activeWorkspace.id,
            owner_user_id: state.currentUser.id,
            ...input,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            creditCards: [...prev.creditCards, data as CreditCard],
          }));
        }
        return;
      }

      const card: CreditCard = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        owner_user_id: state.currentUser.id,
        ...input,
      };
      setState((prev) => ({
        ...prev,
        creditCards: [...prev.creditCards, card],
      }));
    },
    [state.mode, state.currentUser.id, activeWorkspace.id, setState]
  );

  const updateCreditCard = useCallback(
    async (
      cardId: string,
      patch: Partial<
        Pick<
          CreditCard,
          "nombre" | "dia_cierre_habitual" | "dia_vencimiento_habitual"
        >
      >
    ) => {
      setState((prev) => ({
        ...prev,
        creditCards: prev.creditCards.map((c) =>
          c.id === cardId ? { ...c, ...patch } : c
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("credit_cards").update(patch).eq("id", cardId);
      }
    },
    [state.mode, setState]
  );

  const deleteCreditCard = useCallback(
    async (cardId: string) => {
      const removedPlanIds = new Set(
        state.installmentPlans
          .filter((p) => p.card_id === cardId)
          .map((p) => p.id)
      );
      setState((prev) => ({
        ...prev,
        creditCards: prev.creditCards.filter((c) => c.id !== cardId),
        installmentPlans: prev.installmentPlans.filter(
          (p) => p.card_id !== cardId
        ),
        installments: prev.installments.filter(
          (i) => !removedPlanIds.has(i.plan_id)
        ),
        cardStatementOverrides: prev.cardStatementOverrides.filter(
          (o) => o.card_id !== cardId
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("credit_cards").delete().eq("id", cardId);
      }
    },
    [state.mode, state.installmentPlans, setState]
  );

  const upsertCardStatementOverride = useCallback(
    async (input: {
      card_id: string;
      periodo: string;
      fecha_cierre_real: string | null;
      fecha_vencimiento_real: string | null;
      impuestos_resumen_ars: number;
    }) => {
      const existing = state.cardStatementOverrides.find(
        (o) =>
          o.workspace_id === activeWorkspace.id &&
          o.card_id === input.card_id &&
          o.periodo === input.periodo
      );

      if (existing) {
        const updated: CardStatementOverride = {
          ...existing,
          ...input,
        };
        setState((prev) => ({
          ...prev,
          cardStatementOverrides: prev.cardStatementOverrides.map((o) =>
            o.id === existing.id ? updated : o
          ),
        }));
      } else {
        const created: CardStatementOverride = {
          id: `ov-${crypto.randomUUID().slice(0, 8)}`,
          workspace_id: activeWorkspace.id,
          ...input,
        };
        setState((prev) => ({
          ...prev,
          cardStatementOverrides: [...prev.cardStatementOverrides, created],
        }));
      }

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data: upserted } = await sb!
          .from("card_statement_overrides")
          .upsert(
            {
              workspace_id: activeWorkspace.id,
              ...input,
            },
            { onConflict: "card_id,periodo" }
          )
          .select("*")
          .single();

        if (upserted) {
          const row = upserted as CardStatementOverride;
          setState((prev) => ({
            ...prev,
            cardStatementOverrides: [
              ...prev.cardStatementOverrides.filter(
                (o) => !(o.card_id === row.card_id && o.periodo === row.periodo)
              ),
              row,
            ],
          }));
        }
      }
    },
    [state.mode, state.cardStatementOverrides, activeWorkspace.id, setState]
  );

  const importReconciledStatementItems = useCallback(
    async (p: {
      cardId?: string;
      period: string;
      closingDate?: string | null;
      dueDate?: string | null;
      newLines: ReconciledStatementLine[];
      taxLines: ReconciledStatementLine[];
    }): Promise<{
      ok: boolean;
      importedCount: number;
      taxAddedArs: number;
      error?: string;
    }> => {
      const activeNewLines = p.newLines.filter((l) => l.status === "NEW");
      const activeTaxes = p.taxLines.filter(
        (l) => l.status === "TAX_FEE" && l.includeTaxInCardOverride
      );

      if (state.mode === "supabase") {
        const serializeLine = (l: ReconciledStatementLine) => ({
          tipo: l.tipo,
          descripcion: l.descripcion,
          monto: l.monto,
          moneda: l.moneda,
          es_fijo: Boolean(l.es_fijo),
          es_necesario: Boolean(l.es_necesario),
          category_id: l.category_id ?? null,
          metodo_pago: l.metodo_pago,
          fecha: l.fecha,
          cuotaActual: l.cuotaActual,
          cantidadCuotas: l.cantidadCuotas,
        });

        const res = await importReconciledStatementAction({
          workspaceId: activeWorkspace.id,
          cardId: p.cardId ?? null,
          period: p.period,
          closingDate: p.closingDate ?? null,
          dueDate: p.dueDate ?? null,
          fallbackFxRate: currentFxRate,
          newLines: activeNewLines.map(serializeLine),
          taxLines: activeTaxes.map(serializeLine),
        });

        if (!res.ok) {
          return {
            ok: false,
            importedCount: 0,
            taxAddedArs: 0,
            error: res.error ?? "No se pudieron importar los movimientos.",
          };
        }

        const savedOverride = res.cardStatementOverride;
        setState((prev) => ({
          ...prev,
          transactions:
            res.transactions.length > 0
              ? [...res.transactions, ...prev.transactions]
              : prev.transactions,
          installmentPlans:
            res.plans.length > 0
              ? [...res.plans, ...prev.installmentPlans]
              : prev.installmentPlans,
          installments:
            res.installments.length > 0
              ? [...prev.installments, ...res.installments]
              : prev.installments,
          cardStatementOverrides: savedOverride
            ? [
                ...prev.cardStatementOverrides.filter(
                  (o) =>
                    !(
                      o.card_id === savedOverride.card_id &&
                      o.periodo === savedOverride.periodo
                    )
                ),
                savedOverride,
              ]
            : prev.cardStatementOverrides,
        }));

        return {
          ok: true,
          importedCount: res.importedCount,
          taxAddedArs: Math.max(0, res.taxAddedArs),
        };
      }

      // Modo Demo (localStorage)
      let importedCount = 0;
      const latestDemoRate = getLatestExchangeRate(
        state.exchangeRates,
        activeWorkspace.tipo_dolar_referencia,
        `${p.period}-10`
      );
      const netTaxDeltaArs = activeTaxes.reduce(
        (acc, t) =>
          acc +
          (t.tipo === "INGRESO" ? -1 : 1) *
            toArs(t.monto, t.moneda, latestDemoRate),
        0
      );

      const createdTxs: Transaction[] = [];
      const createdPlans: InstallmentPlan[] = [];
      const createdInsts: Installment[] = [];
      const isShared = activeWorkspace.tipo === "SHARED";

      const { planSpecs, txSpecs } = partitionStatementLinesForImport({
        lines: activeNewLines,
        cardId: p.cardId ?? null,
        period: p.period,
        fallbackDate: `${p.period}-10`,
      });

      for (const { line, cantidadCuotas, firstPeriod, fechaCompra } of planSpecs) {
        if (!p.cardId) continue;
        const fx = getLatestExchangeRate(
          state.exchangeRates,
          activeWorkspace.tipo_dolar_referencia,
          fechaCompra
        );
        const origen = isShared ? "BOLSILLO_PERSONAL" : null;
        const plan: InstallmentPlan = {
          id: `plan-${crypto.randomUUID().slice(0, 8)}`,
          workspace_id: activeWorkspace.id,
          card_id: p.cardId,
          paid_by_user_id: state.currentUser.id,
          descripcion: line.descripcion,
          monto_total: Number((line.monto * cantidadCuotas).toFixed(2)),
          moneda: line.moneda,
          cantidad_cuotas: cantidadCuotas,
          fecha_compra: fechaCompra,
          es_fijo: Boolean(line.es_fijo),
          es_necesario: line.es_necesario,
          category_id: line.category_id,
          origen_fondos: origen,
          modo_reintegro: isShared ? "DESDE_POZO" : "NO_APLICA",
          estado_reintegro: isShared ? "PENDIENTE" : "NO_APLICA",
        };
        const generated = generateInstallments(plan, firstPeriod).map((inst) =>
          inst.periodo_resumen < p.period
            ? {
                ...inst,
                estado: "PAGADA" as const,
                fx_rate_snapshot: fx,
                paid_at: `${inst.periodo_resumen}-28T12:00:00Z`,
              }
            : inst
        );
        createdPlans.push(plan);
        createdInsts.push(...generated);
        importedCount += 1;
      }

      for (const line of txSpecs) {
        const fx = getLatestExchangeRate(
          state.exchangeRates,
          activeWorkspace.tipo_dolar_referencia,
          line.fecha
        );
        const origen = isShared ? "BOLSILLO_PERSONAL" : null;
        createdTxs.push({
          id: `tx-${crypto.randomUUID().slice(0, 8)}`,
          workspace_id: activeWorkspace.id,
          created_by_user_id: state.currentUser.id,
          paid_by_user_id: state.currentUser.id,
          tipo: line.tipo,
          descripcion: line.descripcion,
          monto: line.monto,
          moneda: line.moneda,
          fx_rate_snapshot: fx,
          es_fijo: line.es_fijo,
          es_necesario: line.es_necesario,
          category_id: line.category_id,
          metodo_pago: line.metodo_pago,
          fecha: line.fecha,
          periodo_presupuestario: p.period,
          estado: "CONFIRMADO",
          origen_fondos: origen,
          modo_reintegro:
            isShared && line.tipo === "EGRESO" ? "DESDE_POZO" : "NO_APLICA",
          estado_reintegro:
            isShared && line.tipo === "EGRESO" ? "PENDIENTE" : "NO_APLICA",
          linked_transaction_id: null,
        });
        importedCount += 1;
      }

      if (!p.cardId && activeTaxes.length > 0) {
        for (const tax of activeTaxes) {
          const fx = getLatestExchangeRate(
            state.exchangeRates,
            activeWorkspace.tipo_dolar_referencia,
            tax.fecha
          );
          createdTxs.push({
            id: `tx-${crypto.randomUUID().slice(0, 8)}`,
            workspace_id: activeWorkspace.id,
            created_by_user_id: state.currentUser.id,
            paid_by_user_id: state.currentUser.id,
            tipo: tax.tipo,
            descripcion: tax.descripcion,
            monto: tax.monto,
            moneda: tax.moneda,
            fx_rate_snapshot: fx,
            es_fijo: true,
            es_necesario: true,
            category_id: null,
            metodo_pago: tax.metodo_pago,
            fecha: tax.fecha,
            periodo_presupuestario: p.period,
            estado: "CONFIRMADO",
            origen_fondos: null,
            modo_reintegro: "NO_APLICA",
            estado_reintegro: "NO_APLICA",
            linked_transaction_id: null,
          });
          importedCount += 1;
        }
      }

      setState((prev) => ({
        ...prev,
        transactions: [...createdTxs, ...prev.transactions],
        installmentPlans: [...createdPlans, ...prev.installmentPlans],
        installments: [...prev.installments, ...createdInsts],
      }));

      if (p.cardId && (activeTaxes.length > 0 || p.closingDate || p.dueDate)) {
        const existing = state.cardStatementOverrides.find(
          (o) =>
            o.workspace_id === activeWorkspace.id &&
            o.card_id === p.cardId &&
            o.periodo === p.period
        );
        await upsertCardStatementOverride({
          card_id: p.cardId,
          periodo: p.period,
          fecha_cierre_real: p.closingDate ?? existing?.fecha_cierre_real ?? null,
          fecha_vencimiento_real: p.dueDate ?? existing?.fecha_vencimiento_real ?? null,
          impuestos_resumen_ars: Math.max(
            0,
            (existing?.impuestos_resumen_ars ?? 0) + Math.round(netTaxDeltaArs)
          ),
        });
      }

      return {
        ok: true,
        importedCount,
        taxAddedArs: p.cardId ? Math.round(Math.max(0, netTaxDeltaArs)) : 0,
      };
    },
    [
      state.mode,
      state.exchangeRates,
      state.currentUser.id,
      state.cardStatementOverrides,
      activeWorkspace,
      currentFxRate,
      upsertCardStatementOverride,
      setState,
    ]
  );

  const addInstallmentPlan = useCallback(
    async (input: AddInstallmentPlanInput) => {
      if (state.mode === "supabase") {
        const res = await createInstallmentPlanAction({
          workspace_id: activeWorkspace.id,
          ...input,
        });
        if (res.ok && "plan" in res && res.plan && res.installments) {
          setState((prev) => ({
            ...prev,
            installmentPlans: [res.plan!, ...prev.installmentPlans],
            installments: [...prev.installments, ...res.installments!],
          }));
        }
        return;
      }

      const card = state.creditCards.find((c) => c.id === input.card_id);
      const firstPeriod =
        input.first_period_override ||
        suggestFirstStatementPeriod(
          input.fecha_compra,
          card?.dia_cierre_habitual ?? 20,
          card?.dia_vencimiento_habitual ?? 5
        );

      const isShared = activeWorkspace.tipo === "SHARED";
      const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
      const modo = isShared
        ? origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA"
        : "NO_APLICA";

      const plan: InstallmentPlan = {
        id: `plan-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        card_id: input.card_id,
        paid_by_user_id: state.currentUser.id,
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
      };

      const createdInsts = generateInstallments(plan, firstPeriod);
      setState((prev) => ({
        ...prev,
        installmentPlans: [plan, ...prev.installmentPlans],
        installments: [...prev.installments, ...createdInsts],
      }));
    },
    [
      state.mode,
      state.creditCards,
      state.currentUser.id,
      activeWorkspace,
      setState,
    ]
  );

  const markStatementPaid = useCallback(
    async (cardId: string, period: string) => {
      const sealedRate = getLatestExchangeRate(
        state.exchangeRates,
        activeWorkspace.tipo_dolar_referencia,
        getTodayIso()
      );
      const planIds = new Set(
        state.installmentPlans
          .filter((p) => p.workspace_id === activeWorkspace.id && p.card_id === cardId)
          .map((p) => p.id)
      );

      setState((prev) => ({
        ...prev,
        installments: prev.installments.map((inst) =>
          planIds.has(inst.plan_id) &&
          inst.periodo_resumen === period &&
          inst.estado === "PENDIENTE"
            ? {
                ...inst,
                estado: "PAGADA",
                fx_rate_snapshot: sealedRate,
                paid_at: new Date().toISOString(),
              }
            : inst
        ),
      }));

      if (state.mode === "supabase") {
        await markStatementPaidAction({
          workspaceId: activeWorkspace.id,
          cardId,
          period,
          dolarTipo: activeWorkspace.tipo_dolar_referencia,
        });
      }
    },
    [
      state.mode,
      state.exchangeRates,
      state.installmentPlans,
      activeWorkspace,
      setState,
    ]
  );

  const settleReimbursements = useCallback(async () => {
    const txSet = new Set(reimbursements.pendingTransactionIds);
    const planSet = new Set(reimbursements.pendingPlanIds);

    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        txSet.has(t.id) ? { ...t, estado_reintegro: "REINTEGRADO" } : t
      ),
      installmentPlans: prev.installmentPlans.map((p) =>
        planSet.has(p.id) ? { ...p, estado_reintegro: "REINTEGRADO" } : p
      ),
    }));

    if (state.mode === "supabase") {
      await settleReimbursementsAction({
        workspaceId: activeWorkspace.id,
        transactionIds: reimbursements.pendingTransactionIds,
        planIds: reimbursements.pendingPlanIds,
      });
    }
  }, [state.mode, reimbursements, activeWorkspace.id, setState]);

  return {
    toggleInstallmentPlanFijo,
    toggleInstallmentPlanNecesario,
    updateInstallmentPlanCategory,
    updateInstallmentPlan,
    deleteInstallmentPlan,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    upsertCardStatementOverride,
    importReconciledStatementItems,
    addInstallmentPlan,
    markStatementPaid,
    settleReimbursements,
  };
}
