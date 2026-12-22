"use client";

import React, { useMemo, useState } from "react";
import { LayoutGrid, PieChart as PieChartIcon } from "lucide-react";
import { Pie, PieChart, ResponsiveContainer, Sector } from "recharts";
import type { PieSectorShapeProps } from "recharts/types/polar/Pie";
import { Card, CardContent, CardHeader } from "@/components/ui/primitives";
import {
  buildPortfolioCompositionSlices,
  computeTreemapRects,
} from "@/lib/investments/portfolio-analytics";
import { cn, formatMoney } from "@/lib/utils";
import type { Currency } from "@/types/finance";
import type {
  InvestmentAssetClass,
  PortfolioCompositionGroupBy,
  PortfolioCompositionSlice,
  PortfolioSummary,
} from "@/types/investments";

type CompositionVisualMode = "DONUT" | "TREEMAP";

const GROUP_OPTIONS: Array<{
  id: PortfolioCompositionGroupBy;
  label: string;
}> = [
  { id: "ASSET", label: "Activos" },
  { id: "CLASS", label: "Clases" },
  { id: "SECTOR", label: "Sectores" },
];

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

export function PortfolioCompositionChartCard({
  portfolioSummary,
  displayCurrency,
  isDark,
  classFilter,
  onToggleClassFilter,
  onSelectAssetId,
}: {
  portfolioSummary: PortfolioSummary;
  displayCurrency: Currency;
  isDark: boolean;
  classFilter: InvestmentAssetClass | "ALL";
  onToggleClassFilter: (cls: InvestmentAssetClass) => void;
  onSelectAssetId: (assetId: string) => void;
}) {
  const [groupBy, setGroupBy] = useState<PortfolioCompositionGroupBy>("ASSET");
  const [visualMode, setVisualMode] = useState<CompositionVisualMode>("DONUT");
  const [activeSliceKey, setActiveSliceKey] = useState<string | null>(null);

  const isUsd = displayCurrency === "USD";
  const oppositeCurrency: Currency = isUsd ? "ARS" : "USD";
  const totalVal = isUsd
    ? portfolioSummary.totalValuacionUsd
    : portfolioSummary.totalValuacionArs;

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
      onSelectAssetId(slice.assetId);
      return;
    }
    if (groupBy === "CLASS" && slice.assetClass) {
      onToggleClassFilter(slice.assetClass);
      return;
    }
    setActiveSliceKey((prev) => (prev === slice.key ? null : slice.key));
  };

  return (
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
                      {formatMoney(focusedSlice.value, displayCurrency, true)}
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

            <div className="no-scrollbar max-h-[276px] space-y-0.5 overflow-y-auto">
              {donutSlices.map((slice) => {
                const isSelected = effectiveActiveKey === slice.key;
                const isDimmed = effectiveActiveKey !== null && !isSelected;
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
                          : { backgroundColor: slice.color }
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
                              {formatMoney(slice.value, displayCurrency, true)}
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
                      {formatMoney(focusedSlice.pnl, displayCurrency, true)} (
                      {focusedSlice.pnlPct >= 0 ? "+" : ""}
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
  );
}
