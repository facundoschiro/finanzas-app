"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronRight,
  Flame,
  PiggyBank,
  RefreshCw,
  Search,
  TrendingDown,
  TrendingUp,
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
import { ProjectionAndUsdCharts } from "@/components/dashboard/projection-and-usd-charts";
import { Badge, Card, CardContent, CardHeader, Modal } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import {
  calculateHistoricalAnalytics,
  calculateItemInflationEvolution,
  type HistoricalQuadrantKey,
} from "@/lib/finance/historical-analytics";
import {
  addMonthsToPeriod,
  formatDateDisplay,
  formatMoney,
  formatPeriodLabel,
  formatPeriodLong,
} from "@/lib/utils";
import type { HistoricalValuationMode } from "@/types/finance";

type RangePreset = "1M" | "3M" | "6M" | "12M" | "YTD" | "CUSTOM";

const QUADRANT_LABELS: Record<HistoricalQuadrantKey, string> = {
  FIJO_NECESARIO: "Fijo Necesario",
  VAR_NECESARIO: "Variable Necesario",
  FIJO_EVITABLE: "Fijo Evitable",
  VAR_EVITABLE: "Variable Evitable",
};

type InspectedAnalyticsTarget =
  | { kind: "CATEGORY"; categoryId: string }
  | { kind: "QUADRANT"; quadrant: HistoricalQuadrantKey };

