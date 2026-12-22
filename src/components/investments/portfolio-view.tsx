"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Pencil,
  PieChart,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { PortfolioChartsSection } from "@/components/investments/portfolio-charts-section";
import {
  Badge,
  Card,
  CardContent,
} from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import {
  ASSET_CLASS_META,
  ASSET_CLASS_ORDER,
} from "@/lib/investments/catalog";
import { calculateFullPerformanceMetrics } from "@/lib/investments/performance-metrics";
import { getTransactionAmounts } from "@/lib/investments/portfolio-engine";
import { cn, formatDateDisplay, formatMoney } from "@/lib/utils";
import type {
  InvestmentAssetClass,
  InvestmentTransaction,
  PortfolioGrowthPoint,
} from "@/types/investments";

const SOURCE_LABELS: Record<string, string> = {
  DATA912: "data912",
  YAHOO: "Yahoo",
  BINANCE: "Binance",
  COINGECKO: "CoinGecko",
  ARGENTINA_DATOS: "CAFCI",
  SYNTHETIC: "Sintético",
  MANUAL: "Manual",
};

const TX_BADGE_MAP: Record<
  InvestmentTransaction["tipo"],
  { label: string; variant: "success" | "danger" | "info" | "indigo" }
> = {
  COMPRA: { label: "Compra", variant: "success" },
  VENTA: { label: "Venta", variant: "danger" },
  DIVIDENDO: { label: "Dividendo", variant: "info" },
  SPLIT: { label: "Split", variant: "indigo" },
};

