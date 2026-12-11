"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, PiggyBank, Wallet } from "lucide-react";
import { Modal } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import {
  FREE_SAVINGS_RESCUE_PREFIX,
  planMonthSavingsReduction,
  type DeficitCompensationAvailability,
} from "@/lib/finance/deficit-compensation";
import { convertGoalCurrency } from "@/lib/finance/savings";
import {
  convertAmount,
  formatMoney,
  formatPeriodLong,
  getCurrentPeriod,
  getTodayIso,
} from "@/lib/utils";

type CompensationMode = "REDUCE_MONTH_SAVINGS" | "RESCUE_FROM_SAVINGS";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

function roundForCur(val: number, cur: "ARS" | "USD"): number {
  return cur === "USD" ? Number(val.toFixed(2)) : Math.round(val);
}

export function CompensateDeficitModal({
  open,
  onClose,
  deficitInfo,
}: {
  open: boolean;
  onClose: () => void;
  deficitInfo: DeficitCompensationAvailability;
}) {
  const {
    selectedPeriod,
    displayCurrency,
    currentFxRate,
    savingsSummary,
    updateTransaction,
    deleteTransaction,
    addTransaction,
    withdrawFromSavingsGoal,
    setSavingsReserveSkippedForPeriod,
    showSuccessToast,
  } = useFinance();

  const cur = displayCurrency;
  const bothOptionsAvailable =
    deficitInfo.canReduceMonthSavings && deficitInfo.canRescueFromSavings;

  const defaultRescueSource = useMemo(() => {
    if (deficitInfo.freeSavingsAvailableInDisplay >= deficitInfo.deficitAmount) {
      return "FREE";
    }
    if (deficitInfo.fundedGoals.length > 0) {
      return deficitInfo.fundedGoals[0].goal.id;
    }
    if (deficitInfo.freeSavingsAvailableInDisplay > 0) {
      return "FREE";
    }
    return "";
  }, [deficitInfo]);

  const [mode, setMode] = useState<CompensationMode>("REDUCE_MONTH_SAVINGS");
  const [rescueSource, setRescueSource] = useState<string>(defaultRescueSource);
  const [amountInput, setAmountInput] = useState<string>("");
  const [releaseGoalId, setReleaseGoalId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedGoalEntry = useMemo(
    () => deficitInfo.fundedGoals.find((g) => g.goal.id === rescueSource) ?? null,
    [deficitInfo.fundedGoals, rescueSource]
  );

  const maxForCurrentMode = useMemo(() => {
    if (mode === "REDUCE_MONTH_SAVINGS") {
      return deficitInfo.maxReducibleMonthSavings;
    }
    if (rescueSource === "FREE") {
      return deficitInfo.freeSavingsAvailableInDisplay;
    }
    return selectedGoalEntry?.availableInDisplayCurrency ?? 0;
  }, [mode, deficitInfo, rescueSource, selectedGoalEntry]);

  useEffect(() => {
    if (!open) return;
    const initialMode: CompensationMode = deficitInfo.canReduceMonthSavings
      ? "REDUCE_MONTH_SAVINGS"
      : "RESCUE_FROM_SAVINGS";
    setMode(initialMode);
    setRescueSource(defaultRescueSource);
    setReleaseGoalId("");
    setErrorMsg(null);
    setSubmitting(false);

    const maxInitial =
      initialMode === "REDUCE_MONTH_SAVINGS"
        ? deficitInfo.maxReducibleMonthSavings
        : defaultRescueSource === "FREE"
          ? deficitInfo.freeSavingsAvailableInDisplay
          : (deficitInfo.fundedGoals.find((g) => g.goal.id === defaultRescueSource)
              ?.availableInDisplayCurrency ?? 0);

    const suggested = roundForCur(
      Math.min(deficitInfo.deficitAmount, maxInitial),
      cur
    );
    setAmountInput(suggested > 0 ? String(suggested) : "");
  }, [open, deficitInfo, defaultRescueSource, cur]);

  const handleModeChange = (nextMode: CompensationMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    const maxNext =
      nextMode === "REDUCE_MONTH_SAVINGS"
        ? deficitInfo.maxReducibleMonthSavings
        : rescueSource === "FREE"
          ? deficitInfo.freeSavingsAvailableInDisplay
          : (selectedGoalEntry?.availableInDisplayCurrency ??
            deficitInfo.fundedGoals[0]?.availableInDisplayCurrency ??
            0);
    const suggested = roundForCur(Math.min(deficitInfo.deficitAmount, maxNext), cur);
    setAmountInput(suggested > 0 ? String(suggested) : "");
  };

  const handleSourceChange = (nextSource: string) => {
    setRescueSource(nextSource);
    setErrorMsg(null);
    const maxNext =
      nextSource === "FREE"
        ? deficitInfo.freeSavingsAvailableInDisplay
        : (deficitInfo.fundedGoals.find((g) => g.goal.id === nextSource)
            ?.availableInDisplayCurrency ?? 0);
    const suggested = roundForCur(Math.min(deficitInfo.deficitAmount, maxNext), cur);
    setAmountInput(suggested > 0 ? String(suggested) : "");
  };

  const parsedAmount = Number(amountInput);
  const validAmount =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? roundForCur(parsedAmount, cur)
      : 0;
  const exceedsMax = validAmount > maxForCurrentMode + (cur === "USD" ? 0.05 : 1);
  const canSubmit = !submitting && validAmount > 0 && !exceedsMax;

  // Si al reducir ahorro del mes el saldo libre sin asignar en Ahorros quedaría negativo,
  // ofrecemos liberar el excedente de una cajita para mantener Ahorros balanceado.
  const goalReleaseExcessDisplay = useMemo(() => {
    if (mode !== "REDUCE_MONTH_SAVINGS" || validAmount <= 0) return 0;
    const freeInDisplay = Math.max(0, deficitInfo.freeSavingsAvailableInDisplay);
    const excess = validAmount - freeInDisplay;
    return excess > (cur === "USD" ? 0.5 : 1) ? roundForCur(excess, cur) : 0;
  }, [mode, validAmount, deficitInfo.freeSavingsAvailableInDisplay, cur]);

  const projectedBalance = roundForCur(-deficitInfo.deficitAmount + validAmount, cur);
  const projectedMonthSavings =
    mode === "REDUCE_MONTH_SAVINGS"
      ? Math.max(0, roundForCur(deficitInfo.maxReducibleMonthSavings - validAmount, cur))
      : deficitInfo.maxReducibleMonthSavings;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (mode === "REDUCE_MONTH_SAVINGS") {
        const plan = planMonthSavingsReduction({
          monthSavingsTxs: deficitInfo.monthSavingsTxs,
          targetAmountInDisplay: validAmount,
          displayCurrency: cur,
          currentFxRate,
        });

        if (plan.operations.length === 0) {
          setErrorMsg("No se encontró un ahorro del mes para ajustar.");
          return;
        }

        for (const op of plan.operations) {
          if (op.kind === "DELETE") {
            await deleteTransaction(op.tx.id);
          } else {
            const res = await updateTransaction(op.tx.id, {
              tipo: op.tx.tipo,
              descripcion: op.tx.descripcion,
              monto: op.nextMonto,
              moneda: op.tx.moneda,
              fx_rate_snapshot: op.tx.fx_rate_snapshot,
              es_fijo: op.tx.es_fijo,
              es_necesario: op.tx.es_necesario,
              category_id: op.tx.category_id,
              metodo_pago: op.tx.metodo_pago,
              fecha: op.tx.fecha,
              periodo_presupuestario: op.tx.periodo_presupuestario ?? selectedPeriod,
              origen_fondos: op.tx.origen_fondos,
              modo_reintegro: op.tx.modo_reintegro,
            });
            if (!res.ok) {
              setErrorMsg(res.error ?? "No se pudo actualizar el ahorro del mes.");
              return;
            }
          }
        }

        if (releaseGoalId && goalReleaseExcessDisplay > 0) {
          const goalObj = deficitInfo.fundedGoals.find(
            (g) => g.goal.id === releaseGoalId
          )?.goal;
          if (goalObj) {
            const releaseInGoalCur = convertGoalCurrency(
              goalReleaseExcessDisplay,
              cur,
              goalObj.moneda,
              currentFxRate
            );
            if (releaseInGoalCur > 0) {
              await withdrawFromSavingsGoal(
                goalObj.id,
                Math.min(releaseInGoalCur, goalObj.monto_asignado),
                "RELEASE"
              );
            }
          }
        }

        // Liberamos la reserva pendiente del objetivo mensual para que el disponible refleje el ajuste real
        setSavingsReserveSkippedForPeriod(true, selectedPeriod);

        showSuccessToast({
          message: `Se redujo el ahorro de ${formatPeriodLong(selectedPeriod)} en ${formatMoney(plan.totalReducedInDisplay, cur)}.`,
        });
        onClose();
        return;
      }

      // RESCUE_FROM_SAVINGS
      const fecha =
        selectedPeriod === getCurrentPeriod() ? getTodayIso() : `${selectedPeriod}-01`;

      if (rescueSource === "FREE") {
        const created = await addTransaction({
          tipo: "INGRESO",
          descripcion: FREE_SAVINGS_RESCUE_PREFIX,
          monto: validAmount,
          moneda: cur,
          es_fijo: false,
          es_necesario: true,
          category_id: null,
          metodo_pago: "TRANSFERENCIA",
          fecha,
          periodo_presupuestario: selectedPeriod,
        });
        if (!created) {
          setErrorMsg("No se pudo registrar el rescate desde ahorro libre.");
          return;
        }
        setSavingsReserveSkippedForPeriod(true, selectedPeriod);
        showSuccessToast({
          message: `Se rescataron ${formatMoney(validAmount, cur)} de Ahorro libre para ${formatPeriodLong(selectedPeriod)}.`,
        });
        onClose();
        return;
      }

      if (!selectedGoalEntry) {
        setErrorMsg("Elegí un objetivo de ahorros válido.");
        return;
      }

      const goal = selectedGoalEntry.goal;
      const withdrawInGoalCur = convertGoalCurrency(
        validAmount,
        cur,
        goal.moneda,
        currentFxRate
      );
      if (withdrawInGoalCur <= 0) {
        setErrorMsg("El monto a rescatar es demasiado chico para ese objetivo.");
        return;
      }

      await withdrawFromSavingsGoal(
        goal.id,
        Math.min(withdrawInGoalCur, goal.monto_asignado),
        "USE"
      );

      const created = await addTransaction({
        tipo: "INGRESO",
        descripcion: `Rescate de ahorros (${goal.nombre})`,
        monto: validAmount,
        moneda: cur,
        es_fijo: false,
        es_necesario: true,
        category_id: null,
        metodo_pago: "TRANSFERENCIA",
        fecha,
        periodo_presupuestario: selectedPeriod,
      });
      if (!created) {
        setErrorMsg("No se pudo registrar el ingreso de rescate en el mes.");
        return;
      }

      setSavingsReserveSkippedForPeriod(true, selectedPeriod);
      showSuccessToast({
        message: `Se rescataron ${formatMoney(validAmount, cur)} de «${goal.nombre}» para ${formatPeriodLong(selectedPeriod)}.`,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      preventClose={submitting}
      title="Compensar saldo negativo"
      subtitle={`Faltante actual en ${formatPeriodLong(selectedPeriod)}: ${formatMoney(deficitInfo.deficitAmount, cur)}`}
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        {bothOptionsAvailable && (
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#f5f4f0] p-1 dark:bg-[#171d29]">
            <button
              type="button"
              onClick={() => handleModeChange("REDUCE_MONTH_SAVINGS")}
              className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                mode === "REDUCE_MONTH_SAVINGS"
                  ? "bg-[#111318] text-white shadow-xs dark:bg-emerald-500 dark:text-[#0a0d12]"
                  : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              }`}
            >
              Reducir ahorro del mes
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("RESCUE_FROM_SAVINGS")}
              className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                mode === "RESCUE_FROM_SAVINGS"
                  ? "bg-[#111318] text-white shadow-xs dark:bg-emerald-500 dark:text-[#0a0d12]"
                  : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              }`}
            >
              Rescatar de ahorros
            </button>
          </div>
        )}

        {mode === "REDUCE_MONTH_SAVINGS" ? (
          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]">
            <div className="flex items-center gap-2 font-semibold text-[#111318] dark:text-[#f3f4f6]">
              <PiggyBank className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Reducir ahorro de {formatPeriodLong(selectedPeriod)}
            </div>
            <p className="mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Ya tenés{" "}
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(deficitInfo.maxReducibleMonthSavings, cur)}
              </strong>{" "}
              separados este mes. En lugar de tocar ahorros previos, bajamos este monto y liberamos la reserva objetivo del mes.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]">
              <div className="flex items-center gap-2 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                Rescatar de ahorros acumulados
              </div>
              <p className="mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                Descuenta de tus ahorros y suma un ingreso de rescate en{" "}
                {formatPeriodLong(selectedPeriod)} sin alterar tu ingreso base de Sueldo y Honorarios en Análisis.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Origen del rescate
              </label>
              <select
                value={rescueSource}
                onChange={(e) => handleSourceChange(e.target.value)}
                aria-label="Origen del rescate"
                className={inputClass}
              >
                {deficitInfo.freeSavingsAvailableInDisplay > 0 && (
                  <option value="FREE">
                    Ahorro libre sin asignar (
                    {formatMoney(deficitInfo.freeSavingsAvailableInDisplay, cur)})
                  </option>
                )}
                {deficitInfo.fundedGoals.map(({ goal, availableInDisplayCurrency }) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.nombre} ({formatMoney(goal.monto_asignado, goal.moneda)}
                    {goal.moneda !== cur
                      ? ` · ≈ ${formatMoney(availableInDisplayCurrency, cur)}`
                      : ""}
                    )
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              {mode === "REDUCE_MONTH_SAVINGS"
                ? `Monto a reducir (${cur})`
                : `Monto a rescatar (${cur})`}
            </label>
            <button
              type="button"
              onClick={() => {
                const full = roundForCur(
                  Math.min(deficitInfo.deficitAmount, maxForCurrentMode),
                  cur
                );
                setAmountInput(full > 0 ? String(full) : "");
              }}
              className="text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
            >
              Máximo sugerido:{" "}
              {formatMoney(
                roundForCur(Math.min(deficitInfo.deficitAmount, maxForCurrentMode), cur),
                cur
              )}
            </button>
          </div>
          <input
            type="number"
            min={cur === "USD" ? "0.01" : "1"}
            step="any"
            required
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            aria-label="Monto a compensar"
            className={`${inputClass} font-mono-num text-sm font-bold`}
          />
          {exceedsMax && (
            <p className="mt-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
              No puede superar el disponible de esta fuente (
              {formatMoney(maxForCurrentMode, cur)}).
            </p>
          )}
        </div>

        {mode === "REDUCE_MONTH_SAVINGS" &&
          goalReleaseExcessDisplay > 0 &&
          deficitInfo.fundedGoals.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 dark:border-amber-800/60 dark:bg-amber-950/25">
              <label className="mb-1 block text-[11px] font-semibold text-amber-950 dark:text-amber-200">
                También descontar de una cajita de Ahorros (opcional)
              </label>
              <p className="mb-2 text-[11px] text-amber-900/80 dark:text-amber-300/80">
                Como ya habías repartido tu ahorro en objetivos, quedan{" "}
                <strong className="font-mono-num">
                  {formatMoney(goalReleaseExcessDisplay, cur)}
                </strong>{" "}
                por liberar para que tus cajitas coincidan con tu patrimonio real.
              </p>
              <select
                value={releaseGoalId}
                onChange={(e) => setReleaseGoalId(e.target.value)}
                aria-label="Cajita para liberar excedente"
                className={inputClass}
              >
                <option value="">Solo ajustar el ahorro del mes</option>
                {deficitInfo.fundedGoals.map(({ goal }) => (
                  <option key={goal.id} value={goal.id}>
                    Liberar de {goal.nombre} ({formatMoney(goal.monto_asignado, goal.moneda)})
                  </option>
                ))}
              </select>
            </div>
          )}

        {validAmount > 0 && !exceedsMax && (
          <div className="space-y-1.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#2a3446] dark:bg-[#171d29]">
            {mode === "REDUCE_MONTH_SAVINGS" && (
              <div className="flex items-center justify-between text-[#49505b] dark:text-[#d1d5db]">
                <span>Ahorro de {formatPeriodLong(selectedPeriod)}</span>
                <span className="font-mono-num inline-flex items-center gap-1.5 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(deficitInfo.maxReducibleMonthSavings, cur)}
                  <ArrowRight className="h-3 w-3 text-[#747b88]" />
                  {formatMoney(projectedMonthSavings, cur)}
                </span>
              </div>
            )}
            {mode === "RESCUE_FROM_SAVINGS" && (
              <div className="flex items-center justify-between text-[#49505b] dark:text-[#d1d5db]">
                <span>Patrimonio en Ahorros</span>
                <span className="font-mono-num inline-flex items-center gap-1.5 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(
                    cur === "USD"
                      ? savingsSummary.patrimonioAhorradoUsd
                      : savingsSummary.patrimonioAhorradoArs,
                    cur
                  )}
                  <ArrowRight className="h-3 w-3 text-[#747b88]" />
                  {formatMoney(
                    Math.max(
                      0,
                      roundForCur(
                        (cur === "USD"
                          ? savingsSummary.patrimonioAhorradoUsd
                          : savingsSummary.patrimonioAhorradoArs) - validAmount,
                        cur
                      )
                    ),
                    cur
                  )}
                </span>
              </div>
            )}
            <div className="flex items-center justify-between text-[#49505b] dark:text-[#d1d5db]">
              <span>Plata libre del mes</span>
              <span className="font-mono-num inline-flex items-center gap-1.5 font-bold">
                <span className="text-rose-600 dark:text-rose-400">
                  {formatMoney(-deficitInfo.deficitAmount, cur)}
                </span>
                <ArrowRight className="h-3 w-3 text-[#747b88]" />
                <span
                  className={
                    projectedBalance >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }
                >
                  {formatMoney(projectedBalance, cur)}
                </span>
              </span>
            </div>
            {cur === "ARS" && currentFxRate > 0 && (
              <p className="font-mono-num text-right text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                ≈{" "}
                {formatMoney(
                  convertAmount(validAmount, "ARS", "USD", currentFxRate),
                  "USD"
                )}
              </p>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full rounded-xl bg-[#111318] py-2.5 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          {submitting
            ? "Aplicando ajuste..."
            : mode === "REDUCE_MONTH_SAVINGS"
              ? `Reducir ahorro en ${formatMoney(validAmount, cur)}`
              : `Rescatar ${formatMoney(validAmount, cur)} de ahorros`}
        </button>
      </form>
    </Modal>
  );
}