export function HistoryView() {
  const {
    state,
    activeWorkspace,
    selectedPeriod,
    currentFxRate,
    theme,
    inflationLoading,
    refreshInflationRates,
    upsertInflationRate,
    updateTransactionCategory,
    updateInstallmentPlanCategory,
    navigateToTransactionsWithFilter,
  } = useFinance();

  const [preset, setPreset] = useState<RangePreset>("6M");
  const [customStart, setCustomStart] = useState(() =>
    addMonthsToPeriod(selectedPeriod, -5)
  );
  const [customEnd, setCustomEnd] = useState(selectedPeriod);
  const [valuationMode, setValuationMode] =
    useState<HistoricalValuationMode>("ARS_REAL_HOY");
  const [showAllCategories, setShowAllCategories] = useState(false);
  const [inspectedTarget, setInspectedTarget] =
    useState<InspectedAnalyticsTarget | null>(null);
  const [quadrantSubCategoryId, setQuadrantSubCategoryId] = useState<string | null>(
    null
  );

  // Lupita de Inflación
  const [lupitaCategoryId, setLupitaCategoryId] = useState<string>("");
  const [lupitaSearch, setLupitaSearch] = useState<string>("");

  const { startPeriod, endPeriod } = useMemo(() => {
    if (preset === "CUSTOM") {
      return {
        startPeriod: customStart <= customEnd ? customStart : customEnd,
        endPeriod: customEnd,
      };
    }
    if (preset === "1M") {
      return {
        startPeriod: selectedPeriod,
        endPeriod: selectedPeriod,
      };
    }
    if (preset === "3M") {
      return {
        startPeriod: addMonthsToPeriod(selectedPeriod, -2),
        endPeriod: selectedPeriod,
      };
    }
    if (preset === "6M") {
      return {
        startPeriod: addMonthsToPeriod(selectedPeriod, -5),
        endPeriod: selectedPeriod,
      };
    }
    if (preset === "12M") {
      return {
        startPeriod: addMonthsToPeriod(selectedPeriod, -11),
        endPeriod: selectedPeriod,
      };
    }
    // YTD
    return {
      startPeriod: `${selectedPeriod.slice(0, 4)}-01`,
      endPeriod: selectedPeriod,
    };
  }, [preset, customStart, customEnd, selectedPeriod]);

  const analytics = useMemo(
    () =>
      calculateHistoricalAnalytics({
        workspace: activeWorkspace,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        categories: state.categories,
        cards: state.creditCards,
        statementOverrides: state.cardStatementOverrides,
        inflationRates: state.inflationRates,
        startPeriod,
        endPeriod,
        valuationMode,
        currentFxRate,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.categories,
      state.creditCards,
      state.cardStatementOverrides,
      state.inflationRates,
      startPeriod,
      endPeriod,
      valuationMode,
      currentFxRate,
    ]
  );

  const catColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of state.categories) map.set(c.id, c.color);
    map.set("general", "#64748b");
    map.set("card_tax", "#0ea5e9");
    return map;
  }, [state.categories]);

  const inspectedModalData = useMemo(() => {
    if (!inspectedTarget) return null;

    if (inspectedTarget.kind === "CATEGORY") {
      const items = analytics.expenseItems.filter(
        (item) => item.categoryId === inspectedTarget.categoryId
      );
      const total = items.reduce((acc, i) => acc + i.montoValuado, 0);
      const totalUsd = items.reduce((acc, i) => acc + i.montoUsd, 0);
      const catEntry = analytics.categoryTotals.find(
        (c) => c.categoryId === inspectedTarget.categoryId
      );
      const title =
        catEntry?.nombre ??
        (inspectedTarget.categoryId === "card_tax"
          ? "Impuestos y cargos tarjeta"
          : inspectedTarget.categoryId === "general"
            ? "General / Otros"
            : state.categories.find((c) => c.id === inspectedTarget.categoryId)
                ?.nombre ?? "Categoría");

      return {
        kind: "CATEGORY" as const,
        categoryId: inspectedTarget.categoryId,
        title,
        total,
        totalUsd,
        pctDelGasto:
          analytics.totals.egresos > 0
            ? Number(((total / analytics.totals.egresos) * 100).toFixed(1))
            : 0,
        categories: [] as Array<{
          categoryId: string;
          nombre: string;
          color: string;
          total: number;
          pct: number;
        }>,
        visibleItems: items,
        totalItemsCount: items.length,
      };
    }

    const qItems = analytics.expenseItems.filter(
      (item) => item.quadrant === inspectedTarget.quadrant
    );
    const total = qItems.reduce((acc, i) => acc + i.montoValuado, 0);
    const totalUsd = qItems.reduce((acc, i) => acc + i.montoUsd, 0);
    const byCategory = new Map<
      string,
      { categoryId: string; nombre: string; color: string; total: number }
    >();
    for (const item of qItems) {
      const prev = byCategory.get(item.categoryId) ?? {
        categoryId: item.categoryId,
        nombre: item.categoryName,
        color: catColorMap.get(item.categoryId) ?? "#64748b",
        total: 0,
      };
      prev.total += item.montoValuado;
      byCategory.set(item.categoryId, prev);
    }

    const categories = Array.from(byCategory.values())
      .map((c) => ({
        ...c,
        pct: total > 0 ? Math.round((c.total / total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const visibleItems = quadrantSubCategoryId
      ? qItems.filter((item) => item.categoryId === quadrantSubCategoryId)
      : qItems;

    return {
      kind: "QUADRANT" as const,
      quadrant: inspectedTarget.quadrant,
      title: QUADRANT_LABELS[inspectedTarget.quadrant],
      total,
      totalUsd,
      pctDelGasto:
        analytics.totals.egresos > 0
          ? Number(((total / analytics.totals.egresos) * 100).toFixed(1))
          : 0,
      categories,
      visibleItems,
      totalItemsCount: qItems.length,
    };
  }, [
    inspectedTarget,
    quadrantSubCategoryId,
    analytics.expenseItems,
    analytics.categoryTotals,
    analytics.totals.egresos,
    state.categories,
    catColorMap,
  ]);

  const lupita = useMemo(
    () =>
      calculateItemInflationEvolution({
        workspace: activeWorkspace,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        inflationRates: state.inflationRates,
        startPeriod,
        endPeriod,
        currentFxRate,
        categoryId: lupitaCategoryId || null,
        searchQuery: lupitaSearch,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.inflationRates,
      startPeriod,
      endPeriod,
      currentFxRate,
      lupitaCategoryId,
      lupitaSearch,
    ]
  );

  const cur = analytics.displayCurrency;
  const isDark = theme === "dark";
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
  };

  return (
    <div className="space-y-6">
      {/* CONTROLES DE PERÍODO Y MODO DE VALUACIÓN */}
      <Card>
        <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:pt-5">
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:gap-2">
            {(
              [
                { id: "1M", label: "1 mes" },
                { id: "3M", label: "3 meses" },
                { id: "6M", label: "6 meses" },
                { id: "12M", label: "12 meses" },
                { id: "YTD", label: "Este año" },
                { id: "CUSTOM", label: "Personalizado" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPreset(p.id)}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  preset === p.id
                    ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                    : "border border-[#e2dfd6] bg-[#faf9f6] text-[#49505b] hover:bg-[#eceae3] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                }`}
              >
                {p.label}
              </button>
            ))}

            {preset === "CUSTOM" && (
              <div className="flex shrink-0 items-center gap-1.5">
                <input
                  type="month"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="font-mono-num rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1 text-xs dark:border-[#2a3446] dark:bg-[#171d29]"
                />
                <span className="text-xs text-[#747b88]">a</span>
                <input
                  type="month"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="font-mono-num rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1 text-xs dark:border-[#2a3446] dark:bg-[#171d29]"
                />
              </div>
            )}
          </div>

          {/* SWITCH TRIPLE DE VALUACIÓN */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid w-full grid-cols-3 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-1 sm:flex sm:w-auto dark:border-[#1f2735] dark:bg-[#0d1118]">
              {(
                [
                  { id: "ARS_NOMINAL", label: "ARS Nominales", shortLabel: "Nominal" },
                  { id: "ARS_REAL_HOY", label: "ARS de Hoy (IPC)", shortLabel: "IPC Hoy" },
                  { id: "USD_CONSTANTE", label: "USD Constantes", shortLabel: "USD" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setValuationMode(m.id)}
                  className={`rounded-lg px-2 py-1.5 text-center text-xs font-semibold transition sm:px-2.5 ${
                    valuationMode === m.id
                      ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                      : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                  }`}
                >
                  <span className="sm:hidden">{m.shortLabel}</span>
                  <span className="hidden sm:inline">{m.label}</span>
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => refreshInflationRates()}
              className="flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
              title="Consultar IPC INDEC desde ArgentinaDatos"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${inflationLoading ? "animate-spin" : ""}`}
              />
              IPC INDEC
            </button>
          </div>
        </CardContent>
      </Card>

      {/* AVISO CONTEXTUAL DEL MODO DE VALUACIÓN */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-white px-4 py-2.5 text-xs text-[#49505b] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#9ca3af]">
        <span>
          Ventana:{" "}
          <strong className="text-[#111318] dark:text-[#f3f4f6]">
            {startPeriod === endPeriod
              ? formatPeriodLong(startPeriod)
              : `${formatPeriodLong(startPeriod)} → ${formatPeriodLong(endPeriod)}`}
          </strong>{" "}
          (
          {analytics.months.length === 1
            ? "1 mes"
            : `${analytics.months.length} meses`}
          ) · Valuación:{" "}
          <strong className="text-[#111318] dark:text-[#f3f4f6]">
            {valuationMode === "ARS_REAL_HOY"
              ? `Pesos ajustados al poder de compra de ${formatPeriodLong(endPeriod)}`
              : valuationMode === "USD_CONSTANTE"
                ? "Dólares constantes (tipo de cambio histórico por mes)"
                : "Pesos nominales históricos"}
          </strong>
        </span>
        <Badge variant="info">
          Inflación acumulada del período: +{analytics.inflacionAcumuladaPct}%
        </Badge>
      </div>

      {/* 4 KPIs ACUMULADOS DEL PERÍODO */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <Card>
          <CardContent className="p-3.5 pt-4 sm:p-5 sm:pt-5">
            <span className="text-[11px] font-medium text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
              Ingresos acumulados
            </span>
            <p className="font-mono-num mt-1 text-lg font-bold text-[#111318] sm:mt-1.5 sm:text-2xl dark:text-[#f3f4f6]">
              {formatMoney(analytics.totals.ingresos, cur)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5 pt-4 sm:p-5 sm:pt-5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
                Ahorro acumulado
              </span>
              <PiggyBank className="h-3.5 w-3.5 shrink-0 text-emerald-600 sm:h-4 sm:w-4 dark:text-emerald-400" />
            </div>
            <p className="font-mono-num mt-1 text-lg font-bold text-emerald-700 sm:mt-1.5 sm:text-2xl dark:text-emerald-400">
              {formatMoney(analytics.totals.ahorro, cur)}
            </p>
            <p className="mt-1 text-[10px] text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
              Tasa:{" "}
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {analytics.totals.tasaAhorroPromedioPct}%
              </strong>{" "}
              (meta {activeWorkspace.pct_ahorro}%)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-3.5 pt-4 sm:p-5 sm:pt-5">
            <span className="text-[11px] font-medium text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
              Egresos acumulados
            </span>
            <p className="font-mono-num mt-1 text-lg font-bold text-[#111318] sm:mt-1.5 sm:text-2xl dark:text-[#f3f4f6]">
              {formatMoney(analytics.totals.egresos, cur)}
            </p>
          </CardContent>
        </Card>

        <Card className="border-amber-300/80 dark:border-amber-800/70">
          <CardContent className="p-3.5 pt-4 sm:p-5 sm:pt-5">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-semibold text-amber-800 sm:text-xs dark:text-amber-300">
                Evitables / Hormiga
              </span>
              <Flame className="h-3.5 w-3.5 shrink-0 text-amber-600 sm:h-4 sm:w-4 dark:text-amber-400" />
            </div>
            <p className="font-mono-num mt-1 text-lg font-bold text-rose-600 sm:mt-1.5 sm:text-2xl dark:text-rose-400">
              {formatMoney(analytics.totals.evitablesTotal, cur)}
            </p>
            <p className="mt-1 text-[10px] text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {analytics.totals.evitablesPctDelGasto}%
              </strong>{" "}
              del gasto ·{" "}
              <span className="font-mono-num">
                {formatMoney(analytics.totals.evitablesUsd, "USD")}
              </span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* GRÁFICO EVOLUCIÓN MENSUAL + ACUMULADO MATRIZ 2x2 / CATEGORÍAS */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Evolución mes a mes ({cur === "USD" ? "USD Constantes" : valuationMode === "ARS_REAL_HOY" ? "ARS Ajustados por IPC" : "ARS Nominales"})
            </h2>
          </CardHeader>
          <CardContent>
            <div className="h-72 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.months}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                  <XAxis dataKey="label" tick={chartTickStyle} stroke={chartGridStroke} />
                  <YAxis
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    tickFormatter={(v) =>
                      cur === "USD"
                        ? `$${v}`
                        : v >= 1000000
                          ? `${(v / 1000000).toFixed(1)}M`
                          : `${Math.round(v / 1000)}k`
                    }
                  />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(val) => formatMoney(Number(val ?? 0), cur)}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                  <Bar
                    dataKey="ingresos"
                    name="Ingresos"
                    fill={isDark ? "#34d399" : "#059669"}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="egresos"
                    name="Egresos"
                    fill={isDark ? "#fb7185" : "#e11d48"}
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="ahorro"
                    name="Ahorro"
                    fill={isDark ? "#818cf8" : "#4f46e5"}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              En qué se fue el dinero (
              {analytics.months.length === 1
                ? "1 mes"
                : `${analytics.months.length} meses`}
              )
            </h3>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {(
                [
                  {
                    key: "FIJO_NECESARIO" as HistoricalQuadrantKey,
                    label: "Fijo Necesario",
                    val: analytics.quadrantTotals.fijoNecesario,
                  },
                  {
                    key: "VAR_NECESARIO" as HistoricalQuadrantKey,
                    label: "Variable Necesario",
                    val: analytics.quadrantTotals.variableNecesario,
                  },
                  {
                    key: "FIJO_EVITABLE" as HistoricalQuadrantKey,
                    label: "Fijo Evitable",
                    val: analytics.quadrantTotals.fijoEvitable,
                  },
                  {
                    key: "VAR_EVITABLE" as HistoricalQuadrantKey,
                    label: "Variable Evitable",
                    val: analytics.quadrantTotals.variableEvitable,
                  },
                ] as const
              ).map((q) => (
                <button
                  key={q.key}
                  type="button"
                  onClick={() => {
                    setQuadrantSubCategoryId(null);
                    setInspectedTarget({ kind: "QUADRANT", quadrant: q.key });
                  }}
                  className="group cursor-pointer rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-left transition hover:border-[#111318]/40 hover:bg-white dark:border-[#1f2735] dark:bg-[#171d29] dark:hover:border-slate-500 dark:hover:bg-[#1b2230]"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                      {q.label}
                    </span>
                    <ChevronRight className="h-3 w-3 text-[#747b88] opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100 dark:text-[#9ca3af]" />
                  </div>
                  <p className="font-mono-num mt-1 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(q.val, cur)}
                  </p>
                </button>
              ))}
            </div>

            <div className="space-y-1 border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
              {(showAllCategories
                ? analytics.categoryTotals
                : analytics.categoryTotals.slice(0, 5)
              ).map((cat) => (
                <button
                  key={cat.categoryId}
                  type="button"
                  onClick={() => {
                    setQuadrantSubCategoryId(null);
                    setInspectedTarget({
                      kind: "CATEGORY",
                      categoryId: cat.categoryId,
                    });
                  }}
                  className="group -mx-1.5 flex w-[calc(100%+0.75rem)] cursor-pointer flex-col gap-1 rounded-lg px-1.5 py-1.5 text-left text-xs transition hover:bg-[#faf9f6] dark:hover:bg-[#171d29]"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 font-medium text-[#111318] dark:text-[#f3f4f6]">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="truncate">{cat.nombre}</span>
                      <ChevronRight className="h-3 w-3 shrink-0 text-[#747b88] opacity-0 transition group-hover:opacity-100 dark:text-[#9ca3af]" />
                    </span>
                    <span className="font-mono-num shrink-0 text-[#49505b] dark:text-[#d1d5db]">
                      {formatMoney(cat.total, cur)} ({cat.pctDelGasto}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#171d29]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, cat.pctDelGasto)}%`,
                        backgroundColor: cat.color,
                      }}
                    />
                  </div>
                </button>
              ))}

              {analytics.categoryTotals.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllCategories((v) => !v)}
                  className="mt-1 text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                >
                  {showAllCategories
                    ? "Ver top 5"
                    : `Ver todas (${analytics.categoryTotals.length})`}
                </button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* LUPITA DE INFLACIÓN: COMPARADOR PUNTA A PUNTA */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Lupita de inflación (comparador punta a punta)
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "Sueldo", search: "sueldo", cat: "" },
              { label: "Supermercado", search: "", cat: "cat-super" },
              { label: "Salidas", search: "", cat: "cat-salidas" },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setLupitaSearch(chip.search);
                  setLupitaCategoryId(chip.cat);
                }}
                className="rounded-full border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1 text-xs font-semibold text-[#49505b] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-[#747b88]" />
              <input
                type="text"
                placeholder="Buscar ítem (ej: alquiler, prepaga, sueldo)..."
                value={lupitaSearch}
                onChange={(e) => setLupitaSearch(e.target.value)}
                className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2 pr-3 pl-9 text-xs text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              />
            </div>

            <select
              value={lupitaCategoryId}
              onChange={(e) => setLupitaCategoryId(e.target.value)}
              className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="">Todas las categorías</option>
              {state.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>

          {!lupita.hasComparison ? (
            <p className="rounded-xl border border-dashed border-[#e2dfd6] p-4 text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
              Se necesitan al menos 2 meses con registros coincidentes en el rango para comparar punta a punta.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-5 lg:grid-cols-1">
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                    Punta nominal ({lupita.firstPeriod} → {lupita.lastPeriod})
                  </span>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="font-mono-num text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                      {formatMoney(lupita.firstArsNominal, "ARS")} →{" "}
                      {formatMoney(lupita.lastArsNominal, "ARS")}
                    </span>
                    <Badge
                      variant={
                        lupita.variacionNominalPct >= 0 ? "info" : "success"
                      }
                    >
                      {lupita.variacionNominalPct >= 0 ? "+" : ""}
                      {lupita.variacionNominalPct}%
                    </Badge>
                  </div>
                </div>

                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                    Variación real vs. IPC ({lupita.inflacionPeriodoPct}% acum.)
                  </span>
                  <div className="mt-1 flex items-center justify-between">
                    <span className="text-xs text-[#49505b] dark:text-[#d1d5db]">
                      Base ajustada:{" "}
                      <strong className="font-mono-num">
                        {formatMoney(lupita.firstArsRealHoy, "ARS")}
                      </strong>
                    </span>
                    <span
                      className={`font-mono-num flex items-center gap-1 text-sm font-bold ${
                        lupita.variacionRealIpcPct >= 0
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-emerald-600 dark:text-emerald-400"
                      }`}
                    >
                      {lupita.variacionRealIpcPct >= 0 ? (
                        <TrendingUp className="h-3.5 w-3.5" />
                      ) : (
                        <TrendingDown className="h-3.5 w-3.5" />
                      )}
                      {lupita.variacionRealIpcPct >= 0 ? "+" : ""}
                      {lupita.variacionRealIpcPct}%
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                    Variación en USD constantes
                  </span>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="font-mono-num text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                      {formatMoney(lupita.firstUsd, "USD")} →{" "}
                      {formatMoney(lupita.lastUsd, "USD")}
                    </span>
                    <Badge variant="default">
                      {lupita.variacionUsdPct >= 0 ? "+" : ""}
                      {lupita.variacionUsdPct}% USD
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="h-60 w-full min-w-0 lg:col-span-7">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={lupita.series}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                    <XAxis dataKey="label" tick={chartTickStyle} stroke={chartGridStroke} />
                    <YAxis
                      tick={chartTickStyle}
                      stroke={chartGridStroke}
                      tickFormatter={(v) => `${Math.round(v / 1000)}k`}
                    />
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      formatter={(val) => formatMoney(Number(val ?? 0), "ARS")}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                    <Line
                      type="monotone"
                      dataKey="arsNominal"
                      name="ARS Nominales"
                      stroke={isDark ? "#38bdf8" : "#0284c7"}
                      strokeWidth={2}
                      dot={{ r: 3 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="arsRealHoy"
                      name="ARS Ajustados (IPC)"
                      stroke={isDark ? "#fbbf24" : "#d97706"}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* TABLA COMPACTA DE IPC EDITABLE */}
          <div className="border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
            <p className="mb-2 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              IPC mensual utilizado para el ajuste (editable manualmente si aún no cerró el mes):
            </p>
            <div className="flex flex-wrap gap-2">
              {analytics.months.map((m) => (
                <label
                  key={m.periodo}
                  className="flex items-center gap-1.5 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1 text-xs dark:border-[#2a3446] dark:bg-[#171d29]"
                >
                  <span className="font-mono-num text-[#747b88] dark:text-[#9ca3af]">
                    {m.label}:
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={m.ipcMensualPct}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        upsertInflationRate(m.periodo, val);
                      }
                    }}
                    className="font-mono-num w-12 bg-transparent text-right font-bold text-[#111318] focus:outline-none dark:text-[#f3f4f6]"
                  />
                  <span className="text-[11px] text-[#747b88]">%</span>
                </label>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* GRÁFICOS DE CUOTAS FUTURAS (12 MESES) Y EVOLUCIÓN EN USD CONSTANTES */}
      <ProjectionAndUsdCharts />

      {/* MODAL DETALLE DE CATEGORÍA O CUADRANTE 2×2 */}
      <Modal
        open={Boolean(inspectedModalData)}
        onClose={() => {
          setInspectedTarget(null);
          setQuadrantSubCategoryId(null);
        }}
        title={inspectedModalData?.title ?? ""}
        subtitle={
          inspectedModalData
            ? `${startPeriod === endPeriod ? formatPeriodLong(startPeriod) : `${formatPeriodLong(startPeriod)} → ${formatPeriodLong(endPeriod)}`} · ${inspectedModalData.totalItemsCount} ítems`
            : undefined
        }
        maxWidthClass="sm:max-w-2xl"
      >
        {inspectedModalData && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div>
                <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  Total acumulado
                </span>
                <p className="font-mono-num text-xl font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(inspectedModalData.total, cur)}
                </p>
              </div>
              <div className="text-right">
                <Badge variant="default">
                  {inspectedModalData.pctDelGasto}% del gasto
                </Badge>
                {cur === "ARS" && (
                  <p className="font-mono-num mt-1 text-xs text-[#747b88] dark:text-[#9ca3af]">
                    ≈ {formatMoney(inspectedModalData.totalUsd, "USD")}
                  </p>
                )}
              </div>
            </div>

            {inspectedModalData.kind === "QUADRANT" &&
              inspectedModalData.categories.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Composición por categoría
                    </p>
                    {quadrantSubCategoryId && (
                      <button
                        type="button"
                        onClick={() => setQuadrantSubCategoryId(null)}
                        className="text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                      >
                        Ver todas
                      </button>
                    )}
                  </div>
                  <div className="space-y-1">
                    {inspectedModalData.categories.map((c) => {
                      const active = quadrantSubCategoryId === c.categoryId;
                      return (
                        <button
                          key={c.categoryId}
                          type="button"
                          onClick={() =>
                            setQuadrantSubCategoryId((prev) =>
                              prev === c.categoryId ? null : c.categoryId
                            )
                          }
                          className={`flex w-full cursor-pointer flex-col gap-1 rounded-lg border px-2 py-1.5 text-left text-xs transition ${
                            active
                              ? "border-indigo-400 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/35"
                              : "border-transparent hover:bg-[#faf9f6] dark:hover:bg-[#171d29]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="font-medium text-[#111318] dark:text-[#f3f4f6]">
                              {c.nombre}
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
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Gastos incluidos ({inspectedModalData.visibleItems.length})
                </p>
                {inspectedModalData.kind === "QUADRANT" &&
                  quadrantSubCategoryId && (
                    <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Filtrado por{" "}
                      {inspectedModalData.categories.find(
                        (c) => c.categoryId === quadrantSubCategoryId
                      )?.nombre ?? "categoría"}
                    </span>
                  )}
              </div>

              {inspectedModalData.visibleItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#e2dfd6] p-4 text-center text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
                  No quedaron gastos en esta categoría en el rango seleccionado.
                </p>
              ) : (
                <div className="max-h-72 divide-y divide-[#e2dfd6] overflow-y-auto rounded-xl border border-[#e2dfd6] dark:divide-[#1f2735] dark:border-[#1f2735]">
                  {inspectedModalData.visibleItems.map((item) => {
                    const showOriginal =
                      item.moneda !== cur || valuationMode === "ARS_REAL_HOY";
                    return (
                      <div
                        key={item.id}
                        className="flex flex-col gap-2 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate font-semibold text-[#111318] dark:text-[#f3f4f6]">
                              {item.descripcion}
                            </p>
                            {item.cuotaLabel && (
                              <Badge variant="indigo">
                                Cuota {item.cuotaLabel}
                              </Badge>
                            )}
                          </div>
                          <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {formatDateDisplay(item.fecha)} · {formatPeriodLabel(item.periodo)}
                            {item.cardName ? ` · ${item.cardName}` : ""}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 sm:justify-end">
                          {(item.source === "TRANSACTION" ||
                            item.source === "INSTALLMENT") && (
                            <select
                              aria-label={`Categoría de ${item.descripcion}`}
                              value={
                                item.categoryId === "general"
                                  ? ""
                                  : item.categoryId
                              }
                              onChange={(e) => {
                                const nextCatId = e.target.value || null;
                                if (item.source === "TRANSACTION") {
                                  void updateTransactionCategory(
                                    item.sourceId,
                                    nextCatId
                                  );
                                } else {
                                  void updateInstallmentPlanCategory(
                                    item.sourceId,
                                    nextCatId
                                  );
                                }
                              }}
                              className="max-w-[165px] rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1 text-[11px] font-medium text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                            >
                              <option value="">General / Otros</option>
                              {state.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.nombre}
                                </option>
                              ))}
                            </select>
                          )}

                          <div className="shrink-0 text-right">
                            <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {formatMoney(item.montoValuado, cur)}
                            </p>
                            {showOriginal && (
                              <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                orig. {formatMoney(item.montoOriginal, item.moneda)}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {startPeriod === endPeriod &&
              endPeriod === selectedPeriod &&
              !(
                inspectedModalData.kind === "CATEGORY" &&
                inspectedModalData.categoryId === "card_tax"
              ) &&
              quadrantSubCategoryId !== "card_tax" && (
                <button
                  type="button"
                  onClick={() => {
                    const catTarget =
                      inspectedModalData.kind === "CATEGORY"
                        ? inspectedModalData.categoryId
                        : quadrantSubCategoryId;
                    const normalizedCategory = !catTarget
                      ? "ALL"
                      : catTarget === "general"
                        ? "GENERAL"
                        : catTarget;
                    const quadrantTarget =
                      inspectedModalData.kind === "QUADRANT"
                        ? inspectedModalData.quadrant
                        : "ALL";
                    setInspectedTarget(null);
                    setQuadrantSubCategoryId(null);
                    navigateToTransactionsWithFilter({
                      quadrant: quadrantTarget,
                      category: normalizedCategory,
                    });
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#111318] py-2.5 text-xs font-semibold text-white hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
                >
                  Ver en pestaña Movimientos <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
          </div>
        )}
      </Modal>
    </div>
  );
}
