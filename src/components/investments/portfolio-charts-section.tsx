"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Globe2,
  LayoutGrid,
  Loader2,
  PieChart as PieChartIcon,
  RefreshCw,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Sector,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PieSectorShapeProps } from "recharts/types/polar/Pie";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import {
  buildPortfolioCompositionSlices,
  buildPortfolioGrowthSeries,
  computeTreemapRects,
  filterGrowthSeriesByRange,
} from "@/lib/investments/portfolio-analytics";
import { cn, formatDateDisplay, formatMoney } from "@/lib/utils";
import type { Currency } from "@/types/finance";
import type {
  BenchmarkPortfolioSummary,
  InvestmentAssetClass,
  PortfolioCompositionGroupBy,
  PortfolioCompositionSlice,
  PortfolioGrowthPoint,
  PortfolioGrowthRange,
  PortfolioHistoryPayload,
} from "@/types/investments";

type GrowthChartMode = "WEALTH" | "PROFIT" | "PCT";
type CompositionVisualMode = "DONUT" | "TREEMAP";

const GROWTH_RANGES: Array<{ id: PortfolioGrowthRange; label: string }> = [
  { id: "1M", label: "1M" },
  { id: "3M", label: "3M" },
  { id: "6M", label: "6M" },
  { id: "YTD", label: "YTD" },
  { id: "1A", label: "1A" },
  { id: "ALL", label: "Todo" },
];

const GROUP_OPTIONS: Array<{
  id: PortfolioCompositionGroupBy;
  label: string;
}> = [
  { id: "ASSET", label: "Activos" },
  { id: "CLASS", label: "Clases" },
  { id: "SECTOR", label: "Sectores" },
];

const EVENT_LABELS: Record<string, string> = {
  COMPRA: "Compra",
  VENTA: "Venta",
  DIVIDENDO: "Dividendo",
  SPLIT: "Split",
};

interface GrowthChartRow {
  date: string;
  label: string;
  isToday: boolean;
  isBaselineAnchor?: boolean;
  valuacion: number;
  invertido: number;
  retornoTotal: number;
  retornoPct: number;
  dividendos: number;
  realizado: number;
  spyValuacion: number | null;
  spyRetorno: number | null;
  spyPct: number | null;
  globalValuacion: number | null;
  globalRetorno: number | null;
  globalPct: number | null;
  btcValuacion: number | null;
  btcRetorno: number | null;
  btcPct: number | null;
  point: PortfolioGrowthPoint;
}

