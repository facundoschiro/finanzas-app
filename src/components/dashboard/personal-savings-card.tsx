"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  Car,
  CheckCircle2,
  Hammer,
  Home,
  Landmark,
  Monitor,
  PiggyBank,
  Plane,
  ShieldCheck,
  Sofa,
  Sparkles,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  ProgressBar,
} from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { formatMoney } from "@/lib/utils";

export const GOAL_ICON_OPTIONS = [
  { id: "piggy-bank", label: "Alcancía" },
  { id: "landmark", label: "Largo plazo" },
  { id: "car", label: "Auto / Movilidad" },
  { id: "monitor", label: "PC / Tecnología" },
  { id: "plane", label: "Viaje" },
  { id: "shield-check", label: "Emergencia" },
  { id: "home", label: "Hogar" },
  { id: "sparkles", label: "Proyecto" },
] as const;

export const GOAL_COLOR_OPTIONS = [
  "#10b981",
  "#6366f1",
  "#0ea5e9",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
];

export function SavingsGoalIcon({
  icon,
  className = "h-4 w-4",
  color,
}: {
  icon: string;
  className?: string;
  color?: string;
}) {
  const style = color ? { color } : undefined;
  switch (icon) {
    case "landmark":
      return <Landmark className={className} style={style} />;
    case "car":
      return <Car className={className} style={style} />;
    case "monitor":
      return <Monitor className={className} style={style} />;
    case "plane":
      return <Plane className={className} style={style} />;
    case "shield-check":
      return <ShieldCheck className={className} style={style} />;
    case "home":
      return <Home className={className} style={style} />;
    case "sofa":
      return <Sofa className={className} style={style} />;
    case "hammer":
      return <Hammer className={className} style={style} />;
    case "sparkles":
      return <Sparkles className={className} style={style} />;
    default:
      return <PiggyBank className={className} style={style} />;
  }
}

export function PersonalSavingsCard() {
  const {
    activeWorkspace,
    displayCurrency,
    savingsSummary,
    setActiveNavTab,
    distributeSavingsByPercentages,
  } = useFinance();

  const [distFeedback, setDistFeedback] = useState<string | null>(null);

  if (activeWorkspace.tipo !== "PERSONAL") {
    return null;
  }

  const isUsdPrimary = displayCurrency === "USD";
  const primaryTotal = isUsdPrimary
    ? formatMoney(savingsSummary.patrimonioAhorradoUsd, "USD")
    : formatMoney(savingsSummary.patrimonioAhorradoArs, "ARS");
  const secondaryTotal = isUsdPrimary
    ? formatMoney(savingsSummary.patrimonioAhorradoArs, "ARS")
    : formatMoney(savingsSummary.patrimonioAhorradoUsd, "USD");

  const assignedDisplay = isUsdPrimary
    ? formatMoney(savingsSummary.totalAsignadoUsd, "USD")
    : formatMoney(savingsSummary.totalAsignadoArs, "ARS");

  const unassignedDisplay = isUsdPrimary
    ? formatMoney(savingsSummary.libreSinAsignarUsd, "USD")
    : formatMoney(savingsSummary.libreSinAsignarArs, "ARS");

  const activeGoals = savingsSummary.goalsWithMetrics.filter(
    (item) => !item.goal.completada
  );
  const previewGoals = (
    activeGoals.length > 0 ? activeGoals : savingsSummary.goalsWithMetrics
  ).slice(0, 4);

  const canQuickDistribute =
    savingsSummary.libreSinAsignarUsd > 0.5 &&
    savingsSummary.porcentajeTotalAsignado > 0;

  const handleQuickDistribute = async () => {
    if (!canQuickDistribute) return;
    const slices = await distributeSavingsByPercentages(
      savingsSummary.libreSinAsignarUsd,
      "USD"
    );
    if (slices.length > 0) {
      const detail = slices
        .map(
          (s) =>
            `${s.goalName}: +${formatMoney(s.deltaInGoalCurrency, s.goalCurrency)}`
        )
        .join(" · ");
      setDistFeedback(`Ahorro libre repartido (${detail}).`);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <PiggyBank className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Mis Ahorros y Objetivos
            </h3>
            <Badge variant="indigo">
              Meta {activeWorkspace.pct_ahorro}% mensual
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
            Tu ahorro histórico separado por metas (largo plazo, auto, PC, viajes)
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveNavTab("savings")}
          className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
        >
          Gestionar objetivos <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#1f2735]/15 bg-[#111318] p-3.5 text-white dark:border-[#2a3446] dark:bg-[#171d29]">
            <span className="text-xs font-medium text-slate-300">
              Ahorro disponible
            </span>
            <p className="font-mono-num mt-1 text-xl font-bold">{primaryTotal}</p>
            <p className="font-mono-num mt-0.5 text-xs text-emerald-400">
              ≈ {secondaryTotal}
            </p>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
            <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
              Asignado a objetivos
            </span>
            <p className="font-mono-num mt-1 text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
              {assignedDisplay}
            </p>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              {activeGoals.length} metas activas · {savingsSummary.porcentajeTotalAsignado}% repartido
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/35">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  Libre sin asignar
                </span>
                <p className="font-mono-num mt-1 text-lg font-bold text-emerald-900 dark:text-emerald-200">
                  {unassignedDisplay}
                </p>
                <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                  {canQuickDistribute
                    ? "Listo para repartir en cajitas"
                    : "Todo el saldo asignado"}
                </p>
              </div>
              {canQuickDistribute && (
                <button
                  type="button"
                  onClick={handleQuickDistribute}
                  className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
                >
                  Repartir según %
                </button>
              )}
            </div>
          </div>
        </div>

        {distFeedback && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{distFeedback}</span>
          </div>
        )}

        {previewGoals.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#e2dfd6] p-4 text-center text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
            Todavía no creaste objetivos personales. Entrá a{" "}
            <button
              type="button"
              onClick={() => setActiveNavTab("savings")}
              className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
            >
              Ahorros
            </button>{" "}
            para armar tus cajitas y porcentajes.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {previewGoals.map(({ goal, pctProgreso }) => {
              const hasTarget =
                pctProgreso !== null &&
                goal.monto_objetivo !== null &&
                goal.monto_objetivo > 0;
              return (
                <div
                  key={goal.id}
                  className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <SavingsGoalIcon
                        icon={goal.icono}
                        color={goal.color}
                        className="h-4 w-4 shrink-0"
                      />
                      <span className="truncate text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {goal.nombre}
                      </span>
                      {(goal.porcentaje_asignacion ?? 0) > 0 && (
                        <Badge variant="default">
                          {goal.porcentaje_asignacion}%
                        </Badge>
                      )}
                    </div>
                    <Badge
                      variant={
                        pctProgreso === null
                          ? "indigo"
                          : pctProgreso >= 100
                            ? "success"
                            : "default"
                      }
                    >
                      {pctProgreso === null ? "Largo plazo" : `${pctProgreso}%`}
                    </Badge>
                  </div>

                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {formatMoney(goal.monto_asignado, goal.moneda)}
                    </span>
                    <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {hasTarget
                        ? `de ${formatMoney(goal.monto_objetivo!, goal.moneda)}`
                        : "Sin techo"}
                    </span>
                  </div>

                  {hasTarget && (
                    <div className="mt-2">
                      <ProgressBar
                        value={goal.monto_asignado}
                        max={goal.monto_objetivo!}
                        colorClass={
                          pctProgreso! >= 100
                            ? "bg-emerald-500"
                            : "bg-indigo-600 dark:bg-indigo-400"
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
