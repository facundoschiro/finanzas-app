"use client";

import React, { useState } from "react";
import {
  CheckCheck,
  Home,
  PiggyBank,
  Plus,
  Users,
} from "lucide-react";
import { Badge, Card, CardContent, CardHeader, ProgressBar } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { formatMoney } from "@/lib/utils";
import type { Currency } from "@/types/finance";

export function SharedCouplePanel() {
  const {
    activeWorkspace,
    reimbursements,
    householdFund,
    state,
    settleReimbursements,
    addSavingsGoal,
    allocateToSavingsGoal,
  } = useFinance();

  const [showNewGoal, setShowNewGoal] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [goalTarget, setGoalTarget] = useState("");
  const [goalCurrency, setGoalCurrency] = useState<Currency>("ARS");

  if (activeWorkspace.tipo !== "SHARED") {
    return null;
  }

  const wsGoals = state.savingsGoals.filter(
    (g) => g.workspace_id === activeWorkspace.id
  );

  const memberNames = state.members
    .filter((m) => m.workspace_id === activeWorkspace.id)
    .map((m) => m.profile?.nombre)
    .filter(Boolean)
    .join(" y ");

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Number(goalTarget);
    if (!goalName.trim() || !Number.isFinite(targetNum) || targetNum <= 0) return;
    await addSavingsGoal({
      nombre: goalName.trim(),
      tipo_meta: "OBJETIVO_FIJO",
      monto_objetivo: targetNum,
      monto_asignado: 0,
      moneda: goalCurrency,
      porcentaje_asignacion: 0,
    });
    setGoalName("");
    setGoalTarget("");
    setShowNewGoal(false);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* BALANCE DE REINTEGROS DOBLE MODALIDAD */}
      <Card className="lg:col-span-5">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Reintegros de {memberNames || "pareja"}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Separa lo que devuelve el Pozo (100%) de los saldos entre ustedes
            </p>
          </div>
          {reimbursements.totalPendienteArs > 0 && (
            <button
              type="button"
              onClick={() => settleReimbursements()}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Saldar todo
            </button>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Modalidad 1: DESDE_POZO */}
          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                1. Reintegro desde el Pozo Común (100%)
              </span>
              <Badge variant="indigo">Pozo Común</Badge>
            </div>
            {reimbursements.reintegroDesdePozoPorMiembro.length === 0 ? (
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                No hay gastos pendientes de reintegro desde el pozo.
              </p>
            ) : (
              <div className="space-y-2">
                {reimbursements.reintegroDesdePozoPorMiembro.map((item) => (
                  <div
                    key={item.userId}
                    className="flex items-center justify-between rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]"
                  >
                    <div>
                      <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {item.nombre}
                      </span>{" "}
                      <span className="text-[#747b88] dark:text-[#9ca3af]">
                        ({item.cantidadMovimientos} mov.)
                      </span>
                    </div>
                    <span className="font-mono-num font-bold text-indigo-700 dark:text-indigo-400">
                      {formatMoney(item.montoArs, "ARS")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Modalidad 2: ENTRE_MIEMBROS */}
          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                2. Liquidación directa entre pareja
              </span>
              <Badge variant="info">Entre miembros</Badge>
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#e2dfd6] bg-white px-3 py-2.5 text-xs dark:border-[#2a3446] dark:bg-[#11161f]">
              <span className="font-medium text-[#49505b] dark:text-[#d1d5db]">
                {reimbursements.balanceEntreMiembros.detalle}
              </span>
              <span className="font-mono-num shrink-0 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(
                  reimbursements.balanceEntreMiembros.montoNetoArs,
                  "ARS"
                )}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* POZO ACUMULADO HISTÓRICO + CAJITAS (SAVINGS GOALS) */}
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Home className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Pozo acumulado histórico y cajitas de la casa
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Reserva acumulativa mes a mes para obra, emergencias y equipamiento
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewGoal(!showNewGoal)}
            className="flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
          >
            <Plus className="h-3.5 w-3.5" /> Nueva cajita
          </button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#1f2735]/15 bg-[#111318] p-3.5 text-white dark:border-[#2a3446] dark:bg-[#171d29]">
              <span className="text-xs font-medium text-slate-300">
                Pozo total acumulado
              </span>
              <p className="font-mono-num mt-1 text-xl font-bold">
                {formatMoney(householdFund.pozoAcumuladoArs, "ARS")}
              </p>
              <p className="font-mono-num mt-0.5 text-xs text-emerald-400">
                ≈ {formatMoney(householdFund.pozoAcumuladoUsd, "USD")}
              </p>
            </div>
            <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
              <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                Asignado a cajitas
              </span>
              <p className="font-mono-num mt-1 text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(householdFund.totalAsignadoCajitasArs, "ARS")}
              </p>
              <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
                {wsGoals.length} metas activas
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/35">
              <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                Libre sin asignar
              </span>
              <p className="font-mono-num mt-1 text-lg font-bold text-emerald-900 dark:text-emerald-200">
                {formatMoney(householdFund.disponibleSinAsignarArs, "ARS")}
              </p>
              <p className="mt-0.5 text-xs text-emerald-700 dark:text-emerald-400">
                Disponible para asignar
              </p>
            </div>
          </div>

          {showNewGoal && (
            <form
              onSubmit={handleCreateGoal}
              className="grid grid-cols-1 gap-2 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 sm:grid-cols-4 dark:border-emerald-800/70 dark:bg-emerald-950/25"
            >
              <input
                type="text"
                required
                placeholder="Nombre (ej: Aire acondicionado)"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-2 text-xs sm:col-span-2 dark:border-[#2a3446] dark:bg-[#11161f]"
              />
              <input
                type="number"
                required
                min="1"
                placeholder="Objetivo"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                className="font-mono-num rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]"
              />
              <div className="flex gap-1.5">
                <select
                  value={goalCurrency}
                  onChange={(e) => setGoalCurrency(e.target.value as Currency)}
                  className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-2 text-xs font-semibold dark:border-[#2a3446] dark:bg-[#11161f]"
                >
                  <option value="ARS">ARS</option>
                  <option value="USD">USD</option>
                </select>
                <button
                  type="submit"
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Crear
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2.5">
            {wsGoals.map((goal) => {
              const hasTarget =
                goal.monto_objetivo !== null && goal.monto_objetivo > 0;
              const pct = hasTarget
                ? Math.min(
                    100,
                    Math.round((goal.monto_asignado / goal.monto_objetivo!) * 100)
                  )
                : null;
              return (
                <div
                  key={goal.id}
                  className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PiggyBank className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {goal.nombre}
                      </span>
                      <Badge variant={pct !== null && pct >= 100 ? "success" : "default"}>
                        {pct !== null ? `${pct}%` : "Largo plazo"}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        {formatMoney(goal.monto_asignado, goal.moneda)}
                        {hasTarget
                          ? ` / ${formatMoney(goal.monto_objetivo!, goal.moneda)}`
                          : " · Sin techo"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          allocateToSavingsGoal(
                            goal.id,
                            goal.moneda === "USD" ? 50 : 50000
                          )
                        }
                        className="font-mono-num rounded-lg border border-emerald-200 bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800/70 dark:bg-[#11161f] dark:text-emerald-400 dark:hover:bg-emerald-950"
                      >
                        +{goal.moneda === "USD" ? "50" : "50k"}
                      </button>
                    </div>
                  </div>
                  {hasTarget && (
                    <ProgressBar
                      value={goal.monto_asignado}
                      max={goal.monto_objetivo!}
                      colorClass={
                        pct !== null && pct >= 100
                          ? "bg-emerald-500"
                          : "bg-indigo-600 dark:bg-indigo-400"
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
