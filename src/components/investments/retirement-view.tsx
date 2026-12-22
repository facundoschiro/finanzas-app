"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Link2,
  Loader2,
  Save,
  Trash2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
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
  ProgressBar,
} from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import { computePersonalFinanceBridgeMetrics } from "@/lib/investments/finance-bridge";
import {
  calculateRetirementProjection,
  simulateRetirementMonteCarlo,
} from "@/lib/investments/retirement-engine";
import { cn, formatMoney } from "@/lib/utils";
import type { FinanceStateSnapshot } from "@/lib/demo-data";
import type {
  PersonalFinanceBridgeMetrics,
  RetirementCompounding,
  RetirementScenario,
  RetirementWindowMonths,
} from "@/types/investments";

function readLocalFinanceDemoBridge(
  windowMonths: RetirementWindowMonths,
  fallbackFxRate: number
): PersonalFinanceBridgeMetrics | null {
  try {
    const raw = localStorage.getItem("finanzas_local_v1");
    if (!raw) return null;
    const snap = JSON.parse(raw) as Partial<FinanceStateSnapshot>;
    if (!Array.isArray(snap.workspaces) || !Array.isArray(snap.transactions)) {
      return null;
    }
    return computePersonalFinanceBridgeMetrics({
      workspaces: snap.workspaces,
      transactions: snap.transactions,
      plans: snap.installmentPlans ?? [],
      installments: snap.installments ?? [],
      categories: snap.categories ?? [],
      cards: snap.creditCards ?? [],
      statementOverrides: snap.cardStatementOverrides ?? [],
      inflationRates: snap.inflationRates ?? [],
      currentFxRate: fallbackFxRate,
      windowMonths,
    });
  } catch {
    return null;
  }
}