export function PortfolioView() {
  const {
    assets,
    transactions,
    settings,
    latestRatesMap,
    displayCurrency,
    portfolioSummary,
    openOperationModal,
    openBrokerImportModal,
    setSelectedAssetId,
    deleteTransaction,
  } = useInvestments();

  const [classFilter, setClassFilter] = useState<InvestmentAssetClass | "ALL">(
    "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"HOLDINGS" | "MOVEMENTS">(
    "HOLDINGS"
  );
  const [showClosed, setShowClosed] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(
    null
  );
  const [growthPoints, setGrowthPoints] = useState<PortfolioGrowthPoint[]>([]);

  const performance = useMemo(
    () =>
      calculateFullPerformanceMetrics({
        assets,
        transactions,
        summary: portfolioSummary,
        growthPoints,
        ratesMap: latestRatesMap,
        referenceDollar: settings.dolar_referencia,
      }),
    [
      assets,
      transactions,
      portfolioSummary,
      growthPoints,
      latestRatesMap,
      settings.dolar_referencia,
    ]
  );

  const isUsd = displayCurrency === "USD";
  const oppositeCurrency = isUsd ? "ARS" : "USD";

  const assetMap = useMemo(
    () => new Map(assets.map((a) => [a.id, a])),
    [assets]
  );

  const availableClasses = useMemo(() => {
    const present = new Set(
      portfolioSummary.positions.map((p) => p.asset.asset_class)
    );
    return ASSET_CLASS_ORDER.filter((cls) => present.has(cls));
  }, [portfolioSummary.positions]);

  const filteredPositions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return portfolioSummary.positions.filter((pos) => {
      if (classFilter !== "ALL" && pos.asset.asset_class !== classFilter) {
        return false;
      }
      if (!q) return true;
      return (
        pos.asset.ticker.toLowerCase().includes(q) ||
        pos.asset.nombre.toLowerCase().includes(q)
      );
    });
  }, [portfolioSummary.positions, classFilter, searchQuery]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .filter((tx) => {
        const asset = assetMap.get(tx.asset_id);
        if (classFilter !== "ALL" && asset?.asset_class !== classFilter) {
          return false;
        }
        if (!q) return true;
        return (
          (asset?.ticker.toLowerCase().includes(q) ?? false) ||
          (asset?.nombre.toLowerCase().includes(q) ?? false) ||
          (tx.notas?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [transactions, assetMap, classFilter, searchQuery]);

  if (transactions.length === 0) {
    const quickClasses: Array<{
      cls: InvestmentAssetClass;
      title: string;
      hint: string;
    }> = [
      { cls: "CEDEAR", title: "CEDEARs / ETFs", hint: "AAPL, SPY, MELI..." },
      { cls: "ON", title: "Oblig. Negociables", hint: "YMCHO, PNCIO c/100 VN" },
      { cls: "BONO", title: "Bonos Soberanos", hint: "AL30, GD30 c/100 VN" },
      { cls: "FCI", title: "Fondos Comunes", hint: "Money market y renta" },
      { cls: "CRIPTO", title: "Criptomonedas", hint: "BTC, ETH, USDT..." },
    ];

    return (
      <Card className="overflow-hidden">
        <CardContent className="p-6 sm:p-8">
          <div className="mx-auto max-w-2xl space-y-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
              <Sparkles className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-xl font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                Tu cuaderno de inversiones está listo
              </h3>
              <p className="text-sm text-[#49505b] dark:text-[#9ca3af]">
                Cargá tu primera compra para calcular tu PPC en pesos y en{" "}
                <code>U$S</code> al dólar {settings.dolar_referencia} histórico,
                seguir cotizaciones en vivo y medir tu rendimiento real.
              </p>
            </div>

            <div>
              <button
                type="button"
                onClick={() => openOperationModal()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#111318] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                <Plus className="h-4 w-4" /> Cargar tu primera operación
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2 text-left sm:grid-cols-5">
              {quickClasses.map((item) => (
                <button
                  key={item.cls}
                  type="button"
                  onClick={() =>
                    openOperationModal({ assetClass: item.cls, tipo: "COMPRA" })
                  }
                  className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 transition hover:border-indigo-300 hover:bg-white dark:border-[#1f2735] dark:bg-[#171d29] dark:hover:border-indigo-700"
                >
                  <p className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    {item.hint}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const totalVal = isUsd
    ? portfolioSummary.totalValuacionUsd
    : portfolioSummary.totalValuacionArs;
  const totalValOpp = isUsd
    ? portfolioSummary.totalValuacionArs
    : portfolioSummary.totalValuacionUsd;
  const totalInvested = isUsd
    ? portfolioSummary.totalInvertidoUsd
    : portfolioSummary.totalInvertidoArs;
  const totalUnrealized = isUsd
    ? portfolioSummary.totalNoRealizadoUsd
    : portfolioSummary.totalNoRealizadoArs;
  const totalRealizedAndDiv = isUsd
    ? portfolioSummary.totalRealizadoUsd + portfolioSummary.totalDividendosUsd
    : portfolioSummary.totalRealizadoArs + portfolioSummary.totalDividendosArs;
  const totalReturn = isUsd
    ? portfolioSummary.totalRetornoUsd
    : portfolioSummary.totalRetornoArs;

  const isPositiveReturn = portfolioSummary.totalRetornoUsd >= 0;
  const isPositiveUnrealized = portfolioSummary.totalNoRealizadoUsd >= 0;

  return (
    <div className="space-y-5">
      {/* HERO LEDGER UNIFICADO */}
      <Card className="overflow-hidden">
        <div className="grid grid-cols-1 divide-y divide-[#e2dfd6] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#1f2735]">
          {/* ZONA FOCAL IZQUIERDA */}
          <div className="flex flex-col justify-between gap-4 p-4 sm:p-6 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                  Patrimonio en cartera · Ref. {settings.dolar_referencia}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                    isPositiveReturn
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300"
                  )}
                >
                  {isPositiveReturn ? (
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowDownRight className="h-3.5 w-3.5" />
                  )}
                  <span className="font-mono-num">
                    {portfolioSummary.totalRetornoPct >= 0 ? "+" : ""}
                    {portfolioSummary.totalRetornoPct.toFixed(1)}%
                  </span>
                  <span className="font-mono-num hidden sm:inline">
                    ({totalReturn >= 0 ? "+" : ""}
                    {formatMoney(totalReturn, displayCurrency, true)})
                  </span>
                </span>
              </div>

              <p className="font-mono-num mt-2 text-3xl font-extrabold tracking-tight text-[#111318] sm:text-4xl dark:text-[#f3f4f6]">
                {formatMoney(totalVal, displayCurrency)}
              </p>
              <p className="font-mono-num mt-1 text-xs text-[#747b88] dark:text-[#9ca3af]">
                ≈ {formatMoney(totalValOpp, oppositeCurrency)} ·{" "}
                {portfolioSummary.positions.length}{" "}
                {portfolioSummary.positions.length === 1
                  ? "posición activa"
                  : "posiciones activas"}
              </p>
            </div>

            {/* BARRA SEGMENTADA DE COMPOSICIÓN INTERACTIVA */}
            {portfolioSummary.allocations.length > 0 && (
              <div className="space-y-2">
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#171d29]">
                  {portfolioSummary.allocations.map((slice) => {
                    const isSelected = classFilter === slice.assetClass;
                    return (
                      <button
                        key={slice.assetClass}
                        type="button"
                        onClick={() =>
                          setClassFilter((prev) =>
                            prev === slice.assetClass ? "ALL" : slice.assetClass
                          )
                        }
                        title={`${slice.label}: ${slice.pesoPct.toFixed(1)}%`}
                        style={{
                          width: `${Math.max(2, slice.pesoPct)}%`,
                          backgroundColor: slice.color,
                        }}
                        className={cn(
                          "h-full transition-opacity",
                          classFilter !== "ALL" && !isSelected
                            ? "opacity-35"
                            : "opacity-100"
                        )}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {portfolioSummary.allocations.map((slice) => {
                    const active = classFilter === slice.assetClass;
                    return (
                      <button
                        key={slice.assetClass}
                        type="button"
                        onClick={() =>
                          setClassFilter((prev) =>
                            prev === slice.assetClass ? "ALL" : slice.assetClass
                          )
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 text-[11px] font-medium transition",
                          active
                            ? "font-bold text-[#111318] underline dark:text-[#f3f4f6]"
                            : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                        )}
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span>{slice.shortLabel}</span>
                        <span className="font-mono-num text-[#747b88] dark:text-[#9ca3af]">
                          {slice.pesoPct.toFixed(0)}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* ZONA DERECHA (MÉTRICAS OPERATIVAS) */}
          <div className="flex flex-col justify-center divide-y divide-[#e2dfd6] bg-[#faf9f6]/60 p-4 sm:p-6 lg:col-span-5 dark:divide-[#1f2735] dark:bg-[#171d29]/40">
            <div className="flex items-center justify-between pb-3">
              <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                Capital invertido (PPC)
              </span>
              <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(totalInvested, displayCurrency)}
              </span>
            </div>

            <div className="flex items-center justify-between py-3">
              <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                Ganancia / pérdida no realizada
              </span>
              <div className="text-right">
                <span
                  className={cn(
                    "font-mono-num block text-sm font-bold",
                    isPositiveUnrealized
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400"
                  )}
                >
                  {totalUnrealized >= 0 ? "+" : ""}
                  {formatMoney(totalUnrealized, displayCurrency)}
                </span>
                <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  {portfolioSummary.totalNoRealizadoPct >= 0 ? "+" : ""}
                  {portfolioSummary.totalNoRealizadoPct.toFixed(2)}%
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3">
              <div>
                <span className="block text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
                  Realizado + Dividendos
                </span>
                <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  Div:{" "}
                  {formatMoney(
                    isUsd
                      ? portfolioSummary.totalDividendosUsd
                      : portfolioSummary.totalDividendosArs,
                    displayCurrency
                  )}
                </span>
              </div>
              <span
                className={cn(
                  "font-mono-num text-sm font-bold",
                  totalRealizedAndDiv >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
                )}
              >
                {totalRealizedAndDiv >= 0 ? "+" : ""}
                {formatMoney(totalRealizedAndDiv, displayCurrency)}
              </span>
            </div>

            {/* RENDIMIENTO PROFESIONAL: XIRR, TWR Y ATRIBUCIÓN ARS */}
            <div className="space-y-2 pt-3">
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1.5 dark:border-[#242e40] dark:bg-[#11161f]">
                  <span className="block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    TIR Anual (XIRR {displayCurrency})
                    {performance.xirr.isShortPeriod ? " · <30d" : ""}
                  </span>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {(() => {
                      const v = isUsd
                        ? performance.xirr.xirrUsdPct
                        : performance.xirr.xirrArsPct;
                      if (v === null) return "—";
                      return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
                    })()}
                  </span>
                </div>

                <div className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1.5 dark:border-[#242e40] dark:bg-[#11161f]">
                  <span className="block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    TWR · vs SPY
                  </span>
                  <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {performance.twr.portfolioTwrPct !== null
                      ? `${performance.twr.portfolioTwrPct >= 0 ? "+" : ""}${performance.twr.portfolioTwrPct.toFixed(1)}%`
                      : "—"}
                    {performance.twr.benchmarkTwrPct.SPY !== null &&
                    performance.twr.benchmarkTwrPct.SPY !== undefined
                      ? ` (${performance.twr.benchmarkTwrPct.SPY >= 0 ? "+" : ""}${performance.twr.benchmarkTwrPct.SPY.toFixed(1)}%)`
                      : ""}
                  </span>
                </div>
              </div>

              {performance.attribution.investedUsd > 0 && (
                <div className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-[10px] dark:border-[#242e40] dark:bg-[#11161f]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Atribución ARS ({performance.attribution.totalArsReturnPct >= 0 ? "+" : ""}
                      {performance.attribution.totalArsReturnPct.toFixed(1)}%)
                    </span>
                    <span className="font-mono-num text-[#747b88]">
                      Activo USD {performance.attribution.activeUsdEffectPct >= 0 ? "+" : ""}
                      {performance.attribution.activeUsdEffectPct.toFixed(1)}% · FX{" "}
                      {performance.attribution.fxEffectPct >= 0 ? "+" : ""}
                      {performance.attribution.fxEffectPct.toFixed(1)}%
                    </span>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={openBrokerImportModal}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#242e40] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  <FileSpreadsheet className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                  Importar Broker
                </button>
                <Link
                  href="/inversiones/rebalanceo"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#242e40] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  <PieChart className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                  Smart DCA ARS/USD
                </Link>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* GRÁFICOS DE EVOLUCIÓN Y COMPOSICIÓN DEL PORTFOLIO */}
      <PortfolioChartsSection
        classFilter={classFilter}
        onToggleClassFilter={(cls) =>
          setClassFilter((prev) => (prev === cls ? "ALL" : cls))
        }
        onSeriesLoaded={setGrowthPoints}
      />

      {/* CONTROLES DE FILTRO Y MODO */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setClassFilter("ALL")}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition",
              classFilter === "ALL"
                ? "border-[#111318] bg-[#111318] text-white dark:border-[#eceae3] dark:bg-[#eceae3] dark:text-[#0a0d12]"
                : "border-[#e2dfd6] bg-white text-[#49505b] hover:text-[#111318] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#9ca3af]"
            )}
          >
            Todas ({portfolioSummary.positions.length})
          </button>
          {availableClasses.map((cls) => {
            const meta = ASSET_CLASS_META[cls];
            const active = classFilter === cls;
            return (
              <button
                key={cls}
                type="button"
                onClick={() =>
                  setClassFilter((prev) => (prev === cls ? "ALL" : cls))
                }
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition",
                  active
                    ? "border-[#111318] bg-[#111318] text-white dark:border-[#eceae3] dark:bg-[#eceae3] dark:text-[#0a0d12]"
                    : "border-[#e2dfd6] bg-white text-[#49505b] hover:text-[#111318] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#9ca3af]"
                )}
              >
                {meta.shortLabel}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-56 sm:flex-none">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#747b88]" />
            <input
              type="text"
              placeholder="Buscar ticker..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-[#e2dfd6] bg-white py-1.5 pr-3 pl-8 text-xs text-[#111318] outline-none focus:border-indigo-500 dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#f3f4f6]"
            />
          </div>

          <div className="flex shrink-0 rounded-xl border border-[#e2dfd6] bg-white p-0.5 text-xs font-semibold dark:border-[#1f2735] dark:bg-[#11161f]">
            <button
              type="button"
              onClick={() => setViewMode("HOLDINGS")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition",
                viewMode === "HOLDINGS"
                  ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                  : "text-[#747b88] dark:text-[#9ca3af]"
              )}
            >
              Tenencias
            </button>
            <button
              type="button"
              onClick={() => setViewMode("MOVEMENTS")}
              className={cn(
                "rounded-lg px-2.5 py-1 transition",
                viewMode === "MOVEMENTS"
                  ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                  : "text-[#747b88] dark:text-[#9ca3af]"
              )}
            >
              Movimientos ({transactions.length})
            </button>
          </div>
        </div>
      </div>

      {/* VISTA TENENCIAS */}
      {viewMode === "HOLDINGS" ? (
        <div className="space-y-4">
          {filteredPositions.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-xs text-[#747b88] dark:text-[#9ca3af]">
                No hay posiciones activas que coincidan con ese filtro.
              </CardContent>
            </Card>
          ) : (
            <>
              {/* TABLA DESKTOP */}
              <Card className="hidden overflow-hidden lg:block">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2dfd6] bg-[#faf9f6] text-[11px] font-semibold text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]/60 dark:text-[#9ca3af]">
                        <th className="px-4 py-3">Activo</th>
                        <th className="px-4 py-3 text-right">Tenencia</th>
                        <th className="px-4 py-3 text-right">PPC</th>
                        <th className="px-4 py-3 text-right">Precio hoy</th>
                        <th className="px-4 py-3 text-right">Valuación</th>
                        <th className="px-4 py-3 text-right">Resultado</th>
                        <th className="w-8 px-3 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                      {filteredPositions.map((pos) => {
                        const meta = ASSET_CLASS_META[pos.asset.asset_class];
                        const ppcDisplay = isUsd
                          ? pos.ppcCotizacionUsd
                          : pos.ppcCotizacionArs;
                        const priceDisplay = isUsd
                          ? pos.precioCotizacionActualUsd
                          : pos.precioCotizacionActualArs;
                        const valDisplay = isUsd
                          ? pos.valuacionUsd
                          : pos.valuacionArs;
                        const pnlDisplay = isUsd
                          ? pos.gananciaNoRealizadaUsd
                          : pos.gananciaNoRealizadaArs;
                        const positive = pos.gananciaNoRealizadaUsd >= 0;

                        return (
                          <tr
                            key={pos.asset.id}
                            onClick={() => setSelectedAssetId(pos.asset.id)}
                            className="cursor-pointer transition hover:bg-[#faf9f6] dark:hover:bg-[#171d29]/50"
                          >
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                                  {pos.asset.ticker}
                                </span>
                                <span
                                  className={cn(
                                    "rounded-full border px-2 py-0 text-[10px] font-semibold",
                                    meta.badgeClass
                                  )}
                                >
                                  {meta.shortLabel}
                                </span>
                              </div>
                              <p className="mt-0.5 max-w-[240px] truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                                {pos.asset.nombre}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <p className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                                {pos.cantidad.toLocaleString("es-AR", {
                                  maximumFractionDigits: 6,
                                })}{" "}
                                <span className="text-[10px] font-normal text-[#747b88]">
                                  {meta.unitLabel}
                                </span>
                              </p>
                              <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                                {pos.pesoPct.toFixed(1)}% cartera
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <p className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                                {formatMoney(ppcDisplay, displayCurrency)}
                              </p>
                              <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                                {pos.quoteUnitDivisor > 1
                                  ? `c/${pos.quoteUnitDivisor} VN`
                                  : formatMoney(
                                      isUsd
                                        ? pos.ppcCotizacionArs
                                        : pos.ppcCotizacionUsd,
                                      oppositeCurrency
                                    )}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <p className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                                {pos.hasLiveOrManualPrice
                                  ? formatMoney(priceDisplay, displayCurrency)
                                  : "Sin cotiz."}
                              </p>
                              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                {pos.quoteSource
                                  ? SOURCE_LABELS[pos.quoteSource]
                                  : "Cargar manual"}
                                {pos.quoteChangePct !== null &&
                                  ` · ${pos.quoteChangePct >= 0 ? "+" : ""}${pos.quoteChangePct.toFixed(1)}%`}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                                {formatMoney(valDisplay, displayCurrency)}
                              </p>
                              <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                                {formatMoney(
                                  isUsd ? pos.valuacionArs : pos.valuacionUsd,
                                  oppositeCurrency
                                )}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right">
                              <p
                                className={cn(
                                  "font-mono-num font-bold",
                                  positive
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-rose-700 dark:text-rose-400"
                                )}
                              >
                                {pos.gananciaNoRealizadaPct >= 0 ? "+" : ""}
                                {pos.gananciaNoRealizadaPct.toFixed(1)}%
                              </p>
                              <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                                {pnlDisplay >= 0 ? "+" : ""}
                                {formatMoney(pnlDisplay, displayCurrency)}
                              </p>
                            </td>

                            <td className="px-3 py-3 text-right text-[#747b88]">
                              <ChevronRight className="h-4 w-4" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>

              {/* TARJETAS COMPACTAS MOBILE */}
              <div className="space-y-2 lg:hidden">
                {filteredPositions.map((pos) => {
                  const meta = ASSET_CLASS_META[pos.asset.asset_class];
                  const valDisplay = isUsd
                    ? pos.valuacionUsd
                    : pos.valuacionArs;
                  const ppcDisplay = isUsd
                    ? pos.ppcCotizacionUsd
                    : pos.ppcCotizacionArs;
                  const priceDisplay = isUsd
                    ? pos.precioCotizacionActualUsd
                    : pos.precioCotizacionActualArs;
                  const positive = pos.gananciaNoRealizadaUsd >= 0;

                  return (
                    <button
                      key={pos.asset.id}
                      type="button"
                      onClick={() => setSelectedAssetId(pos.asset.id)}
                      className="w-full rounded-2xl border border-[#e2dfd6] bg-white p-3.5 text-left transition active:scale-[0.99] dark:border-[#1f2735] dark:bg-[#11161f]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {pos.asset.ticker}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0 text-[10px] font-semibold",
                              meta.badgeClass
                            )}
                          >
                            {meta.shortLabel}
                          </span>
                        </div>
                        <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(valDisplay, displayCurrency)}
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono-num truncate text-[#747b88] dark:text-[#9ca3af]">
                          {pos.cantidad.toLocaleString("es-AR", {
                            maximumFractionDigits: 4,
                          })}{" "}
                          {meta.unitLabel} · PPC{" "}
                          {formatMoney(ppcDisplay, displayCurrency)}
                          {pos.hasLiveOrManualPrice
                            ? ` → ${formatMoney(priceDisplay, displayCurrency)}`
                            : ""}
                        </span>

                        <span
                          className={cn(
                            "font-mono-num shrink-0 font-bold",
                            positive
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-700 dark:text-rose-400"
                          )}
                        >
                          {pos.gananciaNoRealizadaPct >= 0 ? "+" : ""}
                          {pos.gananciaNoRealizadaPct.toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* POSICIONES CERRADAS */}
          {portfolioSummary.closedPositions.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowClosed((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              >
                {showClosed ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
                Posiciones cerradas ({portfolioSummary.closedPositions.length})
              </button>

              {showClosed && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {portfolioSummary.closedPositions.map((pos) => {
                    const realized = isUsd
                      ? pos.gananciaRealizadaUsd + pos.dividendosNetosUsd
                      : pos.gananciaRealizadaArs + pos.dividendosNetosArs;
                    return (
                      <button
                        key={pos.asset.id}
                        type="button"
                        onClick={() => setSelectedAssetId(pos.asset.id)}
                        className="flex items-center justify-between rounded-xl border border-[#e2dfd6] bg-white px-3.5 py-2.5 text-left text-xs transition hover:border-indigo-300 dark:border-[#1f2735] dark:bg-[#11161f]"
                      >
                        <div className="min-w-0">
                          <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {pos.asset.ticker}
                          </p>
                          <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {pos.asset.nombre}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "font-mono-num font-bold",
                            realized >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-700 dark:text-rose-400"
                          )}
                        >
                          {realized >= 0 ? "+" : ""}
                          {formatMoney(realized, displayCurrency)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* VISTA MOVIMIENTOS */
        <Card>
          <CardContent className="divide-y divide-[#e2dfd6] p-0 dark:divide-[#1f2735]">
            {filteredTransactions.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#747b88] dark:text-[#9ca3af]">
                No hay movimientos que coincidan con el filtro.
              </div>
            ) : (
              filteredTransactions.map((tx) => {
                const asset = assetMap.get(tx.asset_id);
                const badge = TX_BADGE_MAP[tx.tipo];
                const amounts = getTransactionAmounts(
                  tx,
                  asset?.quote_unit_divisor ?? 1
                );
                const isConfirming = confirmDeleteTxId === tx.id;

                return (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant={badge.variant}
                          className="px-2 py-0 text-[10px]"
                        >
                          {badge.label}
                        </Badge>
                        <button
                          type="button"
                          onClick={() =>
                            asset && setSelectedAssetId(asset.id)
                          }
                          className="font-mono-num font-bold text-[#111318] hover:underline dark:text-[#f3f4f6]"
                        >
                          {asset?.ticker ?? "ACTIVO"}
                        </button>
                        <span className="font-mono-num text-[#747b88] dark:text-[#9ca3af]">
                          {formatDateDisplay(tx.fecha)}
                        </span>
                        {tx.broker && (
                          <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            · {tx.broker}
                          </span>
                        )}
                      </div>
                      <p className="font-mono-num text-[11px] text-[#49505b] dark:text-[#9ca3af]">
                        {tx.tipo === "SPLIT"
                          ? `Factor ${tx.split_factor}x`
                          : tx.cantidad > 0
                            ? `${tx.cantidad.toLocaleString("es-AR")} × ${formatMoney(tx.precio_unitario, tx.moneda)}`
                            : formatMoney(tx.precio_unitario, tx.moneda)}
                        {tx.notas ? ` · ${tx.notas}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {tx.tipo !== "SPLIT" && (
                        <div className="text-right">
                          <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {formatMoney(
                              tx.tipo === "COMPRA"
                                ? isUsd
                                  ? amounts.brutoUsd + amounts.gastosUsd
                                  : amounts.brutoArs + amounts.gastosArs
                                : isUsd
                                  ? Math.max(
                                      0,
                                      amounts.brutoUsd - amounts.gastosUsd
                                    )
                                  : Math.max(
                                      0,
                                      amounts.brutoArs - amounts.gastosArs
                                    ),
                              displayCurrency
                            )}
                          </p>
                          <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            {tx.fx_rate_tipo} $
                            {tx.fx_rate_snapshot.toLocaleString("es-AR")}
                          </p>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          openOperationModal({ editingTransaction: tx })
                        }
                        title="Editar"
                        className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#f5f4f0] hover:text-[#111318] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>

                      {isConfirming ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteTransaction(tx.id);
                            setConfirmDeleteTxId(null);
                          }}
                          className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteTxId(tx.id)}
                          title="Eliminar"
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
