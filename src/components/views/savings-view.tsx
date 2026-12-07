"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  Pencil,
  PiggyBank,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import {
  GOAL_COLOR_OPTIONS,
  GOAL_ICON_OPTIONS,
  SavingsGoalIcon,
} from "@/components/dashboard/personal-savings-card";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  ConfirmDeleteModal,
  Modal,
  ProgressBar,
} from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import {
  calculateProportionalDistribution,
  convertGoalCurrency,
} from "@/lib/finance/savings";
import { formatDualMoney, formatMoney } from "@/lib/utils";
import type { Currency, SavingsGoal, SavingsGoalType } from "@/types/finance";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

export function SavingsView() {
  const {
    activeWorkspace,
    displayCurrency,
    currentFxRate,
    savingsSummary,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    allocateToSavingsGoal,
    withdrawFromSavingsGoal,
    transferBetweenSavingsGoals,
    distributeSavingsByPercentages,
    allocateSavingsManually,
  } = useFinance();

  const [feedback, setFeedback] = useState<string | null>(null);
  const [customAddId, setCustomAddId] = useState<string | null>(null);
  const [customAddAmount, setCustomAddAmount] = useState("");
  const [goalToDelete, setGoalToDelete] = useState<SavingsGoal | null>(null);
  const [deletingGoal, setDeletingGoal] = useState(false);

  // Modal Asignación Manual de Ahorro Libre
  const [manualAllocOpen, setManualAllocOpen] = useState(false);
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>({});

  // Modal Crear / Editar objetivo
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<SavingsGoalType>("OBJETIVO_FIJO");
  const [formCurrency, setFormCurrency] = useState<Currency>("USD");
  const [formTarget, setFormTarget] = useState("");
  const [formPct, setFormPct] = useState("10");
  const [formInitialAssigned, setFormInitialAssigned] = useState("0");
  const [formIcon, setFormIcon] = useState("piggy-bank");
  const [formColor, setFormColor] = useState("#10b981");

  // Modal Usar / Retirar de objetivo
  const [withdrawGoal, setWithdrawGoal] = useState<SavingsGoal | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawMode, setWithdrawMode] = useState<"USE" | "RELEASE">("USE");
  const [withdrawComplete, setWithdrawComplete] = useState(false);

  // Modal Mover entre cajitas
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [fromGoalId, setFromGoalId] = useState("");
  const [toGoalId, setToGoalId] = useState("");
  const [transferAmount, setTransferAmount] = useState("");

  const activeGoals = useMemo(
    () =>
      savingsSummary.goalsWithMetrics.filter((item) => !item.goal.completada),
    [savingsSummary.goalsWithMetrics]
  );

  const isUsdPrimary = displayCurrency === "USD";
  const formatPrimarySecondary = (usdVal: number, arsVal: number) =>
    isUsdPrimary
      ? {
          primary: formatMoney(usdVal, "USD"),
          secondary: `≈ ${formatMoney(arsVal, "ARS")}`,
        }
      : {
          primary: formatMoney(arsVal, "ARS"),
          secondary: `≈ ${formatMoney(usdVal, "USD")}`,
        };

  const heroAvailable = formatPrimarySecondary(
    savingsSummary.patrimonioAhorradoUsd,
    savingsSummary.patrimonioAhorradoArs
  );
  const heroAssigned = formatPrimarySecondary(
    savingsSummary.totalAsignadoUsd,
    savingsSummary.totalAsignadoArs
  );
  const heroUnassigned = formatPrimarySecondary(
    savingsSummary.libreSinAsignarUsd,
    savingsSummary.libreSinAsignarArs
  );
  const monthlyAvgDisplay = isUsdPrimary
    ? formatMoney(savingsSummary.promedioAhorroMensualUsd, "USD")
    : formatMoney(
        Math.round(savingsSummary.promedioAhorroMensualUsd * currentFxRate),
        "ARS"
      );

  const canDistribute =
    savingsSummary.libreSinAsignarUsd > 0.5 &&
    savingsSummary.porcentajeTotalAsignado > 0;
  const hasFreeSavings =
    savingsSummary.libreSinAsignarUsd > 0.5 && activeGoals.length > 0;

  const manualRows = useMemo(
    () =>
      activeGoals.map(({ goal }) => {
        const rawNum = Number(manualAmounts[goal.id] ?? "");
        const validAmt =
          Number.isFinite(rawNum) && rawNum > 0
            ? goal.moneda === "USD"
              ? Number(rawNum.toFixed(2))
              : Math.round(rawNum)
            : 0;
        const usdVal = convertGoalCurrency(
          validAmt,
          goal.moneda,
          "USD",
          currentFxRate
        );
        const arsVal = convertGoalCurrency(
          validAmt,
          goal.moneda,
          "ARS",
          currentFxRate
        );
        return { goal, validAmt, usdVal, arsVal };
      }),
    [activeGoals, manualAmounts, currentFxRate]
  );

  const totalManualUsd = Number(
    manualRows.reduce((acc, r) => acc + r.usdVal, 0).toFixed(2)
  );
  const totalManualArs = Math.round(
    manualRows.reduce((acc, r) => acc + r.arsVal, 0)
  );
  const remainingManualUsd = Number(
    (savingsSummary.libreSinAsignarUsd - totalManualUsd).toFixed(2)
  );
  const remainingManualArs = Math.round(
    savingsSummary.libreSinAsignarArs - totalManualArs
  );
  const isManualOverLimit = remainingManualUsd < -0.05;

  const openManualAllocModal = () => {
    setManualAmounts({});
    setManualAllocOpen(true);
  };

  const handleFillAllForGoal = (goal: SavingsGoal) => {
    const allArsGoals =
      activeGoals.length > 0 && activeGoals.every((g) => g.goal.moneda === "ARS");
    if (allArsGoals && goal.moneda === "ARS") {
      const otherArs = manualRows
        .filter((r) => r.goal.id !== goal.id)
        .reduce((acc, r) => acc + r.arsVal, 0);
      const remArs = Math.max(0, Math.round(savingsSummary.libreSinAsignarArs - otherArs));
      setManualAmounts((prev) => ({
        ...prev,
        [goal.id]: remArs > 0 ? String(remArs) : "",
      }));
      return;
    }

    const otherUsd = Number(
      manualRows
        .filter((r) => r.goal.id !== goal.id)
        .reduce((acc, r) => acc + r.usdVal, 0)
        .toFixed(2)
    );
    const remUsd = Math.max(
      0,
      Number((savingsSummary.libreSinAsignarUsd - otherUsd).toFixed(2))
    );
    const fillVal = convertGoalCurrency(remUsd, "USD", goal.moneda, currentFxRate);
    setManualAmounts((prev) => ({
      ...prev,
      [goal.id]: fillVal > 0 ? String(fillVal) : "",
    }));
  };

  const handleConfirmManualAlloc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isManualOverLimit || totalManualUsd <= 0) return;
    const positiveRows = manualRows.filter((r) => r.validAmt > 0);
    if (positiveRows.length === 0) return;

    await allocateSavingsManually(
      positiveRows.map((r) => ({
        goalId: r.goal.id,
        amountInGoalCurrency: r.validAmt,
      }))
    );

    setManualAllocOpen(false);
    setManualAmounts({});
    setFeedback(
      `Asignación manual aplicada: ${positiveRows
        .map((r) => `${r.goal.nombre} (+${formatMoney(r.validAmt, r.goal.moneda)})`)
        .join(" · ")}`
    );
  };

  const customGoalObj = savingsSummary.goalsWithMetrics.find(
    (m) => m.goal.id === customAddId
  )?.goal;
  const parsedCustomNum = Number(customAddAmount);
  const customExceedsFree =
    Boolean(customGoalObj) &&
    Number.isFinite(parsedCustomNum) &&
    parsedCustomNum > 0 &&
    convertGoalCurrency(parsedCustomNum, customGoalObj!.moneda, "USD", currentFxRate) >
      Math.max(0, savingsSummary.libreSinAsignarUsd) + 0.05;

  const pctDiff = Number((100 - savingsSummary.porcentajeTotalAsignado).toFixed(1));

  const openCreateModal = () => {
    setEditingGoal(null);
    setFormName("");
    setFormType("OBJETIVO_FIJO");
    setFormCurrency(activeWorkspace.tipo === "SHARED" ? "ARS" : "USD");
    setFormTarget("");
    const suggestedPct = Math.max(
      0,
      Math.min(100, Math.round(100 - savingsSummary.porcentajeTotalAsignado))
    );
    setFormPct(String(suggestedPct));
    setFormInitialAssigned("0");
    setFormIcon("piggy-bank");
    setFormColor(
      GOAL_COLOR_OPTIONS[
        savingsSummary.goalsWithMetrics.length % GOAL_COLOR_OPTIONS.length
      ]
    );
    setGoalModalOpen(true);
  };

  const openEditModal = (goal: SavingsGoal) => {
    setEditingGoal(goal);
    setFormName(goal.nombre);
    setFormType(goal.tipo_meta ?? "OBJETIVO_FIJO");
    setFormCurrency(goal.moneda);
    setFormTarget(goal.monto_objetivo ? String(goal.monto_objetivo) : "");
    setFormPct(String(goal.porcentaje_asignacion ?? 0));
    setFormInitialAssigned(String(goal.monto_asignado));
    setFormIcon(goal.icono || "piggy-bank");
    setFormColor(goal.color || "#10b981");
    setGoalModalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    const parsedTarget =
      formType === "OBJETIVO_FIJO" ? Number(formTarget) : null;
    if (
      formType === "OBJETIVO_FIJO" &&
      (!Number.isFinite(parsedTarget) || (parsedTarget ?? 0) <= 0)
    ) {
      return;
    }
    const parsedPct = Math.max(0, Math.min(100, Number(formPct) || 0));

    if (editingGoal) {
      await updateSavingsGoal(editingGoal.id, {
        nombre: formName.trim(),
        tipo_meta: formType,
        monto_objetivo: parsedTarget,
        moneda: formCurrency,
        porcentaje_asignacion: parsedPct,
        icono: formIcon,
        color: formColor,
      });
      setFeedback(`Objetivo "${formName.trim()}" actualizado.`);
    } else {
      const initialAssigned = Math.max(0, Number(formInitialAssigned) || 0);
      await addSavingsGoal({
        nombre: formName.trim(),
        tipo_meta: formType,
        monto_objetivo: parsedTarget,
        monto_asignado: initialAssigned,
        moneda: formCurrency,
        porcentaje_asignacion: parsedPct,
        icono: formIcon,
        color: formColor,
      });
      setFeedback(`Objetivo "${formName.trim()}" creado.`);
    }
    setGoalModalOpen(false);
  };

  const handleDistributeFree = async () => {
    if (!canDistribute) return;
    const weighted = activeGoals.filter(
      (g) => (g.goal.porcentaje_asignacion ?? 0) > 0
    );
    const allArs =
      weighted.length > 0 && weighted.every((g) => g.goal.moneda === "ARS");
    const slices = allArs
      ? await distributeSavingsByPercentages(
          savingsSummary.libreSinAsignarArs,
          "ARS"
        )
      : await distributeSavingsByPercentages(
          savingsSummary.libreSinAsignarUsd,
          "USD"
        );

    if (slices.length > 0) {
      const summaryText = slices
        .map(
          (s) =>
            `${s.goalName} (+${formatMoney(s.deltaInGoalCurrency, s.goalCurrency)})`
        )
        .join(" · ");
      setFeedback(`Ahorro libre distribuido: ${summaryText}`);
    }
  };

  const handleCustomAdd = async (goalId: string) => {
    const val = Number(customAddAmount);
    if (!Number.isFinite(val) || val <= 0) return;
    await allocateToSavingsGoal(goalId, val);
    setCustomAddId(null);
    setCustomAddAmount("");
    setFeedback("Aporte sumado a la cajita.");
  };

  const openWithdrawModal = (goal: SavingsGoal) => {
    setWithdrawGoal(goal);
    setWithdrawAmount(String(goal.monto_asignado));
    setWithdrawMode("USE");
    setWithdrawComplete(false);
  };

  const handleConfirmWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawGoal) return;
    const val = Number(withdrawAmount);
    if (!Number.isFinite(val) || val <= 0) return;
    await withdrawFromSavingsGoal(
      withdrawGoal.id,
      val,
      withdrawMode,
      withdrawComplete
    );
    setFeedback(
      withdrawMode === "USE"
        ? `Registraste el uso de ${formatMoney(Math.min(val, withdrawGoal.monto_asignado), withdrawGoal.moneda)} de "${withdrawGoal.nombre}".`
        : `Devolviste ${formatMoney(Math.min(val, withdrawGoal.monto_asignado), withdrawGoal.moneda)} de "${withdrawGoal.nombre}" al ahorro libre.`
    );
    setWithdrawGoal(null);
  };

  const openTransferModal = () => {
    const list = savingsSummary.goalsWithMetrics.map((m) => m.goal);
    if (list.length < 2) return;
    const funded = list.find((g) => g.monto_asignado > 0) ?? list[0];
    const target = list.find((g) => g.id !== funded.id) ?? list[1];
    setFromGoalId(funded.id);
    setToGoalId(target.id);
    setTransferAmount("");
    setTransferModalOpen(true);
  };

  const fromGoalObj = savingsSummary.goalsWithMetrics.find(
    (m) => m.goal.id === fromGoalId
  )?.goal;
  const toGoalObj = savingsSummary.goalsWithMetrics.find(
    (m) => m.goal.id === toGoalId
  )?.goal;
  const parsedTransferNum = Number(transferAmount);
  const transferPreviewConverted =
    fromGoalObj &&
    toGoalObj &&
    fromGoalObj.moneda !== toGoalObj.moneda &&
    Number.isFinite(parsedTransferNum) &&
    parsedTransferNum > 0
      ? convertGoalCurrency(
          parsedTransferNum,
          fromGoalObj.moneda,
          toGoalObj.moneda,
          currentFxRate
        )
      : null;

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !fromGoalId ||
      !toGoalId ||
      fromGoalId === toGoalId ||
      !Number.isFinite(parsedTransferNum) ||
      parsedTransferNum <= 0
    ) {
      return;
    }
    await transferBetweenSavingsGoals(fromGoalId, toGoalId, parsedTransferNum);
    setFeedback("Saldo reasignado entre cajitas.");
    setTransferModalOpen(false);
  };

  // Preview de reparto para libre actual
  const freeDistributionPreview = useMemo(() => {
    if (!canDistribute) return [];
    const weighted = activeGoals.filter(
      (g) => (g.goal.porcentaje_asignacion ?? 0) > 0
    );
    const allArs =
      weighted.length > 0 && weighted.every((g) => g.goal.moneda === "ARS");
    return calculateProportionalDistribution({
      amount: allArs
        ? savingsSummary.libreSinAsignarArs
        : savingsSummary.libreSinAsignarUsd,
      currency: allArs ? "ARS" : "USD",
      goals: savingsSummary.goalsWithMetrics.map((m) => m.goal),
      fxRate: currentFxRate,
    });
  }, [canDistribute, activeGoals, savingsSummary, currentFxRate]);

  return (
    <div className="space-y-6">
      {/* CABECERA + RESUMEN PATRIMONIAL */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
        <Card className="col-span-2 border-[#1f2735]/20 bg-[#111318] text-white md:col-span-1 dark:border-[#2a3446] dark:bg-[#171d29]">
          <CardContent className="flex h-full flex-col justify-between p-4 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-300">
                  {activeWorkspace.tipo === "SHARED"
                    ? "Pozo acumulado disponible"
                    : "Ahorro acumulado disponible"}
                </span>
                <Wallet className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="font-mono-num mt-2 text-2xl font-bold tracking-tight">
                {heroAvailable.primary}
              </p>
              <p className="font-mono-num mt-0.5 text-xs text-emerald-400">
                {heroAvailable.secondary}
              </p>
            </div>
            <p className="mt-3 border-t border-white/10 pt-2.5 text-[11px] text-slate-300">
              Histórico ahorrado:{" "}
              <strong className="font-mono-num text-white">
                {formatMoney(savingsSummary.ahorroHistoricoUsd, "USD")}
              </strong>
              {savingsSummary.totalUsadoUsd > 0 && (
                <>
                  {" "}
                  · Ya usado en metas:{" "}
                  <strong className="font-mono-num text-amber-300">
                    {formatMoney(savingsSummary.totalUsadoUsd, "USD")}
                  </strong>
                </>
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex h-full flex-col justify-between p-3.5 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
                  Asignado en cajitas
                </span>
                <PiggyBank className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              </div>
              <p className="font-mono-num mt-1.5 text-lg font-bold text-[#111318] sm:mt-2 sm:text-2xl dark:text-[#f3f4f6]">
                {heroAssigned.primary}
              </p>
              <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
                {heroAssigned.secondary}
              </p>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1 border-t border-[#e2dfd6] pt-2 text-[10px] text-[#747b88] sm:mt-3 sm:pt-2.5 sm:text-[11px] dark:border-[#1f2735] dark:text-[#9ca3af]">
              <span>{activeGoals.length} objetivos</span>
              <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                {monthlyAvgDisplay}/mes
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/70 dark:bg-emerald-950/25">
          <CardContent className="flex h-full flex-col justify-between p-3.5 sm:p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-emerald-900 sm:text-xs dark:text-emerald-300">
                  Libre sin asignar
                </span>
                <Sparkles className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="font-mono-num mt-1.5 text-lg font-bold text-emerald-950 sm:mt-2 sm:text-2xl dark:text-emerald-100">
                {heroUnassigned.primary}
              </p>
              <p className="font-mono-num mt-0.5 text-[11px] text-emerald-700 sm:text-xs dark:text-emerald-400">
                {heroUnassigned.secondary}
              </p>
            </div>

            {hasFreeSavings ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {canDistribute && (
                  <button
                    type="button"
                    onClick={handleDistributeFree}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Distribuir según mis %
                  </button>
                )}
                <button
                  type="button"
                  onClick={openManualAllocModal}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    canDistribute
                      ? "border-emerald-300 bg-white text-emerald-900 hover:bg-emerald-100/70 dark:border-emerald-700 dark:bg-[#11161f] dark:text-emerald-200 dark:hover:bg-emerald-950"
                      : "w-full border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Asignar a mano
                </button>
              </div>
            ) : (
              <p className="mt-3 border-t border-emerald-200/70 pt-2.5 text-[11px] text-emerald-800 dark:border-emerald-800/50 dark:text-emerald-300">
                {activeGoals.length === 0
                  ? "Creá un objetivo abajo para asignar este ahorro."
                  : "Todo tu ahorro disponible ya está asignado."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/45 dark:text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[11px] underline"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* REGLA DE REPARTO PORCENTUAL DEL AHORRO MENSUAL */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <TrendingUp className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Reparto de tu ahorro mensual — {activeWorkspace.pct_ahorro}% del ingreso
              </h2>
              <Badge
                variant={
                  Math.abs(pctDiff) < 0.1
                    ? "success"
                    : pctDiff > 0
                      ? "warning"
                      : "danger"
                }
              >
                {Math.abs(pctDiff) < 0.1
                  ? "100% asignado"
                  : pctDiff > 0
                    ? `Falta asignar ${pctDiff}%`
                    : `Excede 100% (+${Math.abs(pctDiff)}%)`}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Meta este mes:{" "}
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {isUsdPrimary
                  ? formatMoney(savingsSummary.ahorroObjetivoMesUsd, "USD")
                  : formatMoney(savingsSummary.ahorroObjetivoMesArs, "ARS")}
              </strong>{" "}
              · Llevás guardado:{" "}
              <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                {isUsdPrimary
                  ? formatMoney(savingsSummary.ahorroMesActualUsd, "USD")
                  : formatMoney(savingsSummary.ahorroMesActualArs, "ARS")}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {savingsSummary.goalsWithMetrics.length >= 2 && (
              <button
                type="button"
                onClick={openTransferModal}
                className="flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2 text-xs font-semibold text-[#111318] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:hover:bg-[#1f2735]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Mover entre cajitas
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5" /> Nuevo objetivo
            </button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* Barra apilada horizontal */}
          <div className="h-4 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#1f2735]">
            <div className="flex h-full w-full">
              {activeGoals
                .filter((item) => (item.goal.porcentaje_asignacion ?? 0) > 0)
                .map(({ goal }) => {
                  const pct = goal.porcentaje_asignacion ?? 0;
                  const width =
                    savingsSummary.porcentajeTotalAsignado > 100
                      ? (pct / savingsSummary.porcentajeTotalAsignado) * 100
                      : pct;
                  return (
                    <div
                      key={goal.id}
                      style={{
                        width: `${width}%`,
                        backgroundColor: goal.color || "#10b981",
                      }}
                      title={`${goal.nombre}: ${pct}%`}
                      className="h-full border-r border-white/40 transition-all last:border-r-0 dark:border-[#0a0d12]/60"
                    />
                  );
                })}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {activeGoals.map(({ goal, aporteMensualEstimado }) => (
              <div
                key={goal.id}
                className="flex items-center gap-1.5 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1 text-xs dark:border-[#1f2735] dark:bg-[#171d29]"
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: goal.color || "#10b981" }}
                />
                <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {goal.nombre}
                </span>
                <span className="font-mono-num font-bold text-indigo-700 dark:text-indigo-300">
                  {goal.porcentaje_asignacion ?? 0}%
                </span>
                {aporteMensualEstimado > 0 && (
                  <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    (~{formatMoney(aporteMensualEstimado, goal.moneda)}/mes)
                  </span>
                )}
              </div>
            ))}
          </div>

          {freeDistributionPreview.length > 0 && (
            <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
              Si apretás <strong>Distribuir según mis %</strong>, tu saldo libre actual se repartirá en:{" "}
              <span className="font-mono-num font-semibold">
                {freeDistributionPreview
                  .map(
                    (s) =>
                      `${s.goalName} +${formatMoney(s.deltaInGoalCurrency, s.goalCurrency)}`
                  )
                  .join(" · ")}
              </span>
            </p>
          )}
        </CardContent>
      </Card>

      {/* GRILLA DE OBJETIVOS (CAJITAS) */}
      {savingsSummary.goalsWithMetrics.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-10 text-center">
            <PiggyBank className="h-10 w-10 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Todavía no creaste objetivos de ahorro
              </h3>
              <p className="mt-1 max-w-md text-xs text-[#747b88] dark:text-[#9ca3af]">
                Podés armar cajitas para metas concretas (auto, PC, viaje) y fondos de largo plazo sin techo (jubilación), y definir qué porcentaje de tu ahorro mensual va a cada una.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateModal}
              className="flex items-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-[#0a0d12]"
            >
              <Plus className="h-3.5 w-3.5" /> Crear mi primer objetivo
            </button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {savingsSummary.goalsWithMetrics.map(
            ({
              goal,
              pctProgreso,
              faltante,
              aporteMensualEstimado,
              mesesEstimadosRestantes,
            }) => {
              const dualAssigned = formatDualMoney(
                goal.monto_asignado,
                goal.moneda,
                currentFxRate
              );
              const quickStep = goal.moneda === "USD" ? 50 : 50000;
              const isCustomOpen = customAddId === goal.id;
              const isLongTerm = (goal.tipo_meta ?? "OBJETIVO_FIJO") === "LARGO_PLAZO";

              return (
                <Card
                  key={goal.id}
                  className={
                    goal.completada
                      ? "border-emerald-300/80 dark:border-emerald-800/70"
                      : ""
                  }
                >
                  <CardContent className="space-y-3.5 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e2dfd6] bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29]"
                        >
                          <SavingsGoalIcon
                            icon={goal.icono}
                            color={goal.color || "#10b981"}
                            className="h-4.5 w-4.5"
                          />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {goal.nombre}
                            </h3>
                            <Badge variant="default">
                              {goal.porcentaje_asignacion ?? 0}% mensual
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {goal.completada
                              ? "Objetivo cumplido"
                              : isLongTerm
                                ? "Fondo de largo plazo · Sin techo"
                                : "Meta con objetivo definido"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <Badge
                          variant={
                            goal.completada
                              ? "success"
                              : pctProgreso === null
                                ? "indigo"
                                : pctProgreso >= 100
                                  ? "success"
                                  : "default"
                          }
                        >
                          {goal.completada
                            ? "Cumplido"
                            : pctProgreso === null
                              ? "Largo plazo"
                              : `${pctProgreso}%`}
                        </Badge>
                        <button
                          type="button"
                          onClick={() => openEditModal(goal)}
                          aria-label={`Editar ${goal.nombre}`}
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setGoalToDelete(goal)}
                          aria-label={`Eliminar ${goal.nombre}`}
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <span className="font-mono-num text-xl font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {dualAssigned.primary}
                          </span>
                          <span className="font-mono-num ml-2 text-xs text-[#747b88] dark:text-[#9ca3af]">
                            {dualAssigned.secondary}
                          </span>
                        </div>

                        {goal.monto_objetivo && goal.monto_objetivo > 0 ? (
                          <span className="font-mono-num text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                            Meta: {formatMoney(goal.monto_objetivo, goal.moneda)}
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                            Acumulación continua
                          </span>
                        )}
                      </div>

                      {pctProgreso !== null && goal.monto_objetivo && (
                        <div className="mt-2.5 space-y-1.5">
                          <ProgressBar
                            value={goal.monto_asignado}
                            max={goal.monto_objetivo}
                            colorClass={
                              pctProgreso >= 100
                                ? "bg-emerald-500"
                                : "bg-indigo-600 dark:bg-indigo-400"
                            }
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            <span>
                              Falta:{" "}
                              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                                {formatMoney(faltante ?? 0, goal.moneda)}
                              </strong>
                            </span>
                            {mesesEstimadosRestantes !== null &&
                              aporteMensualEstimado > 0 && (
                                <span className="flex items-center gap-1 text-indigo-700 dark:text-indigo-300">
                                  <CalendarClock className="h-3 w-3" />A ~
                                  {formatMoney(aporteMensualEstimado, goal.moneda)}
                                  /mes llegás en ~{mesesEstimadosRestantes} mes(es)
                                </span>
                              )}
                          </div>
                        </div>
                      )}

                      {pctProgreso === null && aporteMensualEstimado > 0 && (
                        <p className="mt-2 flex items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-300">
                          <CalendarClock className="h-3 w-3" />
                          Proyección actual: +{formatMoney(aporteMensualEstimado, goal.moneda)}/mes
                        </p>
                      )}

                      {(goal.monto_usado ?? 0) > 0 && (
                        <p className="mt-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                          Ya utilizado en este objetivo:{" "}
                          <strong className="font-mono-num">
                            {formatMoney(goal.monto_usado ?? 0, goal.moneda)}
                          </strong>
                        </p>
                      )}
                    </div>

                    {/* Acciones por cajita */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => allocateToSavingsGoal(goal.id, quickStep)}
                          className="font-mono-num rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                        >
                          +{goal.moneda === "USD" ? "USD 50" : "$50k"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomAddId(isCustomOpen ? null : goal.id);
                            setCustomAddAmount("");
                          }}
                          className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#49505b] hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                        >
                          + Aportar otro monto
                        </button>
                      </div>

                      {goal.monto_asignado > 0 && (
                        <button
                          type="button"
                          onClick={() => openWithdrawModal(goal)}
                          className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-300 dark:hover:bg-amber-950"
                        >
                          Usar / Retirar
                        </button>
                      )}
                    </div>

                    {isCustomOpen && (
                      <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-2.5 dark:border-emerald-800/60 dark:bg-emerald-950/25">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            step={goal.moneda === "USD" ? "0.01" : "1"}
                            placeholder={`Monto en ${goal.moneda}`}
                            value={customAddAmount}
                            onChange={(e) => setCustomAddAmount(e.target.value)}
                            className={`${inputClass} font-mono-num`}
                          />
                          <button
                            type="button"
                            onClick={() => handleCustomAdd(goal.id)}
                            className="shrink-0 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            Sumar
                          </button>
                        </div>
                        {customExceedsFree && (
                          <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            Supera tu saldo libre ({heroUnassigned.primary}) y lo dejará negativo.
                          </p>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            }
          )}
        </div>
      )}

      {/* MODAL CREAR / EDITAR OBJETIVO */}
      <Modal
        open={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? "Editar objetivo de ahorro" : "Nuevo objetivo de ahorro"}
        subtitle={`Espacio activo: ${activeWorkspace.nombre}`}
      >
        <form onSubmit={handleSaveGoal} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Nombre del objetivo
            </label>
            <input
              type="text"
              required
              placeholder="Ej: Jubilación, Auto, PC nueva, Viaje..."
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Tipo de meta
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormType("OBJETIVO_FIJO")}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  formType === "OBJETIVO_FIJO"
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                }`}
              >
                Con monto objetivo
              </button>
              <button
                type="button"
                onClick={() => setFormType("LARGO_PLAZO")}
                className={`rounded-xl border py-2 text-xs font-semibold transition ${
                  formType === "LARGO_PLAZO"
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                }`}
              >
                Largo plazo (sin techo)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Moneda de la cajita
              </label>
              <select
                value={formCurrency}
                onChange={(e) => setFormCurrency(e.target.value as Currency)}
                className={inputClass}
              >
                <option value="USD">USD u$s</option>
                <option value="ARS">ARS $</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                % de tu ahorro mensual
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={formPct}
                onChange={(e) => setFormPct(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>
          </div>

          {formType === "OBJETIVO_FIJO" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Monto objetivo ({formCurrency})
              </label>
              <input
                type="number"
                required
                min="1"
                step={formCurrency === "USD" ? "0.01" : "1"}
                placeholder={formCurrency === "USD" ? "2000" : "1500000"}
                value={formTarget}
                onChange={(e) => setFormTarget(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>
          )}

          {!editingGoal && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Saldo inicial ya asignado ({formCurrency}, opcional)
              </label>
              <input
                type="number"
                min="0"
                step={formCurrency === "USD" ? "0.01" : "1"}
                value={formInitialAssigned}
                onChange={(e) => setFormInitialAssigned(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Ícono
            </label>
            <div className="flex flex-wrap gap-1.5">
              {GOAL_ICON_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormIcon(opt.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                    formIcon === opt.id
                      ? "border-[#111318] bg-[#111318] text-white dark:border-emerald-400 dark:bg-emerald-500 dark:text-[#0a0d12]"
                      : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                  }`}
                >
                  <SavingsGoalIcon icon={opt.id} className="h-3.5 w-3.5" />
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Color en el gráfico de reparto
            </label>
            <div className="flex gap-2">
              {GOAL_COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFormColor(c)}
                  aria-label={`Color ${c}`}
                  style={{ backgroundColor: c }}
                  className={`h-7 w-7 rounded-full border-2 transition ${
                    formColor === c
                      ? "scale-110 border-[#111318] dark:border-white"
                      : "border-transparent opacity-80"
                  }`}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-[#111318] py-2.5 text-xs font-semibold text-white hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
          >
            {editingGoal ? "Guardar cambios" : "Crear objetivo"}
          </button>
        </form>
      </Modal>

      {/* MODAL USAR / RETIRAR DE OBJETIVO */}
      <Modal
        open={Boolean(withdrawGoal)}
        onClose={() => setWithdrawGoal(null)}
        title={`Usar / Retirar de ${withdrawGoal?.nombre ?? ""}`}
        subtitle={
          withdrawGoal
            ? `Disponible en la cajita: ${formatMoney(withdrawGoal.monto_asignado, withdrawGoal.moneda)}`
            : undefined
        }
      >
        {withdrawGoal && (
          <form onSubmit={handleConfirmWithdraw} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setWithdrawMode("USE")}
                className={`rounded-xl border p-2.5 text-left text-xs transition ${
                  withdrawMode === "USE"
                    ? "border-emerald-600 bg-emerald-50 text-emerald-950 dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-100"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                }`}
              >
                <p className="font-bold">Usar en este objetivo</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  Ej. compraste la PC o pagaste el viaje (mantiene tu ahorro histórico intacto).
                </p>
              </button>
              <button
                type="button"
                onClick={() => setWithdrawMode("RELEASE")}
                className={`rounded-xl border p-2.5 text-left text-xs transition ${
                  withdrawMode === "RELEASE"
                    ? "border-indigo-600 bg-indigo-50 text-indigo-950 dark:border-indigo-500 dark:bg-indigo-950/50 dark:text-indigo-100"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                }`}
              >
                <p className="font-bold">Devolver a ahorro libre</p>
                <p className="mt-0.5 text-[11px] opacity-80">
                  Queda disponible sin asignar para repartirlo después.
                </p>
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Monto a retirar ({withdrawGoal.moneda})
              </label>
              <input
                type="number"
                required
                min="0.01"
                max={withdrawGoal.monto_asignado}
                step={withdrawGoal.moneda === "USD" ? "0.01" : "1"}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                className={`${inputClass} font-mono-num font-bold`}
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#111318] dark:text-[#f3f4f6]">
              <input
                type="checkbox"
                checked={withdrawComplete}
                onChange={(e) => setWithdrawComplete(e.target.checked)}
              />
              Marcar objetivo como cumplido
            </label>

            <button
              type="submit"
              className="w-full rounded-xl bg-amber-600 py-2.5 text-xs font-semibold text-white hover:bg-amber-700"
            >
              Confirmar operación
            </button>
          </form>
        )}
      </Modal>

      {/* MODAL MOVER ENTRE CAJITAS */}
      <Modal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        title="Mover saldo entre cajitas"
        subtitle="Reasigná dinero sin tocar tu total ahorrado"
      >
        <form onSubmit={handleConfirmTransfer} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Desde cajita
              </label>
              <select
                value={fromGoalId}
                onChange={(e) => setFromGoalId(e.target.value)}
                className={inputClass}
              >
                {savingsSummary.goalsWithMetrics.map(({ goal }) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.nombre} ({formatMoney(goal.monto_asignado, goal.moneda)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Hacia cajita
              </label>
              <select
                value={toGoalId}
                onChange={(e) => setToGoalId(e.target.value)}
                className={inputClass}
              >
                {savingsSummary.goalsWithMetrics.map(({ goal }) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.nombre} ({goal.moneda})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Monto a mover ({fromGoalObj?.moneda ?? "USD"})
            </label>
            <input
              type="number"
              required
              min="0.01"
              max={fromGoalObj?.monto_asignado ?? undefined}
              step={fromGoalObj?.moneda === "USD" ? "0.01" : "1"}
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              className={`${inputClass} font-mono-num font-bold`}
            />
            {transferPreviewConverted !== null && toGoalObj && (
              <p className="font-mono-num mt-1 text-[11px] text-indigo-700 dark:text-indigo-300">
                Se acreditarán ≈ {formatMoney(transferPreviewConverted, toGoalObj.moneda)} en &ldquo;{toGoalObj.nombre}&rdquo; (TC ${currentFxRate})
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!fromGoalId || !toGoalId || fromGoalId === toGoalId}
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            Confirmar transferencia interna
          </button>
        </form>
      </Modal>

      {/* MODAL ASIGNAR AHORRO LIBRE A MANO */}
      <Modal
        open={manualAllocOpen}
        onClose={() => setManualAllocOpen(false)}
        title="Asignar ahorro libre a mano"
        subtitle="Repartí el monto exacto que quieras hacia cada objetivo sin depender de tus porcentajes"
        maxWidthClass="sm:max-w-2xl"
      >
        <form onSubmit={handleConfirmManualAlloc} className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
              <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                Disponible libre
              </span>
              <p className="font-mono-num mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {heroUnassigned.primary}
              </p>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/60 dark:bg-indigo-950/30">
              <span className="text-[11px] font-medium text-indigo-800 dark:text-indigo-300">
                Asignando ahora
              </span>
              <p className="font-mono-num mt-0.5 text-sm font-bold text-indigo-950 dark:text-indigo-100">
                {formatPrimarySecondary(totalManualUsd, totalManualArs).primary}
              </p>
            </div>

            <div
              className={`rounded-xl border p-3 ${
                isManualOverLimit
                  ? "border-rose-300 bg-rose-50/70 dark:border-rose-800/70 dark:bg-rose-950/40"
                  : "border-emerald-200 bg-emerald-50/60 dark:border-emerald-800/60 dark:bg-emerald-950/30"
              }`}
            >
              <span
                className={`text-[11px] font-medium ${
                  isManualOverLimit
                    ? "text-rose-800 dark:text-rose-300"
                    : "text-emerald-800 dark:text-emerald-300"
                }`}
              >
                Restante libre
              </span>
              <p
                className={`font-mono-num mt-0.5 text-sm font-bold ${
                  isManualOverLimit
                    ? "text-rose-900 dark:text-rose-200"
                    : "text-emerald-900 dark:text-emerald-200"
                }`}
              >
                {
                  formatPrimarySecondary(
                    remainingManualUsd,
                    remainingManualArs
                  ).primary
                }
              </p>
            </div>
          </div>

          <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {manualRows.map(({ goal }) => (
              <div
                key={goal.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e2dfd6] bg-white dark:border-[#2a3446] dark:bg-[#11161f]">
                    <SavingsGoalIcon
                      icon={goal.icono}
                      color={goal.color || "#10b981"}
                      className="h-4 w-4"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {goal.nombre}
                    </p>
                    <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Actual: {formatMoney(goal.monto_asignado, goal.moneda)}
                      {goal.monto_objetivo && goal.monto_objetivo > 0
                        ? ` / ${formatMoney(goal.monto_objetivo, goal.moneda)}`
                        : " · Largo plazo"}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 dark:border-[#2a3446] dark:bg-[#11161f]">
                    <span className="font-mono-num text-[11px] font-semibold text-[#747b88]">
                      {goal.moneda}
                    </span>
                    <input
                      type="number"
                      min="0"
                      step={goal.moneda === "USD" ? "0.01" : "1"}
                      placeholder="0"
                      aria-label={`Monto para ${goal.nombre}`}
                      value={manualAmounts[goal.id] ?? ""}
                      onChange={(e) =>
                        setManualAmounts((prev) => ({
                          ...prev,
                          [goal.id]: e.target.value,
                        }))
                      }
                      className="font-mono-num w-24 bg-transparent text-right text-xs font-bold text-[#111318] focus:outline-none dark:text-[#f3f4f6]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => handleFillAllForGoal(goal)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                  >
                    Todo acá
                  </button>
                </div>
              </div>
            ))}
          </div>

          {isManualOverLimit && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>
                Te pasaste del saldo libre disponible por{" "}
                <strong className="font-mono-num">
                  {isUsdPrimary
                    ? formatMoney(Math.abs(remainingManualUsd), "USD")
                    : formatMoney(Math.abs(remainingManualArs), "ARS")}
                </strong>
                . Reducí algún monto para confirmar.
              </span>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setManualAmounts({})}
              className="rounded-xl border border-[#e2dfd6] bg-white px-4 py-2.5 text-xs font-semibold text-[#49505b] hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
            >
              Limpiar
            </button>
            <button
              type="submit"
              disabled={totalManualUsd <= 0 || isManualOverLimit}
              className="flex-1 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
            >
              Confirmar asignación manual
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDeleteModal
        open={Boolean(goalToDelete)}
        onClose={() => setGoalToDelete(null)}
        title="¿Eliminar objetivo de ahorro?"
        description={
          goalToDelete
            ? `Se eliminará el objetivo «${goalToDelete.nombre}». El saldo asignado volverá a quedar disponible como ahorro libre sin asignar.`
            : ""
        }
        loading={deletingGoal}
        onConfirm={async () => {
          if (!goalToDelete) return;
          setDeletingGoal(true);
          try {
            await deleteSavingsGoal(goalToDelete.id);
            setGoalToDelete(null);
          } finally {
            setDeletingGoal(false);
          }
        }}
      />
    </div>
  );
}
