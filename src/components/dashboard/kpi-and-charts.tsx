"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Flame,
  Lock,
  PiggyBank,
  Scissors,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  Modal,
  ProgressBar,
} from "@/components/ui/primitives";
import { useFinance, type QuadrantFilter } from "@/context/finance-context";
import {
  convertAmount,
  formatDualMoney,
  formatMoney,
  formatPeriodLabel,
  formatPeriodLong,
  getTodayIso,
} from "@/lib/utils";

const CARD_PALETTE_LIGHT = ["#111318", "#0284c7", "#059669", "#d97706", "#4f46e5"];
const CARD_PALETTE_DARK = ["#34d399", "#38bdf8", "#818cf8", "#fbbf24", "#fb7185"];

type MatrixQuadrantId = Exclude<QuadrantFilter, "ALL">;

export function KpiAndChartsSection() {
  const {
    activeWorkspace,
    selectedPeriod,
    budgetSummary,
    savingsSummary,
    futureCommitments,
    historicalUsdSeries,
    displayCurrency,
    currentFxRate,
    theme,
    beltTighteningMode,
    setBeltTighteningMode,
    addTransaction,
    toggleTransactionNecesario,
    navigateToTransactionsWithQuadrant,
    state,
  } = useFinance();

  const [inspectedQuadrant, setInspectedQuadrant] =
    useState<MatrixQuadrantId | null>(null);
  const [confirmingSavings, setConfirmingSavings] = useState(false);

  // Estado del Simulador de "Ajuste de Cinturón" para el próximo mes
  const [excludedFixedIds, setExcludedFixedIds] = useState<string[]>([]);
  const [variableCutPct, setVariableCutPct] = useState<number>(30);

  const cur = displayCurrency;
  const isDark = theme === "dark";
  const cardPalette = isDark ? CARD_PALETTE_DARK : CARD_PALETTE_LIGHT;
  const savingsMet = budgetSummary.tasaAhorroRealPct >= activeWorkspace.pct_ahorro;

  const catMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  // Distribución horizontal del ingreso para la barra de composición del Hero Ledger
  const composition = useMemo(() => {
    const base = Math.max(
      1,
      budgetSummary.ingresosTotales,
      budgetSummary.ahorroReservadoParaMargen + budgetSummary.egresosTotales
    );
    const ahorroPct = Math.max(0, (budgetSummary.ahorroEjecutado / base) * 100);
    const reservaPendientePct = Math.max(
      0,
      (budgetSummary.ahorroPendienteObjetivo / base) * 100
    );
    const necesariosPct = Math.max(
      0,
      (budgetSummary.necesariosGastado / base) * 100
    );
    const evitablesPct = Math.max(
      0,
      (budgetSummary.evitablesGastado / base) * 100
    );
    const utilizado =
      ahorroPct + reservaPendientePct + necesariosPct + evitablesPct;
    const librePct = Math.max(0, 100 - utilizado);

    return {
      ahorroPct,
      reservaPendientePct,
      necesariosPct,
      evitablesPct,
      librePct,
    };
  }, [budgetSummary]);

  // Cuadrantes de la Matriz Espacial 2×2
  const matrixQuadrants = useMemo(() => {
    const total = Math.max(1, budgetSummary.egresosTotales);
    return [
      {
        id: "FIJO_NECESARIO" as MatrixQuadrantId,
        title: "Fijo Necesario",
        subtitle: "Alquiler, servicios, salud base e impuestos resumen",
        value: budgetSummary.matrix2x2.fijoNecesario,
        pct: Math.round((budgetSummary.matrix2x2.fijoNecesario / total) * 100),
        barClass: "bg-sky-600 dark:bg-sky-400",
        dotClass: "bg-sky-600 dark:bg-sky-400",
        accentBorder: "",
      },
      {
        id: "FIJO_EVITABLE" as MatrixQuadrantId,
        title: "Fijo Evitable",
        subtitle: "Suscripciones y abonos no esenciales",
        value: budgetSummary.matrix2x2.fijoEvitable,
        pct: Math.round((budgetSummary.matrix2x2.fijoEvitable / total) * 100),
        barClass: "bg-amber-500 dark:bg-amber-400",
        dotClass: "bg-amber-500 dark:bg-amber-400",
        accentBorder: "",
      },
      {
        id: "VAR_NECESARIO" as MatrixQuadrantId,
        title: "Variable Necesario",
        subtitle: "Supermercado, farmacia, reposición y cuotas necesarias",
        value: budgetSummary.matrix2x2.variableNecesario,
        pct: Math.round((budgetSummary.matrix2x2.variableNecesario / total) * 100),
        barClass: "bg-indigo-600 dark:bg-indigo-400",
        dotClass: "bg-indigo-600 dark:bg-indigo-400",
        accentBorder: "",
      },
      {
        id: "VAR_EVITABLE" as MatrixQuadrantId,
        title: "Variable Evitable",
        subtitle: "Palanca principal de recorte rápido (salidas / delivery)",
        value: budgetSummary.matrix2x2.variableEvitable,
        pct: Math.round((budgetSummary.matrix2x2.variableEvitable / total) * 100),
        barClass: "bg-rose-600 dark:bg-rose-400",
        dotClass: "bg-rose-600 dark:bg-rose-400",
        accentBorder: budgetSummary.alertaEvitables80
          ? "border-rose-300 bg-rose-50/40 dark:border-rose-800/70 dark:bg-rose-950/25"
          : "border-amber-200/80 dark:border-amber-900/50",
      },
    ];
  }, [budgetSummary.matrix2x2, budgetSummary.egresosTotales, budgetSummary.alertaEvitables80]);

  // Datos para el Popup de Inspección de cuadrante
  const inspectedData = useMemo(() => {
    if (!inspectedQuadrant) return null;
    const items = budgetSummary.gastosDelMes.filter((item) => {
      if (inspectedQuadrant === "FIJO_NECESARIO")
        return item.es_fijo && item.es_necesario;
      if (inspectedQuadrant === "FIJO_EVITABLE")
        return item.es_fijo && !item.es_necesario;
      if (inspectedQuadrant === "VAR_NECESARIO")
        return !item.es_fijo && item.es_necesario;
      return !item.es_fijo && !item.es_necesario;
    });

    const total = items.reduce((acc, i) => acc + i.montoEnMonedaBase, 0);
    const totalUsd = items.reduce((acc, i) => acc + i.montoEnUsd, 0);

    const byCategory = new Map<
      string,
      { name: string; color: string; total: number }
    >();
    for (const item of items) {
      const cat = item.category_id ? catMap.get(item.category_id) : null;
      const key = item.category_id ?? "general";
      const prev = byCategory.get(key) ?? {
        name:
          item.source === "CARD_TAX"
            ? "Impuestos y cargos tarjeta"
            : cat?.nombre ?? "General / Otros",
        color: cat?.color ?? "#64748b",
        total: 0,
      };
      prev.total += item.montoEnMonedaBase;
      byCategory.set(key, prev);
    }

    const categories = Array.from(byCategory.values())
      .map((c) => ({
        ...c,
        pct: total > 0 ? Math.round((c.total / total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const meta = matrixQuadrants.find((q) => q.id === inspectedQuadrant)!;

    return { meta, items, total, totalUsd, categories };
  }, [inspectedQuadrant, budgetSummary.gastosDelMes, catMap, matrixQuadrants]);

  // Bloques del nuevo Simulador de Ajuste de Cinturón (próximo mes)
  const beltSimulator = useMemo(() => {
    const fixedAvoidables = budgetSummary.gastosEvitablesOrdenados.filter(
      (g) => g.source === "TRANSACTION" && g.es_fijo
    );
    const variableAvoidables = budgetSummary.gastosEvitablesOrdenados.filter(
      (g) => g.source === "TRANSACTION" && !g.es_fijo
    );
    const lockedInstallments = budgetSummary.gastosEvitablesOrdenados.filter(
      (g) => g.source === "INSTALLMENT"
    );

    const fixedSaved = fixedAvoidables
      .filter((g) => excludedFixedIds.includes(g.id))
      .reduce((acc, g) => acc + g.montoEnMonedaBase, 0);

    const variableTotal = variableAvoidables.reduce(
      (acc, g) => acc + g.montoEnMonedaBase,
      0
    );
    const variableSaved = (variableTotal * variableCutPct) / 100;
    const lockedTotal = lockedInstallments.reduce(
      (acc, g) => acc + g.montoEnMonedaBase,
      0
    );
    const totalMonthlySaved = fixedSaved + variableSaved;

    return {
      fixedAvoidables,
      variableAvoidables,
      lockedInstallments,
      fixedSaved,
      variableTotal,
      variableSaved,
      lockedTotal,
      totalMonthlySaved,
      totalYearlySaved: totalMonthlySaved * 12,
    };
  }, [budgetSummary.gastosEvitablesOrdenados, excludedFixedIds, variableCutPct]);

  const cardNames = useMemo(() => {
    const names = new Set<string>();
    for (const pt of futureCommitments) {
      Object.keys(pt.byCard).forEach((k) => names.add(k));
    }
    return Array.from(names);
  }, [futureCommitments]);

  const commitmentsChartData = useMemo(
    () =>
      futureCommitments.map((pt) => {
        const row: Record<string, string | number> = {
          label: pt.label,
          total: pt.totalArs,
        };
        for (const name of cardNames) {
          row[name] = pt.byCard[name] ?? 0;
        }
        return row;
      }),
    [futureCommitments, cardNames]
  );

  const chartGridStroke = isDark ? "#1f2735" : "#e2dfd6";
  const chartTickStyle = {
    fontSize: 11,
    fill: isDark ? "#9ca3af" : "#747b88",
    fontFamily: "var(--font-jetbrains), monospace",
  };
  const chartTooltipStyle: React.CSSProperties = {
    backgroundColor: isDark ? "#11161f" : "#ffffff",
    border: `1px solid ${isDark ? "#2a3446" : "#e2dfd6"}`,
    borderRadius: "12px",
    color: isDark ? "#f3f4f6" : "#111318",
    fontSize: "12px",
    boxShadow: isDark ? "none" : "0 8px 20px rgba(17,19,24,0.08)",
  };

  const oppositeCur = cur === "ARS" ? "USD" : "ARS";

  const toggleFixedSimulation = (id: string) => {
    setExcludedFixedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmPendingSavings = async () => {
    if (confirmingSavings || budgetSummary.ahorroPendienteObjetivo <= 0.5) return;
    const pendingAmt =
      cur === "USD"
        ? Number(budgetSummary.ahorroPendienteObjetivo.toFixed(2))
        : Math.round(budgetSummary.ahorroPendienteObjetivo);
    if (pendingAmt <= 0) return;

    const savingsCatId =
      state.categories.find((c) => /ahorro/i.test(c.nombre))?.id ?? null;
    const hasWeighted = savingsSummary.porcentajeTotalAsignado > 0;

    setConfirmingSavings(true);
    try {
      await addTransaction({
        tipo: "AHORRO",
        descripcion: `Ahorro mensual (${activeWorkspace.pct_ahorro}%)`,
        monto: pendingAmt,
        moneda: cur,
        es_fijo: true,
        es_necesario: true,
        category_id: savingsCatId,
        metodo_pago: "TRANSFERENCIA",
        fecha: getTodayIso(),
        periodo_presupuestario: selectedPeriod,
        savingsAllocation: { mode: hasWeighted ? "AUTO_PCT" : "UNASSIGNED" },
      });
    } finally {
      setConfirmingSavings(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* HERO LEDGER PRINCIPAL */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[#e2dfd6] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#1f2735]">
          {/* ZONA IZQUIERDA (FOCAL) */}
          <div className="flex flex-col justify-between p-5 sm:p-6 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                  {activeWorkspace.nombre} / {formatPeriodLong(selectedPeriod)}
                </span>
                <Badge variant={savingsMet ? "success" : "warning"}>
                  {savingsMet ? (
                    <>
                      <CheckCircle2 className="h-3 w-3" /> Meta ahorro {activeWorkspace.pct_ahorro}% cumplida
                    </>
                  ) : (
                    <>Ahorro {budgetSummary.tasaAhorroRealPct.toFixed(1)}% / Meta {activeWorkspace.pct_ahorro}%</>
                  )}
                </Badge>
              </div>

              <h2 className="mt-3 text-sm font-medium text-[#49505b] dark:text-[#9ca3af]">
                Margen disponible después de separar tu ahorro
              </h2>

              <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
                <p
                  className={`font-mono-num text-3xl font-bold tracking-tight sm:text-4xl ${
                    budgetSummary.saldoDisponibleParaGastar >= 0
                      ? "text-[#111318] dark:text-[#f3f4f6]"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {formatMoney(budgetSummary.saldoDisponibleParaGastar, cur)}
                </p>
                <span className="font-mono-num text-xs text-[#747b88] dark:text-[#9ca3af]">
                  ≈{" "}
                  {formatMoney(
                    convertAmount(
                      budgetSummary.saldoDisponibleParaGastar,
                      cur,
                      oppositeCur,
                      currentFxRate
                    ),
                    oppositeCur
                  )}
                </span>
              </div>

              {budgetSummary.ingresosTotales > 0 && (
                <div className="mt-3 space-y-1.5">
                  {budgetSummary.ahorroPendienteObjetivo > 0.5 ? (
                    <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 px-3 py-2 text-xs dark:border-amber-800/60 dark:bg-amber-950/25">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-amber-950 dark:text-amber-200">
                          Incluye reserva de tu meta {activeWorkspace.pct_ahorro}% (
                          <strong className="font-mono-num">
                            {formatMoney(budgetSummary.ahorroPendienteObjetivo, cur)}
                          </strong>{" "}
                          pendiente de confirmar).
                        </span>
                        <button
                          type="button"
                          disabled={confirmingSavings}
                          onClick={handleConfirmPendingSavings}
                          className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
                        >
                          {confirmingSavings
                            ? "Confirmando..."
                            : `Confirmar ahorro (${formatMoney(
                                budgetSummary.ahorroPendienteObjetivo,
                                cur
                              )})`}
                        </button>
                      </div>
                      <p className="mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Sin reservar ahorro pendiente, tu disponible real es{" "}
                        <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(budgetSummary.saldoSinReservaAhorro, cur)}
                        </strong>
                        .
                      </p>
                    </div>
                  ) : budgetSummary.ahorroEjecutado >
                    budgetSummary.ahorroObjetivo + 0.5 ? (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Ahorro ejecutado:{" "}
                      <strong className="font-mono-num">
                        {formatMoney(budgetSummary.ahorroEjecutado, cur)}
                      </strong>{" "}
                      (+
                      <span className="font-mono-num">
                        {formatMoney(
                          budgetSummary.ahorroEjecutado -
                            budgetSummary.ahorroObjetivo,
                          cur
                        )}
                      </span>{" "}
                      sobre tu meta, ya descontado del margen).
                    </p>
                  ) : budgetSummary.ahorroEjecutado > 0 ? (
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      Meta de ahorro de{" "}
                      <strong className="font-mono-num">
                        {formatMoney(budgetSummary.ahorroEjecutado, cur)}
                      </strong>{" "}
                      confirmada y descontada.
                    </p>
                  ) : null}
                </div>
              )}
            </div>

            {/* BARRA DE COMPOSICIÓN DEL INGRESO */}
            <div className="mt-6 space-y-2.5">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#171d29]">
                {composition.ahorroPct > 0 && (
                  <div
                    className="h-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${composition.ahorroPct}%` }}
                  />
                )}
                {composition.reservaPendientePct > 0 && (
                  <div
                    className="h-full bg-emerald-500/30 transition-all duration-300 dark:bg-emerald-400/25"
                    style={{ width: `${composition.reservaPendientePct}%` }}
                  />
                )}
                {composition.necesariosPct > 0 && (
                  <div
                    className="h-full bg-sky-600 transition-all duration-300 dark:bg-sky-500"
                    style={{ width: `${composition.necesariosPct}%` }}
                  />
                )}
                {composition.evitablesPct > 0 && (
                  <div
                    className={`h-full transition-all duration-300 ${
                      budgetSummary.alertaEvitables80
                        ? "bg-rose-500"
                        : "bg-amber-500 dark:bg-amber-400"
                    }`}
                    style={{ width: `${composition.evitablesPct}%` }}
                  />
                )}
                {composition.librePct > 0 && (
                  <div
                    className="h-full bg-[#dcd8ce] transition-all duration-300 dark:bg-[#2a3446]"
                    style={{ width: `${composition.librePct}%` }}
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#49505b] dark:text-[#9ca3af]">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  Ahorro{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {composition.ahorroPct.toFixed(0)}%
                  </strong>
                </span>
                {composition.reservaPendientePct > 0.5 && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-500/40 dark:bg-emerald-400/35" />
                    Reserva meta{" "}
                    <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                      {composition.reservaPendientePct.toFixed(0)}%
                    </strong>
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-600 dark:bg-sky-500" />
                  Necesarios{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {composition.necesariosPct.toFixed(0)}%
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      budgetSummary.alertaEvitables80
                        ? "bg-rose-500"
                        : "bg-amber-500 dark:bg-amber-400"
                    }`}
                  />
                  Evitables{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {composition.evitablesPct.toFixed(0)}%
                  </strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#dcd8ce] dark:bg-[#2a3446]" />
                  Margen{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {composition.librePct.toFixed(0)}%
                  </strong>
                </span>
              </div>
            </div>
          </div>

          {/* ZONA DERECHA: Libro Mayor de 3 filas */}
          <div className="flex flex-col justify-center divide-y divide-[#e2dfd6] bg-[#faf9f6] lg:col-span-5 dark:divide-[#1f2735] dark:bg-[#0d1118]">
            <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <ArrowUpRight className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    Ingresos del período
                  </p>
                  <p className="font-mono-num text-xs text-[#747b88] dark:text-[#9ca3af]">
                    ≈{" "}
                    {formatMoney(
                      convertAmount(
                        budgetSummary.ingresosTotales,
                        cur,
                        oppositeCur,
                        currentFxRate
                      ),
                      oppositeCur
                    )}
                  </p>
                </div>
              </div>
              <p className="font-mono-num text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(budgetSummary.ingresosTotales, cur)}
              </p>
            </div>

            <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-400">
                  <ArrowDownRight className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    Egresos del período
                  </p>
                  <p className="font-mono-num text-xs text-[#747b88] dark:text-[#9ca3af]">
                    ≈{" "}
                    {formatMoney(
                      convertAmount(
                        budgetSummary.egresosTotales,
                        cur,
                        oppositeCur,
                        currentFxRate
                      ),
                      oppositeCur
                    )}{" "}
                    (incl. cuotas)
                  </p>
                </div>
              </div>
              <p className="font-mono-num text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(budgetSummary.egresosTotales, cur)}
              </p>
            </div>

            <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-6">
              <div className="flex items-center gap-3">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-400">
                  <PiggyBank className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    Ahorro ejecutado
                  </p>
                  <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                    Tasa real:{" "}
                    <span
                      className={`font-mono-num font-semibold ${
                        savingsMet
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-amber-700 dark:text-amber-400"
                      }`}
                    >
                      {budgetSummary.tasaAhorroRealPct.toFixed(1)}%
                    </span>
                  </p>
                  {budgetSummary.ahorroPendienteObjetivo > 0.5 && (
                    <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Meta {formatMoney(budgetSummary.ahorroObjetivo, cur)} · falta{" "}
                      {formatMoney(budgetSummary.ahorroPendienteObjetivo, cur)}
                    </p>
                  )}
                </div>
              </div>
              <p className="font-mono-num text-lg font-bold text-emerald-700 dark:text-emerald-400">
                {formatMoney(budgetSummary.ahorroEjecutado, cur)}
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* NUEVO SIMULADOR "AJUSTE DE CINTURÓN" (PROYECCIÓN PRÓXIMO MES) */}
      {beltTighteningMode && (
        <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800/70 dark:bg-amber-950/25">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="rounded-xl bg-amber-500 p-2 text-white dark:text-[#0a0d12]">
                <Scissors className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-base font-bold text-amber-950 dark:text-amber-200">
                  Simulador de recorte para el próximo mes
                </h3>
                <p className="text-xs text-amber-800 dark:text-amber-300/90">
                  Tus gastos ya hechos no se borran; simulá qué suscripciones dar de baja y cuánto bajar consumos evitables a futuro.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBeltTighteningMode(false)}
              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-800 dark:bg-[#11161f] dark:text-amber-200"
            >
              Cerrar simulador
            </button>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Banner de ahorro simulado */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-white p-3.5 dark:border-emerald-800/70 dark:bg-[#11161f]">
              <div>
                <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                  Margen mensual que liberarías el próximo mes
                </span>
                <p className="font-mono-num text-xl font-bold text-emerald-700 dark:text-emerald-400">
                  {formatMoney(beltSimulator.totalMonthlySaved, cur)} / mes
                </p>
              </div>
              <div className="text-right">
                <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  Impacto anual proyectado
                </span>
                <p className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(beltSimulator.totalYearlySaved, cur)} ·{" "}
                  {formatMoney(
                    convertAmount(
                      beltSimulator.totalYearlySaved,
                      cur,
                      "USD",
                      currentFxRate
                    ),
                    "USD"
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* BLOQUE 1: Fijos evitables (suscripciones) */}
              <div className="rounded-xl border border-[#e2dfd6] bg-white p-3.5 dark:border-[#1f2735] dark:bg-[#11161f]">
                <h4 className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  1. Fijos evitables (bajas simuladas)
                </h4>
                <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  Tildá los abonos que podrías suspender:
                </p>
                <div className="mt-2.5 space-y-2">
                  {beltSimulator.fixedAvoidables.length === 0 ? (
                    <p className="text-xs text-[#747b88]">
                      Sin fijos evitables este mes.
                    </p>
                  ) : (
                    beltSimulator.fixedAvoidables.map((item) => {
                      const checked = excludedFixedIds.includes(item.id);
                      return (
                        <label
                          key={item.id}
                          className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#e2dfd6] px-2.5 py-2 text-xs dark:border-[#2a3446]"
                        >
                          <span className="flex items-center gap-2 truncate">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleFixedSimulation(item.id)}
                            />
                            <span
                              className={
                                checked ? "line-through opacity-70" : "font-medium"
                              }
                            >
                              {item.descripcion}
                            </span>
                          </span>
                          <span className="font-mono-num shrink-0 font-bold text-amber-700 dark:text-amber-400">
                            {formatMoney(item.montoEnMonedaBase, cur)}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* BLOQUE 2: Variables evitables */}
              <div className="rounded-xl border border-[#e2dfd6] bg-white p-3.5 dark:border-[#1f2735] dark:bg-[#11161f]">
                <h4 className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  2. Variables evitables (meta de recorte)
                </h4>
                <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  Este mes sumaron{" "}
                  <strong className="font-mono-num">
                    {formatMoney(beltSimulator.variableTotal, cur)}
                  </strong>
                  . ¿Cuánto recortarías el próximo?
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[0, 25, 50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setVariableCutPct(pct)}
                      className={`font-mono-num rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                        variableCutPct === pct
                          ? "bg-amber-500 text-white dark:text-[#0a0d12]"
                          : "border border-[#e2dfd6] bg-[#faf9f6] text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                      }`}
                    >
                      -{pct}%
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-xs text-[#49505b] dark:text-[#d1d5db]">
                  Ahorro por meta:{" "}
                  <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                    {formatMoney(beltSimulator.variableSaved, cur)}
                  </strong>
                </p>
              </div>

              {/* BLOQUE 3: Cuotas de gustos previos bloqueadas */}
              <div className="rounded-xl border border-[#e2dfd6] bg-white p-3.5 dark:border-[#1f2735] dark:bg-[#11161f]">
                <div className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-[#747b88]" />
                  <h4 className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    3. Cuotas ya comprometidas
                  </h4>
                </div>
                <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  Compras pasadas en cuotas: no se pueden cancelar hoy, pero muestran cuándo recuperás ese margen.
                </p>
                <div className="mt-2.5 space-y-2">
                  {beltSimulator.lockedInstallments.length === 0 ? (
                    <p className="text-xs text-[#747b88]">
                      No tenés cuotas de compras evitables este mes.
                    </p>
                  ) : (
                    beltSimulator.lockedInstallments.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-2 text-xs dark:border-[#2a3446] dark:bg-[#171d29]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {item.descripcion}
                          </span>
                          <span className="font-mono-num shrink-0 font-bold text-[#49505b] dark:text-[#d1d5db]">
                            {formatMoney(item.montoEnMonedaBase, cur)}
                          </span>
                        </div>
                        {item.finalPeriod && (
                          <p className="mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-400">
                            Se libera después de {formatPeriodLabel(item.finalPeriod)}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* EJECUCIÓN PRESUPUESTARIA + MATRIZ ESPACIAL 2×2 CLICKEABLE */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Ejecución del presupuesto inverso
              </h3>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Techos sobre{" "}
                <span className="font-mono-num font-medium">
                  {formatMoney(budgetSummary.ingresosTotales, cur)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBeltTighteningMode(!beltTighteningMode)}
              className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                beltTighteningMode
                  ? "bg-amber-500 text-white dark:text-[#0a0d12]"
                  : "border border-[#e2dfd6] bg-[#f5f4f0] text-[#49505b] hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800 dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:border-amber-700 dark:hover:bg-amber-950/40 dark:hover:text-amber-300"
              }`}
            >
              <Scissors className="h-3.5 w-3.5" />
              Ajuste cinturón
            </button>
          </CardHeader>
          <CardContent className="space-y-5 pt-2">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Ahorro / Inversión ({activeWorkspace.pct_ahorro}%)
                </span>
                <span className="font-mono-num font-medium text-[#49505b] dark:text-[#d1d5db]">
                  {formatMoney(budgetSummary.ahorroEjecutado, cur)} /{" "}
                  {formatMoney(budgetSummary.ahorroObjetivo, cur)}
                </span>
              </div>
              <ProgressBar
                value={budgetSummary.ahorroEjecutado}
                max={budgetSummary.ahorroObjetivo}
                colorClass="bg-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-sky-700 dark:text-sky-400">
                  Gastos necesarios ({activeWorkspace.pct_necesarios}%)
                </span>
                <span className="font-mono-num font-medium text-[#49505b] dark:text-[#d1d5db]">
                  {formatMoney(budgetSummary.necesariosGastado, cur)} /{" "}
                  {formatMoney(budgetSummary.necesariosTope, cur)}
                </span>
              </div>
              <ProgressBar
                value={budgetSummary.necesariosGastado}
                max={budgetSummary.necesariosTope}
                colorClass={
                  budgetSummary.necesariosGastado > budgetSummary.necesariosTope
                    ? "bg-rose-500"
                    : "bg-sky-600 dark:bg-sky-500"
                }
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  Gastos evitables ({activeWorkspace.pct_evitables}%)
                  {budgetSummary.alertaEvitables80 && (
                    <Badge variant="danger">
                      <Flame className="h-3 w-3" /> +80%
                    </Badge>
                  )}
                </span>
                <span className="font-mono-num font-medium text-[#49505b] dark:text-[#d1d5db]">
                  {formatMoney(budgetSummary.evitablesGastado, cur)} /{" "}
                  {formatMoney(budgetSummary.evitablesTope, cur)}
                </span>
              </div>
              <ProgressBar
                value={budgetSummary.evitablesGastado}
                max={budgetSummary.evitablesTope}
                colorClass={
                  budgetSummary.alertaEvitables80
                    ? "bg-rose-500"
                    : "bg-amber-500 dark:bg-amber-400"
                }
              />
            </div>

            {budgetSummary.alertaEvitables80 && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>
                  Superaste el <strong>80%</strong> del tope en gastos evitables. Abrí{" "}
                  <strong>Ajuste cinturón</strong> para simular un recorte para el mes que viene.
                </span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* MATRIZ ESPACIAL 2×2 CON INSPECCIÓN AL HACER CLIC */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Matriz de gastos 2×2
              </h3>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Tocá cualquier cuadrante para ver sus categorías y movimientos sin salir del Panorama
              </p>
            </div>
            <span className="font-mono-num text-xs font-semibold text-[#49505b] dark:text-[#9ca3af]">
              Total: {formatMoney(budgetSummary.egresosTotales, cur)}
            </span>
          </CardHeader>
          <CardContent className="pt-2">
            <div className="mb-2 hidden grid-cols-2 gap-3 px-1 text-xs font-medium text-[#747b88] sm:grid dark:text-[#9ca3af]">
              <span>Prioridad: Necesario</span>
              <span>Prioridad: Evitable (recortable)</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {matrixQuadrants.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setInspectedQuadrant(q.id)}
                  className={`group flex cursor-pointer flex-col justify-between rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 text-left transition hover:border-[#111318]/40 hover:bg-white dark:border-[#1f2735] dark:bg-[#171d29] dark:hover:border-slate-500 dark:hover:bg-[#1b2230] ${q.accentBorder}`}
                >
                  <div className="w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                        <span className={`h-2.5 w-2.5 rounded-full ${q.dotClass}`} />
                        {q.title}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-[#747b88] dark:text-[#9ca3af]">
                        {q.pct}%
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {q.subtitle}
                    </p>
                  </div>

                  <div className="mt-3 w-full space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="font-mono-num text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(q.value, cur)}
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#747b88] opacity-80 transition group-hover:text-[#111318] group-hover:opacity-100 dark:text-[#9ca3af] dark:group-hover:text-[#f3f4f6]">
                        Inspeccionar <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e2dfd6] dark:bg-[#0d1118]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${q.barClass}`}
                        style={{ width: `${Math.min(100, q.pct)}%` }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* SUELDO COMPROMETIDO A FUTURO + EVOLUCIÓN HISTÓRICA EN USD */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Sueldo comprometido a futuro (12 meses)
            </h3>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Proyección de cuotas pendientes por tarjeta en pesos nominales
            </p>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={commitmentsChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                  <XAxis dataKey="label" tick={chartTickStyle} stroke={chartGridStroke} />
                  <YAxis
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    tickFormatter={(v) =>
                      v >= 1000000
                        ? `${(v / 1000000).toFixed(1)}M`
                        : `${Math.round(v / 1000)}k`
                    }
                  />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(val) => formatMoney(Number(val ?? 0), "ARS")}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                  {cardNames.length === 0 ? (
                    <Bar
                      dataKey="total"
                      name="Sin cuotas"
                      fill={isDark ? "#2a3446" : "#d6d3cb"}
                    />
                  ) : (
                    cardNames.map((name, idx) => (
                      <Bar
                        key={name}
                        dataKey={name}
                        stackId="cards"
                        fill={cardPalette[idx % cardPalette.length]}
                        radius={
                          idx === cardNames.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]
                        }
                      />
                    ))
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Evolución histórica en USD constantes
            </h3>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Calculado con la cotización histórica sellada de cada período ({state.exchangeRates.length} registros)
            </p>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={historicalUsdSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                  <XAxis dataKey="label" tick={chartTickStyle} stroke={chartGridStroke} />
                  <YAxis
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    tickFormatter={(v) => `$${v}`}
                  />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(val) => formatMoney(Number(val ?? 0), "USD")}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                  <Line
                    type="monotone"
                    dataKey="ingresosUsd"
                    name="Ingresos USD"
                    stroke={isDark ? "#34d399" : "#059669"}
                    strokeWidth={2.25}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="egresosUsd"
                    name="Egresos USD"
                    stroke={isDark ? "#fb7185" : "#e11d48"}
                    strokeWidth={2.25}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="ahorroUsd"
                    name="Ahorro USD"
                    stroke={isDark ? "#818cf8" : "#4f46e5"}
                    strokeWidth={2.25}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* POPUP DE INSPECCIÓN DE CUADRANTE 2×2 */}
      <Modal
        open={Boolean(inspectedData)}
        onClose={() => setInspectedQuadrant(null)}
        title={inspectedData?.meta.title ?? ""}
        subtitle={`${formatPeriodLong(selectedPeriod)} · ${inspectedData?.items.length ?? 0} ítems`}
      >
        {inspectedData && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div>
                <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  Total en este cuadrante
                </span>
                <p className="font-mono-num text-xl font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(inspectedData.total, cur)}
                </p>
              </div>
              <div className="text-right">
                <Badge variant="default">{inspectedData.meta.pct}% del gasto</Badge>
                <p className="font-mono-num mt-1 text-xs text-[#747b88] dark:text-[#9ca3af]">
                  ≈ {formatMoney(inspectedData.totalUsd, "USD")}
                </p>
              </div>
            </div>

            {inspectedData.categories.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Composición por categoría
                </p>
                {inspectedData.categories.map((c) => (
                  <div key={c.name} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#111318] dark:text-[#f3f4f6]">
                        {c.name}
                      </span>
                      <span className="font-mono-num text-[#49505b] dark:text-[#d1d5db]">
                        {formatMoney(c.total, cur)} ({c.pct}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#171d29]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, c.pct)}%`,
                          backgroundColor: c.color,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Movimientos y cuotas del cuadrante
              </p>
              {inspectedData.items.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#e2dfd6] p-4 text-center text-xs text-[#747b88] dark:border-[#2a3446]">
                  No hay gastos en este cuadrante durante {selectedPeriod}.
                </p>
              ) : (
                <div className="max-h-60 divide-y divide-[#e2dfd6] overflow-y-auto rounded-xl border border-[#e2dfd6] dark:divide-[#1f2735] dark:border-[#1f2735]">
                  {inspectedData.items.map((item) => {
                    const dual = formatDualMoney(
                      item.montoOriginal,
                      item.moneda,
                      currentFxRate
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {item.descripcion}
                          </p>
                          <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {item.fecha}
                            {item.card_name ? ` · ${item.card_name}` : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <div className="text-right">
                            <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {dual.primary}
                            </p>
                            <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                              {dual.secondary}
                            </p>
                          </div>
                          {item.source === "TRANSACTION" && (
                            <button
                              type="button"
                              onClick={() => toggleTransactionNecesario(item.id)}
                              className="rounded-lg border border-[#e2dfd6] px-2 py-1 text-[10px] font-semibold text-[#49505b] hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:text-[#d1d5db] dark:hover:bg-[#171d29]"
                            >
                              {item.es_necesario ? "A Evitable" : "A Necesario"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                const target = inspectedQuadrant!;
                setInspectedQuadrant(null);
                navigateToTransactionsWithQuadrant(target);
              }}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#111318] py-2.5 text-xs font-semibold text-white hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
            >
              Ver en pestaña Movimientos <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </Modal>
    </div>
  );
}
