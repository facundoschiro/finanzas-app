"use client";

import { useCallback } from "react";
import type { FinanceStateSnapshot } from "@/lib/demo-data";
import {
  calculateProportionalDistribution,
  convertGoalCurrency,
} from "@/lib/finance/savings";
import { createClient } from "@/lib/supabase/client";
import type { Currency, SavingsGoal, SavingsGoalType } from "@/types/finance";

export type GoalBalanceUpdate = {
  goalId: string;
  nextAsignado: number;
  nextUsado?: number;
  completada: boolean;
};

export function useFinanceSavings(params: {
  state: FinanceStateSnapshot;
  setState: React.Dispatch<React.SetStateAction<FinanceStateSnapshot>>;
  activeWorkspaceId: string;
  currentFxRate: number;
}) {
  const { state, setState, activeWorkspaceId, currentFxRate } = params;

  const applyGoalBalanceUpdates = useCallback(
    async (updates: GoalBalanceUpdate[]) => {
      if (updates.length === 0) return;

      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) => {
          const u = updates.find((x) => x.goalId === g.id);
          if (!u) return g;
          return {
            ...g,
            monto_asignado: u.nextAsignado,
            monto_usado: u.nextUsado ?? (g.monto_usado ?? 0),
            completada: u.completada,
          };
        }),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        if (sb) {
          await Promise.all(
            updates.map((u) => {
              const payload: Record<string, unknown> = {
                monto_asignado: u.nextAsignado,
                completada: u.completada,
              };
              if (u.nextUsado !== undefined) {
                payload.monto_usado = u.nextUsado;
              }
              return sb.from("savings_goals").update(payload).eq("id", u.goalId);
            })
          );
        }
      }
    },
    [state.mode, setState]
  );

  const addSavingsGoal = useCallback(
    async (input: {
      nombre: string;
      tipo_meta?: SavingsGoalType;
      monto_objetivo: number | null;
      monto_asignado: number;
      moneda: Currency;
      porcentaje_asignacion?: number;
      icono?: string;
      color?: string;
    }) => {
      const tipoMeta = input.tipo_meta ?? "OBJETIVO_FIJO";
      const pct = input.porcentaje_asignacion ?? 0;
      const icono = input.icono ?? "piggy-bank";
      const color = input.color ?? "#10b981";
      const completada =
        input.monto_objetivo !== null &&
        input.monto_objetivo > 0 &&
        input.monto_asignado >= input.monto_objetivo;

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("savings_goals")
          .insert({
            workspace_id: activeWorkspaceId,
            nombre: input.nombre,
            tipo_meta: tipoMeta,
            monto_objetivo: input.monto_objetivo,
            monto_asignado: input.monto_asignado,
            monto_usado: 0,
            moneda: input.moneda,
            porcentaje_asignacion: pct,
            icono,
            color,
            completada,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            savingsGoals: [...prev.savingsGoals, data as SavingsGoal],
          }));
        }
        return;
      }

      const goal: SavingsGoal = {
        id: `goal-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspaceId,
        nombre: input.nombre,
        tipo_meta: tipoMeta,
        monto_objetivo: input.monto_objetivo,
        monto_asignado: input.monto_asignado,
        monto_usado: 0,
        moneda: input.moneda,
        porcentaje_asignacion: pct,
        icono,
        color,
        completada,
      };
      setState((prev) => ({
        ...prev,
        savingsGoals: [...prev.savingsGoals, goal],
      }));
    },
    [state.mode, activeWorkspaceId, setState]
  );

  const updateSavingsGoal = useCallback(
    async (
      goalId: string,
      patch: Partial<
        Pick<
          SavingsGoal,
          | "nombre"
          | "tipo_meta"
          | "monto_objetivo"
          | "moneda"
          | "porcentaje_asignacion"
          | "icono"
          | "color"
          | "completada"
        >
      >
    ) => {
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target) return;
      const merged = { ...target, ...patch };
      const completada =
        patch.completada !== undefined
          ? patch.completada
          : merged.monto_objetivo !== null &&
              merged.monto_objetivo > 0 &&
              merged.monto_asignado >= merged.monto_objetivo;

      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === goalId ? { ...g, ...patch, completada } : g
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("savings_goals")
          .update({ ...patch, completada })
          .eq("id", goalId);
      }
    },
    [state.mode, state.savingsGoals, setState]
  );

  const deleteSavingsGoal = useCallback(
    async (goalId: string) => {
      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.filter((g) => g.id !== goalId),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("savings_goals").delete().eq("id", goalId);
      }
    },
    [state.mode, setState]
  );

  const allocateToSavingsGoal = useCallback(
    async (goalId: string, delta: number) => {
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target) return;
      const rawNext = target.monto_asignado + delta;
      const nextAssigned = Math.max(
        0,
        target.moneda === "USD" ? Number(rawNext.toFixed(2)) : Math.round(rawNext)
      );
      const completada =
        target.monto_objetivo !== null && target.monto_objetivo > 0
          ? nextAssigned >= target.monto_objetivo
          : target.completada;

      await applyGoalBalanceUpdates([
        { goalId, nextAsignado: nextAssigned, completada },
      ]);
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const withdrawFromSavingsGoal = useCallback(
    async (
      goalId: string,
      amount: number,
      mode: "USE" | "RELEASE",
      markCompleted?: boolean
    ) => {
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target || !Number.isFinite(amount) || amount <= 0) return;
      const actual = Math.min(amount, target.monto_asignado);
      const roundVal = (v: number) =>
        target.moneda === "USD" ? Number(v.toFixed(2)) : Math.round(v);
      const nextAssigned = Math.max(0, roundVal(target.monto_asignado - actual));
      const nextUsado =
        mode === "USE"
          ? Math.max(0, roundVal((target.monto_usado ?? 0) + actual))
          : target.monto_usado ?? 0;
      const completada = markCompleted ?? target.completada;

      await applyGoalBalanceUpdates([
        { goalId, nextAsignado: nextAssigned, nextUsado, completada },
      ]);
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const transferBetweenSavingsGoals = useCallback(
    async (
      fromGoalId: string,
      toGoalId: string,
      amountInFromCurrency: number
    ) => {
      if (
        fromGoalId === toGoalId ||
        !Number.isFinite(amountInFromCurrency) ||
        amountInFromCurrency <= 0
      ) {
        return;
      }
      const fromGoal = state.savingsGoals.find((g) => g.id === fromGoalId);
      const toGoal = state.savingsGoals.find((g) => g.id === toGoalId);
      if (!fromGoal || !toGoal) return;

      const actualFrom = Math.min(amountInFromCurrency, fromGoal.monto_asignado);
      if (actualFrom <= 0) return;

      const creditTo = convertGoalCurrency(
        actualFrom,
        fromGoal.moneda,
        toGoal.moneda,
        currentFxRate
      );

      const roundFor = (val: number, cur: Currency) =>
        cur === "USD" ? Number(val.toFixed(2)) : Math.round(val);

      const nextFromAssigned = Math.max(
        0,
        roundFor(fromGoal.monto_asignado - actualFrom, fromGoal.moneda)
      );
      const nextToAssigned = Math.max(
        0,
        roundFor(toGoal.monto_asignado + creditTo, toGoal.moneda)
      );

      const fromCompleted =
        fromGoal.monto_objetivo !== null && fromGoal.monto_objetivo > 0
          ? nextFromAssigned >= fromGoal.monto_objetivo
          : fromGoal.completada;
      const toCompleted =
        toGoal.monto_objetivo !== null && toGoal.monto_objetivo > 0
          ? nextToAssigned >= toGoal.monto_objetivo
          : toGoal.completada;

      await applyGoalBalanceUpdates([
        { goalId: fromGoal.id, nextAsignado: nextFromAssigned, completada: fromCompleted },
        { goalId: toGoal.id, nextAsignado: nextToAssigned, completada: toCompleted },
      ]);
    },
    [state.savingsGoals, currentFxRate, applyGoalBalanceUpdates]
  );

  const distributeSavingsByPercentages = useCallback(
    async (amount: number, currency: Currency) => {
      const wsGoals = state.savingsGoals.filter(
        (g) => g.workspace_id === activeWorkspaceId
      );
      const slices = calculateProportionalDistribution({
        amount,
        currency,
        goals: wsGoals,
        fxRate: currentFxRate,
      });
      if (slices.length === 0) return [];

      const updates = slices
        .map((slice) => {
          const goal = wsGoals.find((g) => g.id === slice.goalId);
          if (!goal) return null;
          const nextAssigned =
            goal.moneda === "USD"
              ? Number((goal.monto_asignado + slice.deltaInGoalCurrency).toFixed(2))
              : Math.round(goal.monto_asignado + slice.deltaInGoalCurrency);
          const completada =
            goal.monto_objetivo !== null && goal.monto_objetivo > 0
              ? nextAssigned >= goal.monto_objetivo
              : goal.completada;
          return {
            goalId: goal.id,
            nextAsignado: nextAssigned,
            completada,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      await applyGoalBalanceUpdates(updates);
      return slices;
    },
    [state.savingsGoals, activeWorkspaceId, currentFxRate, applyGoalBalanceUpdates]
  );

  const allocateSavingsManually = useCallback(
    async (
      entries: Array<{ goalId: string; amountInGoalCurrency: number }>
    ) => {
      const updates = entries
        .filter(
          (e) =>
            Number.isFinite(e.amountInGoalCurrency) && e.amountInGoalCurrency > 0
        )
        .map((e) => {
          const goal = state.savingsGoals.find((g) => g.id === e.goalId);
          if (!goal) return null;
          const rawNext = goal.monto_asignado + e.amountInGoalCurrency;
          const nextAsignado = Math.max(
            0,
            goal.moneda === "USD" ? Number(rawNext.toFixed(2)) : Math.round(rawNext)
          );
          const completada =
            goal.monto_objetivo !== null && goal.monto_objetivo > 0
              ? nextAsignado >= goal.monto_objetivo
              : goal.completada;
          return { goalId: goal.id, nextAsignado, completada };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (updates.length === 0) return 0;
      await applyGoalBalanceUpdates(updates);
      return updates.length;
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  return {
    applyGoalBalanceUpdates,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    allocateToSavingsGoal,
    withdrawFromSavingsGoal,
    transferBetweenSavingsGoals,
    distributeSavingsByPercentages,
    allocateSavingsManually,
  };
}