function formatAxisCompact(value: number, currency: Currency): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (currency === "USD") {
    if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `${sign}${Math.round(abs / 1000)}k`;
    if (abs >= 1_000) return `${sign}${(abs / 1000).toFixed(1)}k`;
    return `${sign}${Math.round(abs)}`;
  }
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1000)}k`;
  return `${sign}${Math.round(abs)}`;
}

function getHeatmapTileClasses(pnlPct: number, isDark: boolean): string {
  if (pnlPct >= 15) {
    return isDark
      ? "bg-emerald-900/80 border-emerald-700/70 text-emerald-50 hover:bg-emerald-800/85"
      : "bg-emerald-600 border-emerald-700/40 text-white hover:bg-emerald-700";
  }
  if (pnlPct >= 5) {
    return isDark
      ? "bg-emerald-950/85 border-emerald-800/70 text-emerald-100 hover:bg-emerald-900/75"
      : "bg-emerald-500/90 border-emerald-600/30 text-white hover:bg-emerald-600";
  }
  if (pnlPct > 0.25) {
    return isDark
      ? "bg-emerald-950/55 border-emerald-900/70 text-emerald-200 hover:bg-emerald-950/80"
      : "bg-emerald-100 border-emerald-200 text-emerald-950 hover:bg-emerald-200/80";
  }
  if (pnlPct <= -15) {
    return isDark
      ? "bg-rose-900/80 border-rose-700/70 text-rose-50 hover:bg-rose-800/85"
      : "bg-rose-600 border-rose-700/40 text-white hover:bg-rose-700";
  }
  if (pnlPct <= -5) {
    return isDark
      ? "bg-rose-950/85 border-rose-800/70 text-rose-100 hover:bg-rose-900/75"
      : "bg-rose-500/90 border-rose-600/30 text-white hover:bg-rose-600";
  }
  if (pnlPct < -0.25) {
    return isDark
      ? "bg-rose-950/55 border-rose-900/70 text-rose-200 hover:bg-rose-950/80"
      : "bg-rose-100 border-rose-200 text-rose-950 hover:bg-rose-200/80";
  }
  return isDark
    ? "bg-[#171d29] border-[#2a3446] text-[#f3f4f6] hover:bg-[#1f2735]"
    : "bg-[#eceae3] border-[#dcd8ce] text-[#111318] hover:bg-[#e2dfd6]";
}

function GrowthChartTooltip({
  active,
  payload,
  currency,
  isDark,
  mode,
  showSpy,
  showGlobal,
  showBtc,
  spyColor,
  globalColor,
  btcColor,
  wealthColor,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: GrowthChartRow }>;
  currency: Currency;
  isDark: boolean;
  mode: GrowthChartMode;
  showSpy: boolean;
  showGlobal: boolean;
  showBtc: boolean;
  spyColor: string;
  globalColor: string;
  btcColor: string;
  wealthColor: string;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  const isPositive = row.retornoTotal >= 0;
  const heading = row.isBaselineAnchor
    ? `Inicio · ${formatDateDisplay(row.date)}`
    : row.isToday
      ? `Hoy · ${formatDateDisplay(row.date)}`
      : formatDateDisplay(row.date);

  const hasSpy = showSpy && row.spyValuacion !== null;
  const hasGlobal = showGlobal && row.globalValuacion !== null;
  const hasBtc = showBtc && row.btcValuacion !== null;

  return (
    <div
      className={cn(
        "min-w-[235px] rounded-xl border px-3 py-2.5 text-xs",
        isDark
          ? "border-[#2a3446] bg-[#11161f]/95 text-[#f3f4f6] shadow-xl"
          : "border-[#e2dfd6] bg-white/95 text-[#111318] shadow-[0_10px_28px_rgba(17,19,24,0.1)]"
      )}
    >
      <p className="mb-1.5 font-mono-num text-[11px] font-bold text-[#747b88] dark:text-[#9ca3af]">
        {heading}
      </p>

      <div className="space-y-1">
        {mode === "WEALTH" ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111318] dark:text-[#f3f4f6]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: wealthColor }}
                />
                Tu portfolio
              </span>
              <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(row.valuacion, currency)}
              </span>
            </div>

            {hasSpy && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: spyColor }}
                  />
                  100% SPY
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(row.spyValuacion!, currency)}{" "}
                  <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    ({row.spyPct! >= 0 ? "+" : ""}
                    {row.spyPct!.toFixed(1)}%)
                  </span>
                </span>
              </div>
            )}

            {hasGlobal && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: globalColor }}
                  />
                  Global (4 ETFs)
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(row.globalValuacion!, currency)}{" "}
                  <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    ({row.globalPct! >= 0 ? "+" : ""}
                    {row.globalPct!.toFixed(1)}%)
                  </span>
                </span>
              </div>
            )}

            {hasBtc && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: btcColor }}
                  />
                  100% Bitcoin
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(row.btcValuacion!, currency)}{" "}
                  <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    ({row.btcPct! >= 0 ? "+" : ""}
                    {row.btcPct!.toFixed(1)}%)
                  </span>
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 pt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              <span>Capital invertido</span>
              <span className="font-mono-num font-medium">
                {formatMoney(row.invertido, currency)}
              </span>
            </div>
          </>
        ) : mode === "PROFIT" ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111318] dark:text-[#f3f4f6]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: wealthColor }}
                />
                Tu ganancia
              </span>
              <span
                className={cn(
                  "font-mono-num font-bold",
                  isPositive
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {row.retornoTotal >= 0 ? "+" : ""}
                {formatMoney(row.retornoTotal, currency)}{" "}
                <span className="text-[10px] font-semibold">
                  ({row.retornoPct >= 0 ? "+" : ""}
                  {row.retornoPct.toFixed(1)}%)
                </span>
              </span>
            </div>

            {hasSpy && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: spyColor }}
                  />
                  DCA 100% SPY
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {row.spyRetorno! >= 0 ? "+" : ""}
                  {formatMoney(row.spyRetorno!, currency)}{" "}
                  <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    ({row.spyPct! >= 0 ? "+" : ""}
                    {row.spyPct!.toFixed(1)}%)
                  </span>
                </span>
              </div>
            )}

            {hasGlobal && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: globalColor }}
                  />
                  DCA Global
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {row.globalRetorno! >= 0 ? "+" : ""}
                  {formatMoney(row.globalRetorno!, currency)}{" "}
                  <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    ({row.globalPct! >= 0 ? "+" : ""}
                    {row.globalPct!.toFixed(1)}%)
                  </span>
                </span>
              </div>
            )}

            {hasBtc && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: btcColor }}
                  />
                  DCA Bitcoin
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {row.btcRetorno! >= 0 ? "+" : ""}
                  {formatMoney(row.btcRetorno!, currency)}{" "}
                  <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    ({row.btcPct! >= 0 ? "+" : ""}
                    {row.btcPct!.toFixed(1)}%)
                  </span>
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111318] dark:text-[#f3f4f6]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: wealthColor }}
                />
                Tu portfolio
              </span>
              <span
                className={cn(
                  "font-mono-num font-bold",
                  isPositive
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {row.retornoPct >= 0 ? "+" : ""}
                {row.retornoPct.toFixed(2)}%
              </span>
            </div>

            {hasSpy && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: spyColor }}
                  />
                  100% SPY
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {row.spyPct! >= 0 ? "+" : ""}
                  {row.spyPct!.toFixed(2)}%
                </span>
              </div>
            )}

            {hasGlobal && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: globalColor }}
                  />
                  Global (4 ETFs)
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {row.globalPct! >= 0 ? "+" : ""}
                  {row.globalPct!.toFixed(2)}%
                </span>
              </div>
            )}

            {hasBtc && (
              <div className="flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: btcColor }}
                  />
                  100% Bitcoin
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {row.btcPct! >= 0 ? "+" : ""}
                  {row.btcPct!.toFixed(2)}%
                </span>
              </div>
            )}
          </>
        )}

        {mode === "WEALTH" && (
          <div className="mt-1 flex items-center justify-between gap-4 border-t border-[#e2dfd6] pt-1.5 dark:border-[#2a3446]">
            <span className="text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Tu resultado
            </span>
            <span
              className={cn(
                "font-mono-num font-bold",
                isPositive
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              )}
            >
              {row.retornoTotal >= 0 ? "+" : ""}
              {formatMoney(row.retornoTotal, currency)}{" "}
              <span className="text-[10px] font-semibold">
                ({row.retornoPct >= 0 ? "+" : ""}
                {row.retornoPct.toFixed(1)}%)
              </span>
            </span>
          </div>
        )}

        {(row.dividendos > 0 || Math.abs(row.realizado) > 0.01) && (
          <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
            {row.realizado !== 0
              ? `Real.: ${row.realizado >= 0 ? "+" : ""}${formatMoney(row.realizado, currency, true)}`
              : ""}
            {row.realizado !== 0 && row.dividendos > 0 ? " · " : ""}
            {row.dividendos > 0
              ? `Div.: +${formatMoney(row.dividendos, currency, true)}`
              : ""}
          </p>
        )}

        {row.point.events.length > 0 && (
          <div className="mt-1.5 space-y-0.5 border-t border-[#e2dfd6] pt-1.5 dark:border-[#2a3446]">
            {row.point.events.slice(0, 3).map((ev, idx) => (
              <div
                key={`${ev.ticker}-${ev.tipo}-${idx}`}
                className="flex items-center justify-between gap-3 text-[10px]"
              >
                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                  {EVENT_LABELS[ev.tipo] ?? ev.tipo} {ev.ticker}
                </span>
                {ev.tipo !== "SPLIT" && (
                  <span className="font-mono-num text-[#49505b] dark:text-[#d1d5db]">
                    {formatMoney(
                      currency === "USD" ? ev.amountUsd : ev.amountArs,
                      currency,
                      true
                    )}
                  </span>
                )}
              </div>
            ))}
            {row.point.events.length > 3 && (
              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                +{row.point.events.length - 3} operaciones más
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function renderDonutSector(
  props: PieSectorShapeProps,
  activeKey: string | null
) {
  const payload = props.payload as PortfolioCompositionSlice | undefined;
  const sliceKey = payload?.key ?? String(props.index);
  const isFocused = Boolean(activeKey && activeKey === sliceKey);
  const isDimmed = Boolean(activeKey && activeKey !== sliceKey);
  const baseOuter = Number(props.outerRadius ?? 0);

  return (
    <Sector
      cx={props.cx}
      cy={props.cy}
      innerRadius={props.innerRadius}
      outerRadius={isFocused ? baseOuter + 5 : baseOuter}
      startAngle={props.startAngle}
      endAngle={props.endAngle}
      fill={payload?.color ?? props.fill}
      fillOpacity={isDimmed ? 0.38 : 1}
      cornerRadius={props.cornerRadius}
      style={{
        cursor: "pointer",
        transition: "fill-opacity 160ms ease, filter 160ms ease",
      }}
    />
  );
}

function BenchmarkComparisonCard({
  summary,
  currency,
  isDark,
  visibleOnChart,
  onToggleChart,
  loading,
  expandable = false,
  expanded = false,
  onToggleExpand,
}: {
  summary: BenchmarkPortfolioSummary;
  currency: Currency;
  isDark: boolean;
  visibleOnChart: boolean;
  onToggleChart: () => void;
  loading: boolean;
  expandable?: boolean;
  expanded?: boolean;
  onToggleExpand?: () => void;
}) {
  const isUsd = currency === "USD";
  const accentColor = isDark ? summary.colorDark : summary.colorLight;
  const val = isUsd ? summary.valuacionUsd : summary.valuacionArs;
  const ret = isUsd ? summary.retornoTotalUsd : summary.retornoTotalArs;
  const alphaMoney = isUsd ? summary.alphaUsd : summary.alphaArs;
  const isTie = Math.abs(summary.alphaPctPoints) < 0.05 && Math.abs(summary.alphaUsd) < 0.5;
  const userBeatsBenchmark = summary.alphaUsd >= 0;
  const absAlphaMoney = Math.abs(alphaMoney);
  const absAlphaPp = Math.abs(summary.alphaPctPoints);

  return (
    <div
      className={cn(
        "flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition",
        visibleOnChart
          ? "border-[#e2dfd6] bg-[#faf9f6]/80 dark:border-[#252f40] dark:bg-[#171d29]/65"
          : "border-[#e2dfd6]/70 bg-[#faf9f6]/35 opacity-75 dark:border-[#1f2735] dark:bg-[#171d29]/30"
      )}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              <span className="truncate text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                {summary.name}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-[#747b88] dark:text-[#9ca3af]">
              {summary.description}
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleChart}
            title={
              visibleOnChart
                ? "Ocultar curva en el gráfico"
                : "Mostrar curva en el gráfico"
            }
            className={cn(
              "inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition",
              visibleOnChart
                ? "border-[#e2dfd6] bg-white text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                : "border-transparent bg-transparent text-[#747b88] hover:text-[#111318] dark:text-[#6b7280] dark:hover:text-[#d1d5db]"
            )}
          >
            {visibleOnChart ? (
              <Eye className="h-3 w-3" />
            ) : (
              <EyeOff className="h-3 w-3" />
            )}
            {visibleOnChart ? "Visible" : "Oculto"}
          </button>
        </div>

        {/* Barra de pesos objetivo para Global (50 / 20 / 20 / 10) */}
        {summary.constituents.length > 1 && (
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#11161f]">
            {summary.constituents.map((c) => (
              <div
                key={c.symbol}
                title={`${c.symbol}: ${c.targetWeightPct}% (${c.region})`}
                style={{
                  width: `${c.targetWeightPct}%`,
                  backgroundColor: c.color,
                }}
                className="h-full"
              />
            ))}
          </div>
        )}

        {loading && !summary.available ? (
          <div className="flex items-center gap-2 py-2 text-xs text-[#747b88] dark:text-[#9ca3af]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Simulando aportes históricos...
          </div>
        ) : !summary.available ? (
          <p className="py-2 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
            Sin cotizaciones históricas disponibles ahora.
          </p>
        ) : (
          <div>
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-mono-num text-lg font-extrabold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(val, currency)}
              </p>
              <span
                className={cn(
                  "font-mono-num text-xs font-bold",
                  ret >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                {summary.retornoPct >= 0 ? "+" : ""}
                {summary.retornoPct.toFixed(1)}%
              </span>
            </div>
            <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Resultado: {ret >= 0 ? "+" : ""}
              {formatMoney(ret, currency, true)}
              {summary.constituents.length === 1 &&
              summary.constituents[0].units > 0
                ? summary.constituents[0].symbol === "BTC"
                  ? ` · ${summary.constituents[0].units.toLocaleString("es-AR", {
                      maximumFractionDigits:
                        summary.constituents[0].units >= 0.1 ? 4 : 6,
                    })} BTC`
                  : ` · ${summary.constituents[0].units.toLocaleString("es-AR", {
                      maximumFractionDigits: 2,
                    })} sh.`
                : ""}
            </p>
          </div>
        )}
      </div>

      {summary.available && (
        <div className="space-y-1.5 border-t border-[#e2dfd6]/80 pt-2 dark:border-[#252f40]">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            {isTie ? (
              <>
                <span className="text-[#49505b] dark:text-[#9ca3af]">
                  Diferencia vs. tu cartera
                </span>
                <span className="font-mono-num font-bold text-[#49505b] dark:text-[#d1d5db]">
                  Empate técnico (0.0 pp)
                </span>
              </>
            ) : (
              <>
                <span className="text-[#49505b] dark:text-[#9ca3af]">
                  {userBeatsBenchmark
                    ? "Tu cartera le gana por"
                    : `${summary.shortName} te gana por`}
                </span>
                <span
                  className={cn(
                    "font-mono-num font-bold",
                    userBeatsBenchmark
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  +{formatMoney(absAlphaMoney, currency, true)} (
                  {absAlphaPp.toFixed(1)} pp)
                </span>
              </>
            )}
          </div>

          {expandable && onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 transition hover:underline dark:text-indigo-400"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" /> Ocultar detalle de los 4
                  ETFs
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" /> Ver detalle de los 4
                  ETFs
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function PortfolioChartsSection({
  classFilter,
  onToggleClassFilter,
}: {
  classFilter: InvestmentAssetClass | "ALL";
  onToggleClassFilter: (cls: InvestmentAssetClass) => void;
}) {
  const {
    assets,
    transactions,
    quotes,
    exchangeRates,
    latestRatesMap,
    settings,
    displayCurrency,
    theme,
    portfolioSummary,
    setSelectedAssetId,
  } = useInvestments();

  const [growthMode, setGrowthMode] = useState<GrowthChartMode>("WEALTH");
  const [range, setRange] = useState<PortfolioGrowthRange>("ALL");
  const [showSpyLine, setShowSpyLine] = useState(true);
  const [showGlobalLine, setShowGlobalLine] = useState(true);
  const [showBtcLine, setShowBtcLine] = useState(true);
  const [showInvestedLine, setShowInvestedLine] = useState(true);
  const [showGlobalBreakdown, setShowGlobalBreakdown] = useState(false);

  const [groupBy, setGroupBy] = useState<PortfolioCompositionGroupBy>("ASSET");
  const [visualMode, setVisualMode] = useState<CompositionVisualMode>("DONUT");
  const [activeSliceKey, setActiveSliceKey] = useState<string | null>(null);

  const [historyData, setHistoryData] =
    useState<PortfolioHistoryPayload | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const gradBaseId = useId().replace(/:/g, "");
  const isUsd = displayCurrency === "USD";
  const oppositeCurrency: Currency = isUsd ? "ARS" : "USD";
  const isDark = theme === "dark";

  // Activos que realmente aparecen en transacciones + fecha más antigua
  const historyFetchMeta = useMemo(() => {
    const usedIds = new Set(transactions.map((t) => t.asset_id));
    const relevantAssets = assets.filter((a) => usedIds.has(a.id));
    let minDate: string | null = null;
    for (const tx of transactions) {
      const normalized = String(tx.fecha ?? "").trim().slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(normalized) && (!minDate || normalized < minDate)) {
        minDate = normalized;
      }
    }
    const fingerprint =
      relevantAssets
        .map(
          (a) =>
            `${a.id}:${a.ticker}:${a.ticker_usa ?? ""}:${a.ratio_cedear ?? ""}`
        )
        .sort()
        .join("|") + `::${minDate ?? ""}::${settings.dolar_referencia}`;
    return { relevantAssets, minDate, fingerprint };
  }, [assets, transactions, settings.dolar_referencia]);

  const relevantAssetsRef = useRef(historyFetchMeta.relevantAssets);
  relevantAssetsRef.current = historyFetchMeta.relevantAssets;

  const fetchPortfolioHistory = async (forceRefresh = false) => {
    const targetAssets = relevantAssetsRef.current;
    if (targetAssets.length === 0 || !historyFetchMeta.minDate) return;

    setHistoryLoading(true);
    try {
      const res = await fetch("/api/investments/portfolio-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assets: targetAssets,
          startDate: historyFetchMeta.minDate,
          referenceDollar: settings.dolar_referencia,
          forceRefresh,
        }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
      } & Partial<PortfolioHistoryPayload>;
      if (json.ok && json.pricesByAssetId) {
        setHistoryData({
          pricesByAssetId: json.pricesByAssetId,
          fxByType: json.fxByType ?? {},
          benchmarksBySymbol: json.benchmarksBySymbol ?? {},
          fetchedAt: json.fetchedAt ?? new Date().toISOString(),
        });
      }
    } catch {
      // Mantiene fallback basado en operaciones + cotizaciones en vivo
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (!historyFetchMeta.minDate || relevantAssetsRef.current.length === 0) {
      return;
    }
    let cancelled = false;
    const run = async () => {
      setHistoryLoading(true);
      try {
        const res = await fetch("/api/investments/portfolio-history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assets: relevantAssetsRef.current,
            startDate: historyFetchMeta.minDate,
            referenceDollar: settings.dolar_referencia,
            forceRefresh: false,
          }),
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          ok?: boolean;
        } & Partial<PortfolioHistoryPayload>;
        if (!cancelled && json.ok && json.pricesByAssetId) {
          setHistoryData({
            pricesByAssetId: json.pricesByAssetId,
            fxByType: json.fxByType ?? {},
            benchmarksBySymbol: json.benchmarksBySymbol ?? {},
            fetchedAt: json.fetchedAt ?? new Date().toISOString(),
          });
        }
      } catch {
        // Fallback silencioso a datos locales
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    historyFetchMeta.fingerprint,
    historyFetchMeta.minDate,
    settings.dolar_referencia,
  ]);

  // 1. Serie completa de crecimiento del portfolio + simulaciones DCA (SPY y Global)
  const fullGrowth = useMemo(
    () =>
      buildPortfolioGrowthSeries({
        assets,
        transactions,
        quotesByAssetId: quotes,
        ratesMap: latestRatesMap,
        referenceDollar: settings.dolar_referencia,
        exchangeRates,
        historicalPricesByAssetId: historyData?.pricesByAssetId,
        historicalFxByType: historyData?.fxByType,
        benchmarkPricesBySymbol: historyData?.benchmarksBySymbol,
      }),
    [
      assets,
      transactions,
      quotes,
      latestRatesMap,
      settings.dolar_referencia,
      exchangeRates,
      historyData,
    ]
  );

  const spySummary = fullGrowth.benchmarkSummaries.SPY;
  const globalSummary = fullGrowth.benchmarkSummaries.GLOBAL;
  const btcSummary = fullGrowth.benchmarkSummaries.BTC;

  const rangedPoints = useMemo(
    () =>
      filterGrowthSeriesByRange({
        points: fullGrowth.points,
        range,
      }),
    [fullGrowth.points, range]
  );

  const growthRows = useMemo<GrowthChartRow[]>(
    () =>
      rangedPoints.map((pt) => {
        const spyPt = pt.benchmarks?.SPY;
        const globalPt = pt.benchmarks?.GLOBAL;
        const btcPt = pt.benchmarks?.BTC;
        return {
          date: pt.date,
          label: pt.label,
          isToday: pt.isToday,
          isBaselineAnchor: pt.isBaselineAnchor,
          valuacion: Number(
            (isUsd ? pt.valuacionUsd : pt.valuacionArs).toFixed(isUsd ? 2 : 0)
          ),
          invertido: Number(
            (isUsd ? pt.invertidoUsd : pt.invertidoArs).toFixed(isUsd ? 2 : 0)
          ),
          retornoTotal: Number(
            (isUsd ? pt.retornoTotalUsd : pt.retornoTotalArs).toFixed(
              isUsd ? 2 : 0
            )
          ),
          retornoPct: Number(pt.retornoPct.toFixed(2)),
          dividendos: isUsd ? pt.dividendosUsd : pt.dividendosArs,
          realizado: isUsd ? pt.gananciaRealizadaUsd : pt.gananciaRealizadaArs,
          spyValuacion: spyPt
            ? Number(
                (isUsd ? spyPt.valuacionUsd : spyPt.valuacionArs).toFixed(
                  isUsd ? 2 : 0
                )
              )
            : null,
          spyRetorno: spyPt
            ? Number(
                (isUsd ? spyPt.retornoTotalUsd : spyPt.retornoTotalArs).toFixed(
                  isUsd ? 2 : 0
                )
              )
            : null,
          spyPct: spyPt ? Number(spyPt.retornoPct.toFixed(2)) : null,
          globalValuacion: globalPt
            ? Number(
                (isUsd ? globalPt.valuacionUsd : globalPt.valuacionArs).toFixed(
                  isUsd ? 2 : 0
                )
              )
            : null,
          globalRetorno: globalPt
            ? Number(
                (isUsd
                  ? globalPt.retornoTotalUsd
                  : globalPt.retornoTotalArs
                ).toFixed(isUsd ? 2 : 0)
              )
            : null,
          globalPct: globalPt ? Number(globalPt.retornoPct.toFixed(2)) : null,
          btcValuacion: btcPt
            ? Number(
                (isUsd ? btcPt.valuacionUsd : btcPt.valuacionArs).toFixed(
                  isUsd ? 2 : 0
                )
              )
            : null,
          btcRetorno: btcPt
            ? Number(
                (isUsd ? btcPt.retornoTotalUsd : btcPt.retornoTotalArs).toFixed(
                  isUsd ? 2 : 0
                )
              )
            : null,
          btcPct: btcPt ? Number(btcPt.retornoPct.toFixed(2)) : null,
          point: pt,
        };
      }),
    [rangedPoints, isUsd]
  );

  // Resumen del período visible en el gráfico
  const periodStats = useMemo(() => {
    if (growthRows.length === 0) return null;
    const first = growthRows[0];
    const last = growthRows[growthRows.length - 1];
    const valDelta = last.valuacion - first.valuacion;
    const valDeltaPct =
      first.valuacion > 0.01 ? (valDelta / first.valuacion) * 100 : 0;
    const isSingleDay = Boolean(first.isBaselineAnchor);
    let minProfit = 0;
    let maxProfit = 0;
    let minPct = 0;
    let maxPct = 0;

    for (const r of growthRows) {
      if (r.retornoTotal < minProfit) minProfit = r.retornoTotal;
      if (r.retornoTotal > maxProfit) maxProfit = r.retornoTotal;
      if (r.retornoPct < minPct) minPct = r.retornoPct;
      if (r.retornoPct > maxPct) maxPct = r.retornoPct;
    }

    const zeroOffsetProfit =
      minProfit >= 0
        ? 1
        : maxProfit <= 0
          ? 0
          : maxProfit / (maxProfit - minProfit);

    const zeroOffsetPct =
      minPct >= 0 ? 1 : maxPct <= 0 ? 0 : maxPct / (maxPct - minPct);

    return {
      first,
      last,
      valDelta,
      valDeltaPct,
      isSingleDay,
      minProfit,
      maxProfit,
      minPct,
      maxPct,
      zeroOffsetProfit,
      zeroOffsetPct,
      isOverallPositive: last.retornoTotal >= 0,
    };
  }, [growthRows]);

  // 2. Composición del portfolio (Dona y Mapa proporcional)
  const donutSlices = useMemo(
    () =>
      buildPortfolioCompositionSlices({
        positions: portfolioSummary.positions,
        groupBy,
        currency: displayCurrency,
        maxSlices: groupBy === "CLASS" ? 12 : 7,
      }),
    [portfolioSummary.positions, groupBy, displayCurrency]
  );

  const treemapSlices = useMemo(
    () =>
      buildPortfolioCompositionSlices({
        positions: portfolioSummary.positions,
        groupBy,
        currency: displayCurrency,
        maxSlices: 14,
      }),
    [portfolioSummary.positions, groupBy, displayCurrency]
  );

  const treemapRects = useMemo(
    () =>
      computeTreemapRects(
        treemapSlices.map((s) => ({ key: s.key, value: s.value })),
        1.35
      ),
    [treemapSlices]
  );

  const treemapSliceMap = useMemo(
    () => new Map(treemapSlices.map((s) => [s.key, s])),
    [treemapSlices]
  );

  const activeSlicesList =
    visualMode === "TREEMAP" ? treemapSlices : donutSlices;

  const focusedSlice = useMemo(() => {
    if (activeSliceKey) {
      return activeSlicesList.find((s) => s.key === activeSliceKey) ?? null;
    }
    if (groupBy === "CLASS" && classFilter !== "ALL") {
      return activeSlicesList.find((s) => s.assetClass === classFilter) ?? null;
    }
    return null;
  }, [activeSliceKey, activeSlicesList, groupBy, classFilter]);

  const effectiveActiveKey = focusedSlice?.key ?? null;

  const handleSliceClick = (slice: PortfolioCompositionSlice) => {
    if (groupBy === "ASSET" && slice.assetId) {
      setSelectedAssetId(slice.assetId);
      return;
    }
    if (groupBy === "CLASS" && slice.assetClass) {
      onToggleClassFilter(slice.assetClass);
      return;
    }
    setActiveSliceKey((prev) => (prev === slice.key ? null : slice.key));
  };

  const totalVal = isUsd
    ? portfolioSummary.totalValuacionUsd
    : portfolioSummary.totalValuacionArs;
  const totalInvested = isUsd
    ? portfolioSummary.totalInvertidoUsd
    : portfolioSummary.totalInvertidoArs;
  const totalReturn = isUsd
    ? portfolioSummary.totalRetornoUsd
    : portfolioSummary.totalRetornoArs;

  const chartGridStroke = isDark ? "#1f2735" : "#e7e4dc";
  const axisTickStyle = {
    fontSize: 11,
    fill: isDark ? "#9ca3af" : "#747b88",
    fontFamily: "var(--font-jetbrains), monospace",
  };

  const wealthStroke = periodStats?.isOverallPositive
    ? isDark
      ? "#34d399"
      : "#059669"
    : isDark
      ? "#fb7185"
      : "#e11d48";
  const investedStroke = isDark ? "#94a3b8" : "#64748b";
  const spyStroke = isDark ? spySummary.colorDark : spySummary.colorLight;
  const globalStroke = isDark
    ? globalSummary.colorDark
    : globalSummary.colorLight;
  const btcStroke = isDark ? btcSummary.colorDark : btcSummary.colorLight;

  const wealthGradId = `wealth-grad-${gradBaseId}`;
  const profitFillGradId = `profit-fill-${gradBaseId}`;
  const profitStrokeGradId = `profit-stroke-${gradBaseId}`;

  const splitSeriesMin =
    growthMode === "PCT"
      ? (periodStats?.minPct ?? 0)
      : (periodStats?.minProfit ?? 0);
  const splitSeriesMax =
    growthMode === "PCT"
      ? (periodStats?.maxPct ?? 0)
      : (periodStats?.maxProfit ?? 0);
  const splitZeroOffset =
    growthMode === "PCT"
      ? (periodStats?.zeroOffsetPct ?? 1)
      : (periodStats?.zeroOffsetProfit ?? 1);

  const verdictBadge = useMemo(() => {
    const available = [spySummary, globalSummary, btcSummary].filter(
      (b) => b.available
    );
    if (available.length === 0) {
      return historyLoading
        ? { label: "Calculando benchmarks...", variant: "default" as const }
        : null;
    }
    const beaten = available.filter((b) => b.alphaUsd >= 0);
    if (beaten.length === available.length) {
      return {
        label:
          available.length === 1
            ? "Por encima del índice"
            : `Superás los ${available.length} benchmarks`,
        variant: "success" as const,
      };
    }
    if (beaten.length === 0) {
      return {
        label:
          available.length === 1
            ? "Por debajo del índice"
            : `Debajo de los ${available.length} benchmarks`,
        variant: "danger" as const,
      };
    }
    return {
      label: `Superás a ${beaten.map((b) => b.shortName).join(" y ")}`,
      variant: "info" as const,
    };
  }, [spySummary, globalSummary, btcSummary, historyLoading]);

  return (
    <div className="space-y-5">
      {/* FILA PRINCIPAL DE GRÁFICOS: EVOLUCIÓN (7 COLS) + COMPOSICIÓN (5 COLS) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* PANEL IZQUIERDO: GRÁFICO DE CRECIMIENTO / EVOLUCIÓN + BENCHMARKS */}
        <Card className="flex flex-col lg:col-span-7">
          <CardHeader className="space-y-3 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                  Evolución del portfolio
                </h3>
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  {growthMode === "WEALTH"
                    ? "Tu cartera frente a DCA en SPY, Global y Bitcoin"
                    : growthMode === "PROFIT"
                      ? "Ganancia neta acumulada frente a SPY, Global y Bitcoin"
                      : "Rendimiento porcentual acumulado frente a índices y Bitcoin"}
                </p>
              </div>

              <div className="inline-flex shrink-0 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-0.5 text-[11px] font-semibold dark:border-[#1f2735] dark:bg-[#0d1118]">
                {(
                  [
                    { id: "WEALTH", label: "Patrimonio" },
                    { id: "PROFIT", label: "Ganancia" },
                    { id: "PCT", label: "Retorno %" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setGrowthMode(tab.id)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 transition",
                      growthMode === tab.id
                        ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                        : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                    )}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Sub-barra: lectura del período + selector de rango temporal */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2dfd6]/70 pt-2.5 dark:border-[#1f2735]">
              {periodStats ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {growthMode === "WEALTH" ? (
                    <>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono-num text-[11px] font-bold",
                          periodStats.valDelta >= 0
                            ? "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300"
                            : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300"
                        )}
                      >
                        {periodStats.valDelta >= 0 ? (
                          <ArrowUpRight className="h-3 w-3" />
                        ) : (
                          <ArrowDownRight className="h-3 w-3" />
                        )}
                        {periodStats.valDelta >= 0 ? "+" : ""}
                        {formatMoney(
                          periodStats.valDelta,
                          displayCurrency,
                          true
                        )}
                        {periodStats.first.valuacion > 0.01 &&
                          ` (${periodStats.valDeltaPct >= 0 ? "+" : ""}${periodStats.valDeltaPct.toFixed(1)}%)`}
                      </span>
                      <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        {periodStats.isSingleDay
                          ? "desde compra inicial"
                          : `variación desde ${formatDateDisplay(periodStats.first.date)}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        className={cn(
                          "inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 font-mono-num text-[11px] font-bold",
                          periodStats.last.retornoTotal >= 0
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300"
                        )}
                      >
                        {periodStats.last.retornoTotal >= 0 ? (
                          <ArrowUpRight className="h-3 w-3" />
                        ) : (
                          <ArrowDownRight className="h-3 w-3" />
                        )}
                        {growthMode === "PCT" ? (
                          <>
                            {periodStats.last.retornoPct >= 0 ? "+" : ""}
                            {periodStats.last.retornoPct.toFixed(1)}%
                          </>
                        ) : (
                          <>
                            {periodStats.last.retornoTotal >= 0 ? "+" : ""}
                            {formatMoney(
                              periodStats.last.retornoTotal,
                              displayCurrency,
                              true
                            )}{" "}
                            ({periodStats.last.retornoPct >= 0 ? "+" : ""}
                            {periodStats.last.retornoPct.toFixed(1)}%)
                          </>
                        )}
                      </span>
                      <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        {spySummary.available
                          ? `vs. SPY ${spySummary.retornoPct >= 0 ? "+" : ""}${spySummary.retornoPct.toFixed(1)}%`
                          : "retorno acumulado"}
                      </span>
                    </>
                  )}
                </div>
              ) : (
                <span className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  Sin datos suficientes
                </span>
              )}

              <div className="flex items-center gap-0.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-0.5 text-[11px] font-semibold dark:border-[#1f2735] dark:bg-[#0d1118]">
                {GROWTH_RANGES.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRange(opt.id)}
                    className={cn(
                      "rounded-lg px-2 py-0.5 transition",
                      range === opt.id
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-1">
            <div className="h-[275px] w-full min-w-0 sm:h-[325px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                {growthMode === "WEALTH" ? (
                  <ComposedChart
                    data={growthRows}
                    margin={{ top: 10, right: 10, left: 0, bottom: 2 }}
                  >
                    <defs>
                      <linearGradient
                        id={wealthGradId}
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor={wealthStroke}
                          stopOpacity={isDark ? 0.3 : 0.2}
                        />
                        <stop
                          offset="95%"
                          stopColor={wealthStroke}
                          stopOpacity={0.01}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={chartGridStroke}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={axisTickStyle}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={26}
                    />
                    <YAxis
                      tick={axisTickStyle}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) =>
                        formatAxisCompact(Number(v) || 0, displayCurrency)
                      }
                    />
                    <Tooltip
                      content={(props) => (
                        <GrowthChartTooltip
                          active={props.active}
                          payload={
                            props.payload as
                              | ReadonlyArray<{ payload?: GrowthChartRow }>
                              | undefined
                          }
                          currency={displayCurrency}
                          isDark={isDark}
                          mode="WEALTH"
                          showSpy={showSpyLine && spySummary.available}
                          showGlobal={showGlobalLine && globalSummary.available}
                          showBtc={showBtcLine && btcSummary.available}
                          spyColor={spyStroke}
                          globalColor={globalStroke}
                          btcColor={btcStroke}
                          wealthColor={wealthStroke}
                        />
                      )}
                    />
                    <Area
                      type="monotone"
                      dataKey="valuacion"
                      name="Tu portfolio"
                      stroke={wealthStroke}
                      strokeWidth={2.5}
                      fill={`url(#${wealthGradId})`}
                      activeDot={{
                        r: 5,
                        stroke: isDark ? "#11161f" : "#ffffff",
                        strokeWidth: 2,
                        fill: wealthStroke,
                      }}
                      isAnimationActive="auto"
                    />
                    {showSpyLine && spySummary.available && (
                      <Line
                        type="monotone"
                        dataKey="spyValuacion"
                        name="100% SPY"
                        stroke={spyStroke}
                        strokeWidth={1.9}
                        dot={false}
                        connectNulls
                        activeDot={{
                          r: 4,
                          fill: spyStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                    {showGlobalLine && globalSummary.available && (
                      <Line
                        type="monotone"
                        dataKey="globalValuacion"
                        name="Global (4 ETFs)"
                        stroke={globalStroke}
                        strokeWidth={1.9}
                        dot={false}
                        connectNulls
                        activeDot={{
                          r: 4,
                          fill: globalStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                    {showBtcLine && btcSummary.available && (
                      <Line
                        type="monotone"
                        dataKey="btcValuacion"
                        name="100% Bitcoin"
                        stroke={btcStroke}
                        strokeWidth={1.9}
                        dot={false}
                        connectNulls
                        activeDot={{
                          r: 4,
                          fill: btcStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                    {showInvestedLine && (
                      <Line
                        type="stepAfter"
                        dataKey="invertido"
                        name="Capital invertido"
                        stroke={investedStroke}
                        strokeWidth={1.5}
                        strokeDasharray="4 4"
                        dot={false}
                        activeDot={{
                          r: 3,
                          fill: investedStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                  </ComposedChart>
                ) : (
                  <ComposedChart
                    data={growthRows}
                    margin={{ top: 10, right: 10, left: 0, bottom: 2 }}
                  >
                    <defs>
                      {splitSeriesMax > 0 && splitSeriesMin < 0 ? (
                        <>
                          <linearGradient
                            id={profitFillGradId}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor={isDark ? "#34d399" : "#10b981"}
                              stopOpacity={isDark ? 0.3 : 0.22}
                            />
                            <stop
                              offset={`${(splitZeroOffset * 100).toFixed(1)}%`}
                              stopColor={isDark ? "#34d399" : "#10b981"}
                              stopOpacity={0.04}
                            />
                            <stop
                              offset={`${(splitZeroOffset * 100).toFixed(1)}%`}
                              stopColor={isDark ? "#fb7185" : "#e11d48"}
                              stopOpacity={0.04}
                            />
                            <stop
                              offset="100%"
                              stopColor={isDark ? "#fb7185" : "#e11d48"}
                              stopOpacity={isDark ? 0.3 : 0.22}
                            />
                          </linearGradient>
                          <linearGradient
                            id={profitStrokeGradId}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor={isDark ? "#34d399" : "#059669"}
                            />
                            <stop
                              offset={`${(splitZeroOffset * 100).toFixed(1)}%`}
                              stopColor={isDark ? "#34d399" : "#059669"}
                            />
                            <stop
                              offset={`${(splitZeroOffset * 100).toFixed(1)}%`}
                              stopColor={isDark ? "#fb7185" : "#e11d48"}
                            />
                            <stop
                              offset="100%"
                              stopColor={isDark ? "#fb7185" : "#e11d48"}
                            />
                          </linearGradient>
                        </>
                      ) : (
                        <>
                          <linearGradient
                            id={profitFillGradId}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="5%"
                              stopColor={
                                splitSeriesMin < 0
                                  ? isDark
                                    ? "#fb7185"
                                    : "#e11d48"
                                  : isDark
                                    ? "#34d399"
                                    : "#10b981"
                              }
                              stopOpacity={
                                splitSeriesMin < 0
                                  ? 0.03
                                  : isDark
                                    ? 0.3
                                    : 0.22
                              }
                            />
                            <stop
                              offset="95%"
                              stopColor={
                                splitSeriesMin < 0
                                  ? isDark
                                    ? "#fb7185"
                                    : "#e11d48"
                                  : isDark
                                    ? "#34d399"
                                    : "#10b981"
                              }
                              stopOpacity={
                                splitSeriesMin < 0
                                  ? isDark
                                    ? 0.3
                                    : 0.22
                                  : 0.02
                              }
                            />
                          </linearGradient>
                          <linearGradient
                            id={profitStrokeGradId}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop
                              offset="0%"
                              stopColor={
                                splitSeriesMin < 0
                                  ? isDark
                                    ? "#fb7185"
                                    : "#e11d48"
                                  : isDark
                                    ? "#34d399"
                                    : "#059669"
                              }
                            />
                            <stop
                              offset="100%"
                              stopColor={
                                splitSeriesMin < 0
                                  ? isDark
                                    ? "#fb7185"
                                    : "#e11d48"
                                  : isDark
                                    ? "#34d399"
                                    : "#059669"
                              }
                            />
                          </linearGradient>
                        </>
                      )}
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={chartGridStroke}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={axisTickStyle}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={26}
                    />
                    <YAxis
                      tick={axisTickStyle}
                      axisLine={false}
                      tickLine={false}
                      width={56}
                      tickFormatter={(v) => {
                        const num = Number(v) || 0;
                        if (growthMode === "PCT") {
                          return `${num >= 0 ? "+" : ""}${Math.round(num)}%`;
                        }
                        return formatAxisCompact(num, displayCurrency);
                      }}
                    />
                    <ReferenceLine
                      y={0}
                      stroke={isDark ? "#374151" : "#cbc6ba"}
                      strokeDasharray="3 3"
                    />
                    <Tooltip
                      content={(props) => (
                        <GrowthChartTooltip
                          active={props.active}
                          payload={
                            props.payload as
                              | ReadonlyArray<{ payload?: GrowthChartRow }>
                              | undefined
                          }
                          currency={displayCurrency}
                          isDark={isDark}
                          mode={growthMode}
                          showSpy={showSpyLine && spySummary.available}
                          showGlobal={showGlobalLine && globalSummary.available}
                          showBtc={showBtcLine && btcSummary.available}
                          spyColor={spyStroke}
                          globalColor={globalStroke}
                          btcColor={btcStroke}
                          wealthColor={wealthStroke}
                        />
                      )}
                    />
                    <Area
                      type="monotone"
                      dataKey={
                        growthMode === "PCT" ? "retornoPct" : "retornoTotal"
                      }
                      name="Tu portfolio"
                      baseValue={0}
                      stroke={`url(#${profitStrokeGradId})`}
                      strokeWidth={2.5}
                      fill={`url(#${profitFillGradId})`}
                      activeDot={{
                        r: 5,
                        stroke: isDark ? "#11161f" : "#ffffff",
                        strokeWidth: 2,
                        fill: wealthStroke,
                      }}
                      isAnimationActive="auto"
                    />
                    {showSpyLine && spySummary.available && (
                      <Line
                        type="monotone"
                        dataKey={
                          growthMode === "PCT" ? "spyPct" : "spyRetorno"
                        }
                        name="100% SPY"
                        stroke={spyStroke}
                        strokeWidth={1.9}
                        dot={false}
                        connectNulls
                        activeDot={{
                          r: 4,
                          fill: spyStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                    {showGlobalLine && globalSummary.available && (
                      <Line
                        type="monotone"
                        dataKey={
                          growthMode === "PCT" ? "globalPct" : "globalRetorno"
                        }
                        name="Global (4 ETFs)"
                        stroke={globalStroke}
                        strokeWidth={1.9}
                        dot={false}
                        connectNulls
                        activeDot={{
                          r: 4,
                          fill: globalStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                    {showBtcLine && btcSummary.available && (
                      <Line
                        type="monotone"
                        dataKey={growthMode === "PCT" ? "btcPct" : "btcRetorno"}
                        name="100% Bitcoin"
                        stroke={btcStroke}
                        strokeWidth={1.9}
                        dot={false}
                        connectNulls
                        activeDot={{
                          r: 4,
                          fill: btcStroke,
                          stroke: isDark ? "#11161f" : "#ffffff",
                          strokeWidth: 1.5,
                        }}
                        isAnimationActive="auto"
                      />
                    )}
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Leyenda interactiva (toggles de series) + estado de fuente histórica */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2dfd6]/70 pt-2.5 text-[11px] text-[#747b88] dark:border-[#1f2735] dark:text-[#9ca3af]">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e2dfd6] bg-[#faf9f6] px-2 py-0.5 font-medium text-[#111318] dark:border-[#252f40] dark:bg-[#171d29] dark:text-[#f3f4f6]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: wealthStroke }}
                  />
                  Tu cartera
                </span>

                <button
                  type="button"
                  onClick={() => setShowSpyLine((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium transition",
                    showSpyLine
                      ? "border-[#e2dfd6] bg-white text-[#111318] hover:border-sky-300 dark:border-[#252f40] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                      : "border-transparent bg-transparent text-[#747b88] line-through opacity-55 hover:opacity-80 dark:text-[#6b7280]"
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: spyStroke }}
                  />
                  100% SPY
                </button>

                <button
                  type="button"
                  onClick={() => setShowGlobalLine((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium transition",
                    showGlobalLine
                      ? "border-[#e2dfd6] bg-white text-[#111318] hover:border-violet-300 dark:border-[#252f40] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                      : "border-transparent bg-transparent text-[#747b88] line-through opacity-55 hover:opacity-80 dark:text-[#6b7280]"
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: globalStroke }}
                  />
                  Global
                </button>

                <button
                  type="button"
                  onClick={() => setShowBtcLine((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium transition",
                    showBtcLine
                      ? "border-[#e2dfd6] bg-white text-[#111318] hover:border-orange-300 dark:border-[#252f40] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                      : "border-transparent bg-transparent text-[#747b88] line-through opacity-55 hover:opacity-80 dark:text-[#6b7280]"
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: btcStroke }}
                  />
                  Bitcoin
                </button>

                {growthMode === "WEALTH" && (
                  <button
                    type="button"
                    onClick={() => setShowInvestedLine((v) => !v)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-medium transition",
                      showInvestedLine
                        ? "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#252f40] dark:bg-[#11161f] dark:text-[#9ca3af]"
                        : "border-transparent bg-transparent text-[#747b88] line-through opacity-55 hover:opacity-80 dark:text-[#6b7280]"
                    )}
                  >
                    <span
                      className="inline-block h-0.5 w-3 border-t-2 border-dashed"
                      style={{ borderColor: investedStroke }}
                    />
                    Invertido
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {historyLoading ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Cargando historial...
                  </span>
                ) : periodStats?.isSingleDay ? (
                  <span>Historial recién iniciado</span>
                ) : fullGrowth.hasMarketHistory ||
                  spySummary.available ||
                  btcSummary.available ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                    {fullGrowth.hasMarketHistory
                      ? `Histórico (${fullGrowth.marketCoveragePct}% cartera)`
                      : "Benchmarks al día"}
                    <button
                      type="button"
                      onClick={() => void fetchPortfolioHistory(true)}
                      title="Actualizar series históricas"
                      aria-label="Actualizar series históricas"
                      className="rounded-md p-0.5 text-[#747b88] transition hover:bg-[#eceae3] hover:text-[#111318] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                    >
                      <RefreshCw className="h-3 w-3" />
                    </button>
                  </span>
                ) : (
                  <span>Según tus operaciones</span>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* PANEL DERECHO: COMPOSICIÓN DEL PORTFOLIO (DONA INTERACTIVA / MAPA PROPORCIONAL) */}
        <Card className="flex flex-col lg:col-span-5">
          <CardHeader className="space-y-2.5 pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                  Composición del portfolio
                </h3>
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  {groupBy === "ASSET"
                    ? "Tocá un activo para ver su detalle"
                    : groupBy === "CLASS"
                      ? "Tocá una clase para filtrar tus tenencias"
                      : "Distribución por sector económico"}
                </p>
              </div>

              <div className="inline-flex shrink-0 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-0.5 dark:border-[#1f2735] dark:bg-[#0d1118]">
                <button
                  type="button"
                  onClick={() => {
                    setVisualMode("DONUT");
                    setActiveSliceKey(null);
                  }}
                  title="Gráfico circular"
                  aria-label="Vista gráfico circular"
                  className={cn(
                    "rounded-lg p-1.5 transition",
                    visualMode === "DONUT"
                      ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                      : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                  )}
                >
                  <PieChartIcon className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVisualMode("TREEMAP");
                    setActiveSliceKey(null);
                  }}
                  title="Mapa proporcional"
                  aria-label="Vista mapa proporcional"
                  className={cn(
                    "rounded-lg p-1.5 transition",
                    visualMode === "TREEMAP"
                      ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                      : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="inline-flex w-full rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-0.5 text-[11px] font-semibold dark:border-[#1f2735] dark:bg-[#0d1118]">
              {GROUP_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setGroupBy(opt.id);
                    setActiveSliceKey(null);
                  }}
                  className={cn(
                    "flex-1 rounded-lg px-2.5 py-1 transition",
                    groupBy === opt.id
                      ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                      : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="flex flex-1 flex-col justify-between gap-3 pt-1">
            {activeSlicesList.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[#e2dfd6] bg-[#faf9f6] p-6 text-center text-xs text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]/50 dark:text-[#9ca3af]">
                No tenés posiciones abiertas en este momento. Cuando cargues una
                nueva compra aparecerá acá tu distribución.
              </div>
            ) : visualMode === "DONUT" ? (
              <>
                {/* DONUT INTERACTIVO CON LECTURA CENTRAL */}
                <div
                  className="relative mx-auto h-[196px] w-full max-w-[260px]"
                  onMouseLeave={() => setActiveSliceKey(null)}
                >
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <PieChart>
                      <Pie
                        data={donutSlices}
                        dataKey="value"
                        nameKey="label"
                        cx="50%"
                        cy="50%"
                        innerRadius="62%"
                        outerRadius="86%"
                        startAngle={90}
                        endAngle={-270}
                        paddingAngle={donutSlices.length > 1 ? 2.5 : 0}
                        cornerRadius={donutSlices.length > 1 ? 5 : 0}
                        stroke="none"
                        isAnimationActive="auto"
                        shape={(props) =>
                          renderDonutSector(props, effectiveActiveKey)
                        }
                        onMouseEnter={(_, idx) => {
                          const target = donutSlices[idx];
                          if (target) setActiveSliceKey(target.key);
                        }}
                        onClick={(_, idx) => {
                          const target = donutSlices[idx];
                          if (target) handleSliceClick(target);
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  {/* HUD CENTRAL EN VIVO */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                    {focusedSlice ? (
                      <>
                        <span className="flex max-w-[125px] items-center gap-1.5 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: focusedSlice.color }}
                          />
                          <span className="truncate">{focusedSlice.label}</span>
                        </span>
                        <span className="font-mono-num mt-0.5 text-xl font-extrabold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                          {focusedSlice.weightPct.toFixed(1)}%
                        </span>
                        <span className="font-mono-num text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                          {formatMoney(
                            focusedSlice.value,
                            displayCurrency,
                            true
                          )}
                        </span>
                        <span
                          className={cn(
                            "font-mono-num mt-0.5 text-[10px] font-bold",
                            focusedSlice.pnl >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {focusedSlice.pnlPct >= 0 ? "+" : ""}
                          {focusedSlice.pnlPct.toFixed(1)}%
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                          Total cartera
                        </span>
                        <span className="font-mono-num mt-0.5 text-lg font-extrabold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(totalVal, displayCurrency, true)}
                        </span>
                        <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {portfolioSummary.positions.length}{" "}
                          {portfolioSummary.positions.length === 1
                            ? "posición"
                            : "posiciones"}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* DESGLOSE RANKED SINCRONIZADO */}
                <div className="no-scrollbar max-h-[276px] space-y-0.5 overflow-y-auto">
                  {donutSlices.map((slice) => {
                    const isSelected = effectiveActiveKey === slice.key;
                    const isDimmed =
                      effectiveActiveKey !== null && !isSelected;
                    const isPositive = slice.pnl >= 0;

                    return (
                      <button
                        key={slice.key}
                        type="button"
                        onMouseEnter={() => setActiveSliceKey(slice.key)}
                        onMouseLeave={() => setActiveSliceKey(null)}
                        onFocus={() => setActiveSliceKey(slice.key)}
                        onBlur={() => setActiveSliceKey(null)}
                        onClick={() => handleSliceClick(slice)}
                        className={cn(
                          "flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition",
                          isSelected
                            ? "bg-[#f5f4f0] dark:bg-[#171d29]"
                            : "hover:bg-[#faf9f6] dark:hover:bg-[#171d29]/60",
                          isDimmed ? "opacity-55" : "opacity-100"
                        )}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: slice.color }}
                            />
                            <span
                              className={cn(
                                "text-xs font-bold text-[#111318] dark:text-[#f3f4f6]",
                                groupBy === "ASSET" ? "shrink-0" : "truncate"
                              )}
                            >
                              {slice.label}
                            </span>
                            <span className="hidden truncate text-[11px] text-[#747b88] sm:inline dark:text-[#9ca3af]">
                              {slice.sublabel}
                            </span>
                          </div>
                          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#1f2735]">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${Math.max(2, slice.weightPct)}%`,
                                backgroundColor: slice.color,
                              }}
                            />
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div className="flex items-baseline justify-end gap-1.5">
                            <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {slice.weightPct.toFixed(1)}%
                            </span>
                            <span
                              className={cn(
                                "font-mono-num text-[10px] font-semibold",
                                isPositive
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              )}
                            >
                              {slice.pnlPct >= 0 ? "+" : ""}
                              {slice.pnlPct.toFixed(1)}%
                            </span>
                          </div>
                          <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            {formatMoney(slice.value, displayCurrency, true)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              /* VISTA MAPA PROPORCIONAL (HEATMAP TREEMAP) */
              <div className="flex flex-1 flex-col justify-between gap-3">
                <div
                  className="relative h-[300px] w-full overflow-hidden rounded-xl"
                  onMouseLeave={() => setActiveSliceKey(null)}
                >
                  {treemapRects.map((rect) => {
                    const slice = treemapSliceMap.get(rect.key);
                    if (!slice) return null;
                    const area = rect.width * rect.height;
                    const showPnl = area >= 260 && rect.height >= 16;
                    const showValue = area >= 680 && rect.height >= 26;
                    const showLabel = area >= 90 && rect.width >= 10;
                    const isFocused = effectiveActiveKey === slice.key;
                    const useHeatmap = groupBy === "ASSET";

                    return (
                      <div
                        key={rect.key}
                        style={{
                          left: `${rect.x}%`,
                          top: `${rect.y}%`,
                          width: `${rect.width}%`,
                          height: `${rect.height}%`,
                        }}
                        className="absolute p-[2px]"
                      >
                        <button
                          type="button"
                          aria-label={`${slice.label}, ${slice.weightPct.toFixed(1)}% de cartera, resultado ${slice.pnlPct >= 0 ? "+" : ""}${slice.pnlPct.toFixed(1)}%`}
                          onMouseEnter={() => setActiveSliceKey(slice.key)}
                          onFocus={() => setActiveSliceKey(slice.key)}
                          onClick={() => handleSliceClick(slice)}
                          style={
                            useHeatmap
                              ? undefined
                              : {
                                  backgroundColor: slice.color,
                                }
                          }
                          className={cn(
                            "flex h-full w-full flex-col items-start justify-between overflow-hidden rounded-xl border p-2 text-left transition",
                            useHeatmap
                              ? getHeatmapTileClasses(slice.pnlPct, isDark)
                              : "border-white/20 text-white hover:brightness-110",
                            isFocused
                              ? "ring-2 ring-[#111318] ring-offset-1 dark:ring-white dark:ring-offset-[#11161f]"
                              : ""
                          )}
                        >
                          {showLabel ? (
                            <div className="flex w-full items-baseline justify-between gap-1">
                              <span className="truncate font-mono-num text-xs font-extrabold">
                                {slice.label}
                              </span>
                              <span className="shrink-0 font-mono-num text-[10px] font-semibold opacity-90">
                                {slice.weightPct.toFixed(0)}%
                              </span>
                            </div>
                          ) : (
                            <span className="truncate font-mono-num text-[10px] font-bold">
                              {slice.label}
                            </span>
                          )}

                          {showPnl && (
                            <div className="w-full space-y-0.5">
                              {showValue && (
                                <p className="truncate font-mono-num text-[11px] font-semibold opacity-90">
                                  {formatMoney(
                                    slice.value,
                                    displayCurrency,
                                    true
                                  )}
                                </p>
                              )}
                              <p className="font-mono-num text-[11px] font-bold">
                                {slice.pnlPct >= 0 ? "+" : ""}
                                {slice.pnlPct.toFixed(1)}%
                              </p>
                            </div>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Barra inferior de inspección para el Treemap */}
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2 text-xs dark:border-[#1f2735] dark:bg-[#171d29]/60">
                  {focusedSlice ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {focusedSlice.label}{" "}
                          <span className="font-normal text-[#747b88] dark:text-[#9ca3af]">
                            · {focusedSlice.sublabel}
                          </span>
                        </p>
                        <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {focusedSlice.weightPct.toFixed(1)}% cartera · ≈{" "}
                          {formatMoney(
                            focusedSlice.valueOpposite,
                            oppositeCurrency,
                            true
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(focusedSlice.value, displayCurrency)}
                        </p>
                        <p
                          className={cn(
                            "font-mono-num text-[11px] font-bold",
                            focusedSlice.pnl >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {focusedSlice.pnl >= 0 ? "+" : ""}
                          {formatMoney(
                            focusedSlice.pnl,
                            displayCurrency,
                            true
                          )}{" "}
                          ({focusedSlice.pnlPct >= 0 ? "+" : ""}
                          {focusedSlice.pnlPct.toFixed(1)}%)
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      <span>Tamaño según peso en cartera</span>
                      {groupBy === "ASSET" ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-xs bg-rose-500" />
                            Baja
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                            Ganancia
                          </span>
                        </span>
                      ) : (
                        <span>Pasá el cursor o tocá un bloque</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* COMPARATIVA VS. INVERSIÓN PASIVA (DCA EN SPY Y PORTFOLIO GLOBAL 4 ETFs) */}
      <Card>
        <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-300">
              <Globe2 className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                Comparativa vs. inversión pasiva (DCA)
              </h3>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Cada compra que cargás se simula ese mismo día en SPY, la
                cartera Global (Total Return) y Bitcoin spot.
              </p>
            </div>
          </div>

          {verdictBadge && (
            <Badge
              variant={verdictBadge.variant}
              className="self-start sm:self-auto"
            >
              {verdictBadge.label}
            </Badge>
          )}
        </CardHeader>

        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {/* TARJETA 1: TU PORTFOLIO ACTIVO */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-[#111318]/15 bg-white p-3.5 dark:border-indigo-500/30 dark:bg-[#0d1118]/75">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: wealthStroke }}
                      />
                      <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                        Tu portfolio
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Selección activa · {portfolioSummary.positions.length}{" "}
                      {portfolioSummary.positions.length === 1
                        ? "activo"
                        : "activos"}
                    </p>
                  </div>

                  <span className="rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-0.5 text-[10px] font-semibold text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]">
                    Real
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="font-mono-num text-lg font-extrabold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                      {formatMoney(totalVal, displayCurrency)}
                    </p>
                    <span
                      className={cn(
                        "font-mono-num text-xs font-bold",
                        totalReturn >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {portfolioSummary.totalRetornoPct >= 0 ? "+" : ""}
                      {portfolioSummary.totalRetornoPct.toFixed(1)}%
                    </span>
                  </div>
                  <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    Resultado: {totalReturn >= 0 ? "+" : ""}
                    {formatMoney(totalReturn, displayCurrency, true)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[#e2dfd6]/80 pt-2 text-[11px] dark:border-[#1f2735]">
                <span className="text-[#49505b] dark:text-[#9ca3af]">
                  Capital invertido (PPC)
                </span>
                <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(totalInvested, displayCurrency)}
                </span>
              </div>
            </div>

            {/* TARJETA 2: 100% SPY (EE.UU.) */}
            <BenchmarkComparisonCard
              summary={spySummary}
              currency={displayCurrency}
              isDark={isDark}
              visibleOnChart={showSpyLine}
              onToggleChart={() => setShowSpyLine((v) => !v)}
              loading={historyLoading}
            />

            {/* TARJETA 3: GLOBAL 4 ETFs (50% SPY / 20% IWM / 20% VEA / 10% IEMG) */}
            <BenchmarkComparisonCard
              summary={globalSummary}
              currency={displayCurrency}
              isDark={isDark}
              visibleOnChart={showGlobalLine}
              onToggleChart={() => setShowGlobalLine((v) => !v)}
              loading={historyLoading}
              expandable
              expanded={showGlobalBreakdown}
              onToggleExpand={() => setShowGlobalBreakdown((v) => !v)}
            />

            {/* TARJETA 4: 100% BITCOIN (SPOT) */}
            <BenchmarkComparisonCard
              summary={btcSummary}
              currency={displayCurrency}
              isDark={isDark}
              visibleOnChart={showBtcLine}
              onToggleChart={() => setShowBtcLine((v) => !v)}
              loading={historyLoading}
            />
          </div>

          {/* DESGLOSE EXPANDIBLE DE LOS 4 ETFs DEL BENCHMARK GLOBAL */}
          {showGlobalBreakdown && globalSummary.available && (
            <div className="overflow-hidden rounded-xl border border-[#e2dfd6] bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#0d1118]/70">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#e2dfd6] text-[11px] font-semibold text-[#747b88] dark:border-[#1f2735] dark:text-[#9ca3af]">
                      <th className="px-3.5 py-2">ETF</th>
                      <th className="px-3.5 py-2 text-right">Peso obj.</th>
                      <th className="px-3.5 py-2 text-right">Peso hoy</th>
                      <th className="px-3.5 py-2 text-right">Unidades sim.</th>
                      <th className="px-3.5 py-2 text-right">Valuación</th>
                      <th className="px-3.5 py-2 text-right">Resultado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e2dfd6]/70 dark:divide-[#1f2735]">
                    {globalSummary.constituents.map((item) => {
                      const val = isUsd
                        ? item.valuacionUsd
                        : item.valuacionArs;
                      const ret = isUsd ? item.retornoUsd : item.retornoArs;
                      const positive = item.retornoUsd >= 0;
                      return (
                        <tr key={item.symbol}>
                          <td className="px-3.5 py-2">
                            <div className="flex items-center gap-2">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                                {item.symbol}
                              </span>
                              <span className="hidden text-[11px] text-[#747b88] sm:inline dark:text-[#9ca3af]">
                                {item.region}
                              </span>
                            </div>
                          </td>
                          <td className="font-mono-num px-3.5 py-2 text-right text-[#49505b] dark:text-[#9ca3af]">
                            {item.targetWeightPct}%
                          </td>
                          <td className="font-mono-num px-3.5 py-2 text-right font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {item.currentWeightPct.toFixed(1)}%
                          </td>
                          <td className="font-mono-num px-3.5 py-2 text-right text-[#49505b] dark:text-[#9ca3af]">
                            {item.units.toLocaleString("es-AR", {
                              maximumFractionDigits: 3,
                            })}
                          </td>
                          <td className="font-mono-num px-3.5 py-2 text-right font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {formatMoney(val, displayCurrency)}
                          </td>
                          <td className="font-mono-num px-3.5 py-2 text-right">
                            <span
                              className={cn(
                                "font-bold",
                                positive
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              )}
                            >
                              {item.retornoPct >= 0 ? "+" : ""}
                              {item.retornoPct.toFixed(1)}%
                            </span>{" "}
                            <span className="hidden text-[10px] text-[#747b88] sm:inline dark:text-[#9ca3af]">
                              ({ret >= 0 ? "+" : ""}
                              {formatMoney(ret, displayCurrency, true)})
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
