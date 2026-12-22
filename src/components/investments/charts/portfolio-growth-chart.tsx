"use client";

import React, { useId, useMemo, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Globe2,
  Loader2,
  RefreshCw,
} from "lucide-react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { cn, formatDateDisplay, formatMoney } from "@/lib/utils";
import type { Currency } from "@/types/finance";
import type {
  BenchmarkPortfolioSummary,
  PortfolioGrowthPoint,
  PortfolioGrowthRange,
  PortfolioGrowthSeriesResult,
  PortfolioSummary,
} from "@/types/investments";

export type GrowthChartMode = "WEALTH" | "PROFIT" | "PCT";

const GROWTH_RANGES: Array<{ id: PortfolioGrowthRange; label: string }> = [
  { id: "1M", label: "1M" },
  { id: "3M", label: "3M" },
  { id: "6M", label: "6M" },
  { id: "YTD", label: "YTD" },
  { id: "1A", label: "1A" },
  { id: "ALL", label: "Todo" },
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
  const isTie =
    Math.abs(summary.alphaPctPoints) < 0.05 && Math.abs(summary.alphaUsd) < 0.5;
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

export function PortfolioGrowthChartCard({
  rangedPoints,
  fullGrowth,
  displayCurrency,
  isDark,
  range,
  setRange,
  showSpyLine,
  setShowSpyLine,
  showGlobalLine,
  setShowGlobalLine,
  showBtcLine,
  setShowBtcLine,
  historyLoading,
  onRefreshHistory,
}: {
  rangedPoints: PortfolioGrowthPoint[];
  fullGrowth: PortfolioGrowthSeriesResult;
  displayCurrency: Currency;
  isDark: boolean;
  range: PortfolioGrowthRange;
  setRange: (r: PortfolioGrowthRange) => void;
  showSpyLine: boolean;
  setShowSpyLine: React.Dispatch<React.SetStateAction<boolean>>;
  showGlobalLine: boolean;
  setShowGlobalLine: React.Dispatch<React.SetStateAction<boolean>>;
  showBtcLine: boolean;
  setShowBtcLine: React.Dispatch<React.SetStateAction<boolean>>;
  historyLoading: boolean;
  onRefreshHistory: () => void;
}) {
  const [growthMode, setGrowthMode] = useState<GrowthChartMode>("WEALTH");
  const [showInvestedLine, setShowInvestedLine] = useState(true);
  const gradBaseId = useId().replace(/:/g, "");
  const isUsd = displayCurrency === "USD";

  const spySummary = fullGrowth.benchmarkSummaries.SPY;
  const globalSummary = fullGrowth.benchmarkSummaries.GLOBAL;
  const btcSummary = fullGrowth.benchmarkSummaries.BTC;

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

  return (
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
                  <linearGradient id={wealthGradId} x1="0" y1="0" x2="0" y2="1">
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
                            splitSeriesMin < 0 ? 0.03 : isDark ? 0.3 : 0.22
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
                            splitSeriesMin < 0 ? (isDark ? 0.3 : 0.22) : 0.02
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
                  dataKey={growthMode === "PCT" ? "retornoPct" : "retornoTotal"}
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
                    dataKey={growthMode === "PCT" ? "spyPct" : "spyRetorno"}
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
                    dataKey={growthMode === "PCT" ? "globalPct" : "globalRetorno"}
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
                  onClick={onRefreshHistory}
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
  );
}

export function PassiveBenchmarksComparisonCard({
  portfolioSummary,
  fullGrowth,
  displayCurrency,
  isDark,
  historyLoading,
  showSpyLine,
  setShowSpyLine,
  showGlobalLine,
  setShowGlobalLine,
  showBtcLine,
  setShowBtcLine,
}: {
  portfolioSummary: PortfolioSummary;
  fullGrowth: PortfolioGrowthSeriesResult;
  displayCurrency: Currency;
  isDark: boolean;
  historyLoading: boolean;
  showSpyLine: boolean;
  setShowSpyLine: React.Dispatch<React.SetStateAction<boolean>>;
  showGlobalLine: boolean;
  setShowGlobalLine: React.Dispatch<React.SetStateAction<boolean>>;
  showBtcLine: boolean;
  setShowBtcLine: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const [showGlobalBreakdown, setShowGlobalBreakdown] = useState(false);
  const isUsd = displayCurrency === "USD";
  const spySummary = fullGrowth.benchmarkSummaries.SPY;
  const globalSummary = fullGrowth.benchmarkSummaries.GLOBAL;
  const btcSummary = fullGrowth.benchmarkSummaries.BTC;

  const totalVal = isUsd
    ? portfolioSummary.totalValuacionUsd
    : portfolioSummary.totalValuacionArs;
  const totalInvested = isUsd
    ? portfolioSummary.totalInvertidoUsd
    : portfolioSummary.totalInvertidoArs;
  const totalReturn = isUsd
    ? portfolioSummary.totalRetornoUsd
    : portfolioSummary.totalRetornoArs;

  const wealthStroke =
    portfolioSummary.totalRetornoUsd >= 0
      ? isDark
        ? "#34d399"
        : "#059669"
      : isDark
        ? "#fb7185"
        : "#e11d48";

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
              Cada compra que cargás se simula ese mismo día en SPY, la cartera
              Global (Total Return) y Bitcoin spot.
            </p>
          </div>
        </div>

        {verdictBadge && (
          <Badge variant={verdictBadge.variant} className="self-start sm:self-auto">
            {verdictBadge.label}
          </Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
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

          <BenchmarkComparisonCard
            summary={spySummary}
            currency={displayCurrency}
            isDark={isDark}
            visibleOnChart={showSpyLine}
            onToggleChart={() => setShowSpyLine((v) => !v)}
            loading={historyLoading}
          />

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

          <BenchmarkComparisonCard
            summary={btcSummary}
            currency={displayCurrency}
            isDark={isDark}
            visibleOnChart={showBtcLine}
            onToggleChart={() => setShowBtcLine((v) => !v)}
            loading={historyLoading}
          />
        </div>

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
                    const val = isUsd ? item.valuacionUsd : item.valuacionArs;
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
  );
}