export function RetirementView() {
  const {
    mode,
    settings,
    latestRatesMap,
    portfolioSummary,
    retirementScenarios,
    saveRetirementScenario,
    deleteRetirementScenario,
    showToast,
  } = useInvestments();

  const initialScenario = retirementScenarios[0] ?? null;

  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(
    initialScenario?.id ?? null
  );
  const [scenarioName, setScenarioName] = useState(
    initialScenario?.nombre ?? "Mi plan base"
  );
  const [capitalInicial, setCapitalInicial] = useState<number>(
    initialScenario
      ? initialScenario.capital_inicial_usd
      : Math.round(portfolioSummary.totalValuacionUsd)
  );
  const [aporteMensual, setAporteMensual] = useState<number>(
    initialScenario?.aporte_mensual_usd ?? 500
  );
  const [tasaReal, setTasaReal] = useState<number>(
    initialScenario?.tasa_real_anual_pct ?? 7
  );
  const [anios, setAnios] = useState<number>(initialScenario?.anios ?? 20);
  const [gastoMensual, setGastoMensual] = useState<number>(
    initialScenario?.gasto_mensual_objetivo_usd ?? 1500
  );
  const [swrPct, setSwrPct] = useState<number>(
    initialScenario?.swr_pct ?? settings.swr_default_pct ?? 4
  );
  const [capitalizacion, setCapitalizacion] = useState<RetirementCompounding>(
    initialScenario?.capitalizacion ?? "MENSUAL"
  );
  const [ingresoPasivoExtra, setIngresoPasivoExtra] = useState<number>(
    initialScenario?.ingreso_pasivo_extra_usd ?? 0
  );
  const [volatilidadAnual, setVolatilidadAnual] = useState<number>(
    initialScenario?.volatilidad_anual_pct ?? 15
  );
  const [chartView, setChartView] = useState<"DETERMINISTICO" | "MONTE_CARLO">(
    "DETERMINISTICO"
  );

  // Puente solo lectura con Finanzas (Espacio Personal)
  const [windowMonths, setWindowMonths] = useState<RetirementWindowMonths>(
    initialScenario?.ventana_finanzas_meses ?? 6
  );
  const [usedFinanceBridge, setUsedFinanceBridge] = useState<boolean>(
    initialScenario?.usar_datos_finanzas ?? false
  );
  const [financeMetrics, setFinanceMetrics] =
    useState<PersonalFinanceBridgeMetrics | null>(null);
  const [financeLoading, setFinanceLoading] = useState(false);

  const [showAnnualTable, setShowAnnualTable] = useState(false);
  const [savingScenario, setSavingScenario] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadFinanceMetrics = useCallback(
    async (months: RetirementWindowMonths) => {
      setFinanceLoading(true);
      try {
        if (mode === "demo") {
          setFinanceMetrics(
            readLocalFinanceDemoBridge(months, latestRatesMap.MEP)
          );
          return;
        }
        const res = await fetch(
          `/api/investments/finance-metrics?months=${months}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          metrics?: PersonalFinanceBridgeMetrics | null;
        };
        setFinanceMetrics(json.metrics ?? null);
      } finally {
        setFinanceLoading(false);
      }
    },
    [mode, latestRatesMap.MEP]
  );

  useEffect(() => {
    void loadFinanceMetrics(windowMonths);
  }, [windowMonths, loadFinanceMetrics]);

  const projection = useMemo(
    () =>
      calculateRetirementProjection({
        capitalInicialUsd: capitalInicial,
        aporteMensualUsd: aporteMensual,
        tasaRealAnualPct: tasaReal,
        anios,
        gastoMensualObjetivoUsd: gastoMensual,
        swrPct,
        capitalizacion,
        volatilidadAnualPct: volatilidadAnual,
        ingresoPasivoExtraUsd: ingresoPasivoExtra,
      }),
    [
      capitalInicial,
      aporteMensual,
      tasaReal,
      anios,
      gastoMensual,
      swrPct,
      capitalizacion,
      volatilidadAnual,
      ingresoPasivoExtra,
    ]
  );

  const monteCarlo = useMemo(
    () =>
      simulateRetirementMonteCarlo({
        capitalInicialUsd: capitalInicial,
        aporteMensualUsd: aporteMensual,
        tasaRealAnualPct: tasaReal,
        anios,
        gastoMensualObjetivoUsd: gastoMensual,
        swrPct,
        capitalizacion,
        volatilidadAnualPct: volatilidadAnual,
        ingresoPasivoExtraUsd: ingresoPasivoExtra,
      }),
    [
      capitalInicial,
      aporteMensual,
      tasaReal,
      anios,
      gastoMensual,
      swrPct,
      capitalizacion,
      volatilidadAnual,
      ingresoPasivoExtra,
    ]
  );

  const handleLoadScenario = (sc: RetirementScenario) => {
    setActiveScenarioId(sc.id);
    setScenarioName(sc.nombre);
    setCapitalInicial(sc.capital_inicial_usd);
    setAporteMensual(sc.aporte_mensual_usd);
    setTasaReal(sc.tasa_real_anual_pct);
    setAnios(sc.anios);
    setGastoMensual(sc.gasto_mensual_objetivo_usd);
    setSwrPct(sc.swr_pct);
    setCapitalizacion(sc.capitalizacion ?? "MENSUAL");
    setVolatilidadAnual(sc.volatilidad_anual_pct ?? 15);
    setIngresoPasivoExtra(sc.ingreso_pasivo_extra_usd ?? 0);
    setUsedFinanceBridge(sc.usar_datos_finanzas);
    setWindowMonths(sc.ventana_finanzas_meses);
  };

  const handleSaveScenario = async (asNew = false) => {
    const cleanName = scenarioName.trim() || "Plan de retiro";
    setSavingScenario(true);
    try {
      const saved = await saveRetirementScenario({
        ...(asNew || !activeScenarioId ? {} : { id: activeScenarioId }),
        nombre: cleanName,
        capital_inicial_usd: capitalInicial,
        aporte_mensual_usd: aporteMensual,
        tasa_real_anual_pct: tasaReal,
        anios,
        gasto_mensual_objetivo_usd: gastoMensual,
        swr_pct: swrPct,
        capitalizacion,
        usar_datos_finanzas: usedFinanceBridge,
        ventana_finanzas_meses: windowMonths,
        volatilidad_anual_pct: volatilidadAnual,
        ingreso_pasivo_extra_usd: ingresoPasivoExtra,
      });
      if (saved) {
        setActiveScenarioId(saved.id);
      }
    } finally {
      setSavingScenario(false);
    }
  };

  const handleApplyFinanceBridge = () => {
    if (!financeMetrics || financeMetrics.monthsWithData === 0) return;
    const updatedParts: string[] = [];
    if (financeMetrics.avgMonthlySavingsUsd > 0) {
      const nextAporte = Math.round(financeMetrics.avgMonthlySavingsUsd);
      setAporteMensual(nextAporte);
      updatedParts.push(`Aporte mensual (${formatMoney(nextAporte, "USD")})`);
    }
    if (financeMetrics.avgMonthlyExpenseUsd > 0) {
      const nextGasto = Math.round(financeMetrics.avgMonthlyExpenseUsd);
      setGastoMensual(nextGasto);
      updatedParts.push(`Gasto objetivo (${formatMoney(nextGasto, "USD")})`);
    }
    setUsedFinanceBridge(true);
    showToast(
      updatedParts.length > 0
        ? `Cargamos ${updatedParts.join(" y ")} desde tus últimos ${windowMonths} meses.`
        : `Promedios de Finanzas (${windowMonths}M) revisados.`
    );
  };

  const refFx = latestRatesMap[settings.dolar_referencia] || latestRatesMap.CCL;
  const inputClass =
    "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 text-sm font-mono-num text-[#111318] outline-none focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]";

  return (
    <div className="space-y-5">
      {/* LAYOUT PRINCIPAL: PARÁMETROS A LA IZQUIERDA · RESULTADO Y GRÁFICO A LA DERECHA */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* COLUMNA IZQUIERDA: PARÁMETROS + AUTOCOMPLETAR DESDE FINANZAS */}
        <div className="space-y-4 lg:col-span-5">
          {/* CONTROLES DEL SIMULADOR */}
          <Card>
            <CardHeader>
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Parámetros del simulador (en U$S constantes)
              </h3>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Capital inicial */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Capital inicial (U$S)
                  </label>
                  {portfolioSummary.totalValuacionUsd > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setCapitalInicial(
                          Math.round(portfolioSummary.totalValuacionUsd)
                        )
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      <Briefcase className="h-3 w-3" />
                      Traer Portfolio (
                      {formatMoney(portfolioSummary.totalValuacionUsd, "USD", true)}
                      )
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min="0"
                  step="100"
                  value={capitalInicial}
                  onChange={(e) =>
                    setCapitalInicial(Math.max(0, Number(e.target.value) || 0))
                  }
                  className={inputClass}
                />
              </div>

              {/* Aporte mensual */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Aporte mensual (U$S)
                  </label>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(aporteMensual, "USD")}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="5000"
                  step="50"
                  value={Math.min(5000, aporteMensual)}
                  onChange={(e) => setAporteMensual(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
                <input
                  type="number"
                  min="0"
                  step="25"
                  value={aporteMensual}
                  onChange={(e) =>
                    setAporteMensual(Math.max(0, Number(e.target.value) || 0))
                  }
                  className={inputClass}
                />
              </div>

              {/* Tasa real anual */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Tasa real anual (% sobre inflación USD)
                  </label>
                  <div className="flex items-center gap-1">
                    {[5, 7, 9].map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setTasaReal(r)}
                        className={cn(
                          "rounded-md px-1.5 py-0.5 font-mono-num text-[11px] font-semibold",
                          tasaReal === r
                            ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                            : "bg-[#eceae3] text-[#49505b] dark:bg-[#171d29] dark:text-[#9ca3af]"
                        )}
                      >
                        {r}%
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  type="range"
                  min="0"
                  max="15"
                  step="0.5"
                  value={Math.min(15, tasaReal)}
                  onChange={(e) => setTasaReal(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              {/* Capitalización: Mensual / Anual */}
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Capitalización
                </label>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/60 p-1 dark:border-[#2a3446] dark:bg-[#171d29]">
                  {(
                    [
                      { id: "MENSUAL" as const, label: "Mensual" },
                      { id: "ANUAL" as const, label: "Anual" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCapitalizacion(opt.id)}
                      className={cn(
                        "rounded-lg py-1.5 text-xs font-semibold transition",
                        capitalizacion === opt.id
                          ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                          : "text-[#49505b] dark:text-[#9ca3af]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Horizonte en años */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Horizonte de inversión
                  </label>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {anios} años
                  </span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="45"
                  step="1"
                  value={Math.min(45, anios)}
                  onChange={(e) => setAnios(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              {/* Gasto mensual objetivo y SWR */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Gasto objetivo (U$S/mes)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={gastoMensual}
                    onChange={(e) =>
                      setGastoMensual(Math.max(0, Number(e.target.value) || 0))
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Tasa de retiro SWR (%)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    step="0.25"
                    value={swrPct}
                    onChange={(e) =>
                      setSwrPct(Math.max(0.5, Number(e.target.value) || 4))
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              {/* Ingreso pasivo extra + Volatilidad Monte Carlo */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Ingreso pasivo extra (U$S/mes)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={ingresoPasivoExtra}
                    onChange={(e) =>
                      setIngresoPasivoExtra(
                        Math.max(0, Number(e.target.value) || 0)
                      )
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Volatilidad anual σ (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    step="1"
                    value={volatilidadAnual}
                    onChange={(e) =>
                      setVolatilidadAnual(
                        Math.max(0, Math.min(80, Number(e.target.value) || 0))
                      )
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* AUTOCOMPLETAR CON DATOS REALES DE FINANZAS */}
          <Card>
            <CardContent className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
                    <Link2 className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                      Autocompletar con tus datos de Finanzas
                    </p>
                    <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Usa tu promedio real del espacio Personal sin modificar nada.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] p-0.5 text-[11px] font-semibold dark:border-[#2a3446] dark:bg-[#171d29]">
                  {([3, 6, 12] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWindowMonths(m)}
                      className={cn(
                        "rounded-md px-2 py-0.5 transition",
                        windowMonths === m
                          ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                          : "text-[#49505b] dark:text-[#9ca3af]"
                      )}
                    >
                      {m}M
                    </button>
                  ))}
                </div>
              </div>

              {financeLoading ? (
                <p className="flex items-center gap-1.5 text-xs text-[#747b88]">
                  <Loader2 className="h-3 w-3 animate-spin" /> Calculando
                  promedios de los últimos {windowMonths} meses...
                </p>
              ) : financeMetrics && financeMetrics.monthsWithData > 0 ? (
                <div className="space-y-2">
                  <div className="space-y-1.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#49505b] dark:text-[#9ca3af]">
                        Ahorro prom. ({financeMetrics.monthsWithData}m):{" "}
                        <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(financeMetrics.avgMonthlySavingsUsd, "USD")}/mes
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        <ArrowRight className="h-3 w-3" /> Aporte mensual
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-[#e2dfd6] pt-1.5 dark:border-[#1f2735]">
                      <span className="text-[#49505b] dark:text-[#9ca3af]">
                        Gasto prom. ({financeMetrics.monthsWithData}m):{" "}
                        <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(financeMetrics.avgMonthlyExpenseUsd, "USD")}/mes
                        </strong>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                        <ArrowRight className="h-3 w-3" /> Gasto objetivo
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyFinanceBridge}
                    className="w-full rounded-xl bg-[#111318] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    Cargar estos valores en el simulador
                  </button>
                </div>
              ) : (
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  Todavía no hay movimientos suficientes en tu espacio Personal
                  para los últimos {windowMonths} meses.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* COLUMNA DERECHA: RESULTADO HERO + GRÁFICO + SENSIBILIDAD */}
        <div className="space-y-5 lg:col-span-7">
          {/* HERO LEDGER DE RETIRO */}
          <Card className="overflow-hidden">
            <div className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
              <div className="space-y-4 p-5 sm:p-6">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                      Capital proyectado en {anios} años ({tasaReal}% anual ·{" "}
                      {capitalizacion === "ANUAL"
                        ? "capitalización anual"
                        : "capitalización mensual"}
                      )
                    </span>
                    <Badge
                      variant={
                        projection.reachesGoalInHorizon
                          ? "success"
                          : projection.yearsToGoal !== null
                            ? "info"
                            : "warning"
                      }
                    >
                      {projection.yearsToGoal === 0
                        ? "Objetivo ya alcanzado"
                        : projection.yearsToGoal !== null
                          ? `Alcanzás tu objetivo en ${projection.yearsToGoal} años`
                          : "Ajustá aporte o plazo para llegar"}
                    </Badge>
                  </div>

                  <p className="font-mono-num mt-2 text-3xl font-extrabold tracking-tight text-[#111318] sm:text-4xl dark:text-[#f3f4f6]">
                    {formatMoney(projection.capitalFinalUsd, "USD")}
                  </p>
                  <p className="font-mono-num mt-1 text-xs text-[#747b88] dark:text-[#9ca3af]">
                    Renta mensual estimada ({swrPct}% anual):{" "}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      {formatMoney(projection.rentaMensualFinalUsd, "USD")}/mes
                    </strong>{" "}
                    · ≈ {formatMoney(projection.rentaMensualFinalUsd * refFx, "ARS")}
                  </p>
                </div>

                {projection.capitalObjetivoUsd > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#49505b] dark:text-[#9ca3af]">
                        Cobertura de tu gasto objetivo (
                        {formatMoney(gastoMensual, "USD")}/mes)
                      </span>
                      <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {projection.coveragePct.toFixed(0)}%
                      </span>
                    </div>
                    <ProgressBar
                      value={projection.capitalFinalUsd}
                      max={projection.capitalObjetivoUsd}
                      colorClass={
                        projection.reachesGoalInHorizon
                          ? "bg-emerald-500"
                          : "bg-indigo-500"
                      }
                    />
                  </div>
                )}
              </div>

              {/* DESGLOSE LEDGER CON TOTAL ACUMULADO */}
              <div className="divide-y divide-[#e2dfd6] bg-[#faf9f6]/60 px-5 py-4 sm:px-6 dark:divide-[#1f2735] dark:bg-[#171d29]/40">
                <div className="flex items-center justify-between pb-2.5 text-xs">
                  <span className="text-[#747b88] dark:text-[#9ca3af]">
                    Capital aportado de tu bolsillo
                  </span>
                  <span className="font-mono-num text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(projection.totalAportadoUsd, "USD")}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <span className="block text-[#747b88] dark:text-[#9ca3af]">
                      Interés compuesto generado
                    </span>
                    <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {projection.pctInteresSobreFinal.toFixed(1)}% del capital final
                    </span>
                  </div>
                  <span className="font-mono-num text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    +{formatMoney(projection.totalInteresUsd, "USD")}
                  </span>
                </div>

                <div className="flex items-center justify-between py-2.5 text-xs">
                  <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                    Total acumulado
                  </span>
                  <span className="font-mono-num text-sm font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(projection.capitalFinalUsd, "USD")}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2.5 text-xs">
                  <div>
                    <span className="block text-[#747b88] dark:text-[#9ca3af]">
                      Capital necesario para retirarte
                    </span>
                    <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Gasto anual ÷ {swrPct}% (regla SWR)
                    </span>
                  </div>
                  <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(projection.capitalObjetivoUsd, "USD")}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* GRÁFICO DE ÁREA APILADA + MONTE CARLO */}
          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {chartView === "DETERMINISTICO"
                    ? "Capital aportado vs. Interés compuesto"
                    : `Simulación Monte Carlo (${monteCarlo.simulations} rutas · σ ${monteCarlo.volatilidadAnualPct}%)`}
                </h3>
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  {chartView === "DETERMINISTICO"
                    ? "Evolución en dólares reales a poder adquisitivo de hoy."
                    : `Tasa de éxito retiro (30 años): ${monteCarlo.drawdownSurvivalPct}% · Prob. meta al retiro: ${monteCarlo.successGoalAtRetirementPct}%`}
                </p>
              </div>
              <div className="flex shrink-0 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] p-0.5 text-[11px] font-semibold dark:border-[#2a3446] dark:bg-[#171d29]">
                {(
                  [
                    { id: "DETERMINISTICO", label: "Base" },
                    { id: "MONTE_CARLO", label: "Monte Carlo" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setChartView(t.id)}
                    className={cn(
                      "rounded-md px-2.5 py-1 transition",
                      chartView === t.id
                        ? "bg-[#111318] text-white dark:bg-indigo-500"
                        : "text-[#5e6573] dark:text-[#9ca3af]"
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-[11px]">
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2 dark:border-[#242e40] dark:bg-[#171d29]">
                  <span className="block text-[#747b88]">Pesimista (P10)</span>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(monteCarlo.p10FinalUsd, "USD", true)}
                  </span>
                </div>
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2 dark:border-indigo-900/50 dark:bg-indigo-950/40">
                  <span className="block text-indigo-700 dark:text-indigo-300">
                    Mediana (P50) · Éxito {monteCarlo.drawdownSurvivalPct}%
                  </span>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(monteCarlo.medianFinalUsd, "USD", true)}
                  </span>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 dark:border-emerald-900/50 dark:bg-emerald-950/40">
                  <span className="block text-emerald-700 dark:text-emerald-300">
                    Optimista (P90)
                  </span>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(monteCarlo.p90FinalUsd, "USD", true)}
                  </span>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  {chartView === "DETERMINISTICO" ? (
                    <AreaChart
                      data={projection.points}
                      margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border-subtle)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="year"
                        tickFormatter={(v) => `A${v}`}
                        tick={{ fontSize: 11, fill: "#747b88" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => formatMoney(Number(v), "USD", true)}
                        tick={{ fontSize: 11, fill: "#747b88" }}
                        axisLine={false}
                        tickLine={false}
                        width={74}
                      />
                      <Tooltip
                        labelFormatter={(yr) => `Año ${yr}`}
                        formatter={(val, name) => [
                          formatMoney(Number(val) || 0, "USD"),
                          name === "capitalAportadoUsd"
                            ? "Capital aportado"
                            : "Interés compuesto",
                        ]}
                        contentStyle={{
                          borderRadius: "12px",
                          border: "1px solid var(--border-subtle)",
                          backgroundColor: "var(--bg-surface)",
                          color: "var(--text-primary)",
                          fontSize: "12px",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="capitalAportadoUsd"
                        stackId="1"
                        stroke="#4f46e5"
                        fill="#4f46e5"
                        fillOpacity={0.22}
                        strokeWidth={2}
                      />
                      <Area
                        type="monotone"
                        dataKey="interesCompuestoUsd"
                        stackId="1"
                        stroke="#10b981"
                        fill="#10b981"
                        fillOpacity={0.35}
                        strokeWidth={2}
                      />
                      {projection.capitalObjetivoUsd > 0 && (
                        <ReferenceLine
                          y={projection.capitalObjetivoUsd}
                          stroke="#f59e0b"
                          strokeDasharray="4 4"
                          label={{
                            value: "Objetivo FIRE",
                            position: "insideTopRight",
                            fill: "#d97706",
                            fontSize: 11,
                          }}
                        />
                      )}
                    </AreaChart>
                  ) : (
                    <AreaChart
                      data={monteCarlo.points}
                      margin={{ top: 10, right: 12, left: 0, bottom: 0 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="var(--border-subtle)"
                        vertical={false}
                      />
                      <XAxis
                        dataKey="year"
                        tickFormatter={(v) => `A${v}`}
                        tick={{ fontSize: 11, fill: "#747b88" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tickFormatter={(v) => formatMoney(Number(v), "USD", true)}
                        tick={{ fontSize: 11, fill: "#747b88" }}
                        axisLine={false}
                        tickLine={false}
                        width={74}
                      />
                      <Tooltip
                        labelFormatter={(yr) => `Año ${yr}`}
                        formatter={(val, name) => [
                          formatMoney(Number(val) || 0, "USD"),
                          name === "p90Usd"
                            ? "P90 Optimista"
                            : name === "p50Usd"
                              ? "P50 Mediana"
                              : "P10 Pesimista",
                        ]}
                        contentStyle={{
                          borderRadius: "12px",
                          border: "1px solid var(--border-subtle)",
                          backgroundColor: "var(--bg-surface)",
                          color: "var(--text-primary)",
                          fontSize: "12px",
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="p90Usd"
                        stroke="#10b981"
                        fill="#10b981"
                        fillOpacity={0.14}
                        strokeWidth={1.5}
                      />
                      <Area
                        type="monotone"
                        dataKey="p50Usd"
                        stroke="#4f46e5"
                        fill="#4f46e5"
                        fillOpacity={0.22}
                        strokeWidth={2.5}
                      />
                      <Area
                        type="monotone"
                        dataKey="p10Usd"
                        stroke="#f59e0b"
                        fill="#f59e0b"
                        fillOpacity={0.12}
                        strokeWidth={1.5}
                      />
                      {monteCarlo.capitalObjetivoUsd > 0 && (
                        <ReferenceLine
                          y={monteCarlo.capitalObjetivoUsd}
                          stroke="#f59e0b"
                          strokeDasharray="4 4"
                          label={{
                            value: "Objetivo FIRE",
                            position: "insideTopRight",
                            fill: "#d97706",
                            fontSize: 11,
                          }}
                        />
                      )}
                    </AreaChart>
                  )}
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* COMPARADOR 3 ESCENARIOS */}
          <Card>
            <CardHeader className="pb-2">
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Sensibilidad por rendimiento real
              </h3>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {projection.sensitivity.map((row) => (
                <div
                  key={row.label}
                  className={cn(
                    "rounded-xl border p-3 text-xs",
                    row.label === "Base"
                      ? "border-indigo-300 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/30"
                      : "border-[#e2dfd6] bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#171d29]"
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {row.label}
                    </span>
                    <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {row.tasaRealAnualPct}% real
                    </span>
                  </div>
                  <p className="font-mono-num mt-1.5 text-sm font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(row.capitalFinalUsd, "USD", true)}
                  </p>
                  <p className="font-mono-num mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                    {formatMoney(row.rentaMensualFinalUsd, "USD")}/mes
                  </p>
                  <p className="mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    {row.yearsToGoal !== null
                      ? `Objetivo en ${row.yearsToGoal} años`
                      : "Supera 60 años"}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ESCENARIOS GUARDADOS */}
      <Card>
        <CardHeader>
          <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            Escenarios guardados ({retirementScenarios.length})
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Guardá distintos planes (ej. Plan base, Ahorro agresivo) para
            compararlos cuando quieras.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              placeholder="Nombre del escenario (ej: Plan base)"
              value={scenarioName}
              onChange={(e) => setScenarioName(e.target.value)}
              className="flex-1 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] outline-none focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={savingScenario}
                onClick={() => handleSaveScenario(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                <Save className="h-3.5 w-3.5" />
                {activeScenarioId ? "Actualizar" : "Guardar"}
              </button>
              {activeScenarioId && (
                <button
                  type="button"
                  disabled={savingScenario}
                  onClick={() => handleSaveScenario(true)}
                  className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                >
                  Guardar como nuevo
                </button>
              )}
            </div>
          </div>

          {retirementScenarios.length > 0 && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {retirementScenarios.map((sc) => {
                const isSelected = sc.id === activeScenarioId;
                const isConfirming = confirmDeleteId === sc.id;
                return (
                  <div
                    key={sc.id}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs transition",
                      isSelected
                        ? "border-indigo-400 bg-indigo-50/50 dark:border-indigo-700 dark:bg-indigo-950/30"
                        : "border-[#e2dfd6] bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#171d29]"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadScenario(sc)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="truncate font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {sc.nombre}
                      </p>
                      <p className="font-mono-num truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        {formatMoney(sc.aporte_mensual_usd, "USD")}/m ·{" "}
                        {sc.tasa_real_anual_pct}% · {sc.anios}a ·{" "}
                        {sc.capitalizacion === "ANUAL" ? "Anual" : "Mensual"}
                      </p>
                    </button>

                    {isConfirming ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteRetirementScenario(sc.id);
                          if (activeScenarioId === sc.id) {
                            setActiveScenarioId(null);
                          }
                          setConfirmDeleteId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white"
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(sc.id)}
                        title="Eliminar escenario"
                        className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* TABLA ANUAL COLAPSABLE */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setShowAnnualTable((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
        >
          {showAnnualTable ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          Ver tabla año por año ({projection.points.length - 1} años)
        </button>

        {showAnnualTable && (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e2dfd6] bg-[#faf9f6] text-[11px] font-semibold text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]/60 dark:text-[#9ca3af]">
                    <th className="px-4 py-2.5">Año</th>
                    <th className="px-4 py-2.5 text-right">Aportado</th>
                    <th className="px-4 py-2.5 text-right">Interés compuesto</th>
                    <th className="px-4 py-2.5 text-right">Capital total</th>
                    <th className="px-4 py-2.5 text-right">Renta mensual</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                  {projection.points.slice(1).map((pt) => (
                    <tr
                      key={pt.year}
                      className={cn(
                        pt.objetivoAlcanzado &&
                          "bg-emerald-50/40 dark:bg-emerald-950/20"
                      )}
                    >
                      <td className="font-mono-num px-4 py-2 font-semibold">
                        Año {pt.year}
                      </td>
                      <td className="font-mono-num px-4 py-2 text-right">
                        {formatMoney(pt.capitalAportadoUsd, "USD")}
                      </td>
                      <td className="font-mono-num px-4 py-2 text-right text-emerald-700 dark:text-emerald-400">
                        +{formatMoney(pt.interesCompuestoUsd, "USD")}
                      </td>
                      <td className="font-mono-num px-4 py-2 text-right font-bold">
                        {formatMoney(pt.saldoTotalUsd, "USD")}
                      </td>
                      <td className="font-mono-num px-4 py-2 text-right">
                        {formatMoney(pt.rentaMensualEstimadaUsd, "USD")}/mes
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
