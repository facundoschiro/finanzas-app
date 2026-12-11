"use client";

import React, { useMemo, useState } from "react";
import { CalendarCheck2, ChevronDown, ChevronUp } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { formatMoney, formatPeriodLabel, formatPeriodLong } from "@/lib/utils";
import type { Currency, FutureInstallmentReleasePoint } from "@/types/finance";

const CARD_PALETTE_LIGHT = ["#111318", "#0284c7", "#059669", "#d97706", "#4f46e5"];
const CARD_PALETTE_DARK = ["#34d399", "#38bdf8", "#818cf8", "#fbbf24", "#fb7185"];

interface CommitmentsTooltipEntry {
  name?: string | number;
  value?: number | string | Array<number | string>;
  color?: string;
  payload?: {
    total?: number;
    cuotas?: number;
    cuotasOnly?: number;
    onePay?: number;
    fijos?: number;
    libre?: number | null;
    income?: number;
  };
}

function CommitmentsTooltip({
  active,
  payload,
  label,
  isDark,
  currency,
  includeFixed,
  incomeLabel = "Ingreso base",
}: {
  active?: boolean;
  payload?: readonly CommitmentsTooltipEntry[];
  label?: string | number;
  isDark: boolean;
  currency: Currency;
  includeFixed: boolean;
  incomeLabel?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;

  const row = payload[0]?.payload;
  const fallbackSum = payload.reduce(
    (acc, item) => acc + (Number(item.value ?? 0) || 0),
    0
  );
  const rawTotal = row?.total;
  const total =
    typeof rawTotal === "number" && Number.isFinite(rawTotal)
      ? rawTotal
      : fallbackSum;

  if (includeFixed && row) {
    const tarjetas = Number(row.cuotas ?? 0) || 0;
    const cuotasOnly = Number(row.cuotasOnly ?? 0) || 0;
    const onePay = Number(row.onePay ?? 0) || 0;
    const fijos = Number(row.fijos ?? 0) || 0;
    const income = Number(row.income ?? 0) || 0;
    const libre = typeof row.libre === "number" ? row.libre : null;
    const librePct =
      income > 0 && libre !== null ? Math.round((libre / income) * 100) : null;

    return (
      <div
        className={`min-w-[230px] rounded-xl border px-3 py-2.5 text-xs ${
          isDark
            ? "border-[#2a3446] bg-[#11161f] text-[#f3f4f6]"
            : "border-[#e2dfd6] bg-white text-[#111318] shadow-[0_8px_20px_rgba(17,19,24,0.08)]"
        }`}
      >
        <p className="mb-1.5 font-bold">{label}</p>
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: isDark ? "#818cf8" : "#4f46e5" }}
              />
              Tarjetas
            </span>
            <span className="font-mono-num font-semibold">
              {formatMoney(tarjetas, currency)}
            </span>
          </div>
          {onePay > 0 && (
            <p className="font-mono-num pl-3.5 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
              Cuotas {formatMoney(cuotasOnly, currency)} · 1 pago{" "}
              {formatMoney(onePay, currency)}
            </p>
          )}
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: isDark ? "#fbbf24" : "#d97706" }}
              />
              Fijos estimados
            </span>
            <span className="font-mono-num font-semibold">
              {formatMoney(fijos, currency)}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-[#e2dfd6] pt-1.5 font-bold dark:border-[#2a3446]">
            <span>Total comprometido</span>
            <span className="font-mono-num">{formatMoney(total, currency)}</span>
          </div>
          {income > 0 && libre !== null && (
            <div className="mt-1 space-y-1 border-t border-[#e2dfd6] pt-1.5 dark:border-[#2a3446]">
              <div className="flex items-center justify-between gap-4 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                <span>{incomeLabel}</span>
                <span className="font-mono-num">
                  {formatMoney(income, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 font-bold">
                <span>Plata libre estimada</span>
                <span
                  className={`font-mono-num ${
                    libre >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {formatMoney(libre, currency)}
                  {librePct !== null ? ` (${librePct}%)` : ""}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const visibleItems = payload.filter(
    (item) => (Number(item.value ?? 0) || 0) > 0
  );
  const itemsToRender =
    visibleItems.length > 0 ? visibleItems : payload.slice(0, 1);

  const cuotasOnly = Number(row?.cuotasOnly ?? 0) || 0;
  const onePay = Number(row?.onePay ?? 0) || 0;

  return (
    <div
      className={`min-w-[205px] rounded-xl border px-3 py-2.5 text-xs ${
        isDark
          ? "border-[#2a3446] bg-[#11161f] text-[#f3f4f6]"
          : "border-[#e2dfd6] bg-white text-[#111318] shadow-[0_8px_20px_rgba(17,19,24,0.08)]"
      }`}
    >
      <p className="mb-1.5 font-bold">{label}</p>
      {total <= 0 ? (
        <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
          Sin consumos de tarjeta pendientes
        </p>
      ) : (
        <div className="space-y-1">
          {itemsToRender.map((item, idx) => (
            <div
              key={`${String(item.name ?? idx)}-${idx}`}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color ?? "#64748b" }}
                />
                {item.name}
              </span>
              <span className="font-mono-num font-semibold">
                {formatMoney(Number(item.value ?? 0) || 0, currency)}
              </span>
            </div>
          ))}
          <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-[#e2dfd6] pt-1.5 font-bold dark:border-[#2a3446]">
            <span>Total tarjetas</span>
            <span className="font-mono-num">
              {formatMoney(total, currency)}
            </span>
          </div>
          {onePay > 0 && (
            <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
              Cuotas {formatMoney(cuotasOnly, currency)} · 1 pago{" "}
              {formatMoney(onePay, currency)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

interface ReleasesChartRow {
  periodo: string;
  label: string;
  liberadoMes: number;
  liberadoAcumulado: number;
  point: FutureInstallmentReleasePoint;
}

function ReleasesTooltip({
  active,
  payload,
  isDark,
  currency,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ReleasesChartRow }>;
  isDark: boolean;
  currency: Currency;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  const { point, liberadoMes, liberadoAcumulado } = row;
  return (
    <div
      className={`max-w-[260px] rounded-xl border px-3 py-2.5 text-xs ${
        isDark
          ? "border-[#2a3446] bg-[#11161f] text-[#f3f4f6]"
          : "border-[#e2dfd6] bg-white text-[#111318] shadow-[0_8px_20px_rgba(17,19,24,0.08)]"
      }`}
    >
      <p className="mb-1.5 font-bold capitalize">
        {formatPeriodLong(point.periodo)}
      </p>
      {point.planesFinalizados.length === 0 ? (
        <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
          Sin vencimientos nuevos este mes
        </p>
      ) : (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[11px] text-[#49505b] dark:text-[#d1d5db]">
              Se libera este mes
            </span>
            <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
              +{formatMoney(liberadoMes, currency)}
            </span>
          </div>
          <div className="space-y-0.5 border-t border-[#e2dfd6] pt-1 text-[11px] dark:border-[#2a3446]">
            {point.planesFinalizados.slice(0, 4).map((item) => (
              <div
                key={item.planId}
                className="flex items-center justify-between gap-3 text-[#49505b] dark:text-[#d1d5db]"
              >
                <span className="truncate">
                  {item.descripcion} ({item.cantidadCuotas}c)
                </span>
                <span className="font-mono-num shrink-0 font-semibold">
                  {formatMoney(
                    currency === "USD" ? item.montoMensualUsd : item.montoMensualArs,
                    currency
                  )}
                </span>
              </div>
            ))}
            {point.planesFinalizados.length > 4 && (
              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                +{point.planesFinalizados.length - 4} más...
              </p>
            )}
          </div>
        </div>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-4 border-t border-[#e2dfd6] pt-1.5 text-[11px] font-bold dark:border-[#2a3446]">
        <span>Alivio acumulado/mes</span>
        <span className="font-mono-num text-indigo-700 dark:text-indigo-400">
          +{formatMoney(liberadoAcumulado, currency)}
        </span>
      </div>
    </div>
  );
}

export function ProjectionAndUsdCharts() {
  const {
    futureCommitments,
    futureCommitmentsWithFixed,
    futureInstallmentReleases,
    historicalUsdSeries,
    displayCurrency,
    currentFxRate,
    theme,
  } = useFinance();

  const [selectedReleasePeriod, setSelectedReleasePeriod] = useState<string | null>(
    null
  );
  const [includeFixed, setIncludeFixed] = useState(false);
  const [showFixedBreakdown, setShowFixedBreakdown] = useState(false);

  const isDark = theme === "dark";
  const cardPalette = isDark ? CARD_PALETTE_DARK : CARD_PALETTE_LIGHT;

  const cardNames = useMemo(() => {
    const names = new Set<string>();
    for (const pt of futureCommitments) {
      Object.keys(pt.byCard).forEach((k) => names.add(k));
    }
    return Array.from(names);
  }, [futureCommitments]);

  const fxDivisor = currentFxRate > 0 ? currentFxRate : 1;

  const commitmentsChartData = useMemo(
    () =>
      futureCommitments.map((pt) => {
        const row: Record<string, string | number> = {
          label: pt.label,
          total: displayCurrency === "USD" ? pt.totalUsd : pt.totalArs,
          cuotasOnly:
            displayCurrency === "USD"
              ? (pt.cuotasOnlyUsd ?? pt.totalUsd)
              : (pt.cuotasOnlyArs ?? pt.totalArs),
          onePay:
            displayCurrency === "USD" ? (pt.onePayUsd ?? 0) : (pt.onePayArs ?? 0),
        };
        for (const name of cardNames) {
          const arsVal = pt.byCard[name] ?? 0;
          row[name] =
            displayCurrency === "USD"
              ? Number((arsVal / fxDivisor).toFixed(2))
              : arsVal;
        }
        return row;
      }),
    [futureCommitments, cardNames, displayCurrency, fxDivisor]
  );

  const incomeDisplay =
    displayCurrency === "USD"
      ? futureCommitmentsWithFixed.estimatedMonthlyIncomeUsd
      : futureCommitmentsWithFixed.estimatedMonthlyIncomeArs;

  const isSalaryBasedIncome =
    futureCommitmentsWithFixed.incomeSourceKind === "SALARY_CATEGORY" ||
    futureCommitmentsWithFixed.incomeSourceKind === "SALARY_KEYWORD";
  const incomeTooltipLabel = isSalaryBasedIncome
    ? "Sueldo / Honorarios base"
    : "Ingreso base";
  const incomeRefLineLabel = isSalaryBasedIncome ? "Sueldo" : "Ingreso";

  const monthlyFixedDisplay =
    displayCurrency === "USD"
      ? futureCommitmentsWithFixed.totalMensualFijosUsd
      : futureCommitmentsWithFixed.totalMensualFijosArs;

  const fixedChartData = useMemo(
    () =>
      futureCommitmentsWithFixed.months.map((m, idx) => {
        const rawPt = futureCommitments[idx];
        return {
          label: m.label,
          cuotas: displayCurrency === "USD" ? m.cuotasUsd : m.cuotasArs,
          cuotasOnly:
            displayCurrency === "USD"
              ? (rawPt?.cuotasOnlyUsd ?? m.cuotasUsd)
              : (rawPt?.cuotasOnlyArs ?? m.cuotasArs),
          onePay:
            displayCurrency === "USD"
              ? (rawPt?.onePayUsd ?? 0)
              : (rawPt?.onePayArs ?? 0),
          fijos:
            displayCurrency === "USD"
              ? m.fijosAdicionalesUsd
              : m.fijosAdicionalesArs,
          total:
            displayCurrency === "USD"
              ? m.totalComprometidoUsd
              : m.totalComprometidoArs,
          libre:
            displayCurrency === "USD" ? m.libreEstimadoUsd : m.libreEstimadoArs,
          income: incomeDisplay,
        };
      }),
    [
      futureCommitmentsWithFixed.months,
      futureCommitments,
      displayCurrency,
      incomeDisplay,
    ]
  );

  const firstFixedMonth = fixedChartData[0] ?? null;
  const fixedYMax = useMemo(() => {
    const maxBar = fixedChartData.reduce((mx, r) => Math.max(mx, r.total), 0);
    const peak = Math.max(maxBar, incomeDisplay);
    return peak > 0 ? Math.ceil(peak * 1.12) : undefined;
  }, [fixedChartData, incomeDisplay]);

  const releasesChartData = useMemo<ReleasesChartRow[]>(
    () =>
      futureInstallmentReleases.map((pt) => ({
        periodo: pt.periodo,
        label: pt.label,
        liberadoMes:
          displayCurrency === "USD" ? pt.liberadoMesUsd : pt.liberadoMesArs,
        liberadoAcumulado:
          displayCurrency === "USD"
            ? pt.liberadoAcumuladoUsd
            : pt.liberadoAcumuladoArs,
        point: pt,
      })),
    [futureInstallmentReleases, displayCurrency]
  );

  const monthsWithReleases = useMemo(
    () => futureInstallmentReleases.filter((pt) => pt.planesFinalizados.length > 0),
    [futureInstallmentReleases]
  );

  const activeReleasePoint = useMemo(() => {
    if (monthsWithReleases.length === 0) return null;
    if (selectedReleasePeriod) {
      const found = monthsWithReleases.find(
        (m) => m.periodo === selectedReleasePeriod
      );
      if (found) return found;
    }
    return monthsWithReleases[0];
  }, [monthsWithReleases, selectedReleasePeriod]);

  const firstReleasePoint = monthsWithReleases[0] ?? null;
  const lastReleasePoint =
    futureInstallmentReleases[futureInstallmentReleases.length - 1] ?? null;
  const cumulative12mRelief = lastReleasePoint
    ? displayCurrency === "USD"
      ? lastReleasePoint.liberadoAcumuladoUsd
      : lastReleasePoint.liberadoAcumuladoArs
    : 0;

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

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Sueldo comprometido a futuro (12 meses)
          </h3>
          <div className="inline-flex shrink-0 self-start rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-0.5 text-xs font-semibold sm:self-auto dark:border-[#1f2735] dark:bg-[#0d1118]">
            <button
              type="button"
              onClick={() => {
                setIncludeFixed(false);
                setShowFixedBreakdown(false);
              }}
              className={`rounded-lg px-2.5 py-1 transition ${
                !includeFixed
                  ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                  : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              }`}
            >
              Solo tarjetas
            </button>
            <button
              type="button"
              onClick={() => setIncludeFixed(true)}
              className={`rounded-lg px-2.5 py-1 transition ${
                includeFixed
                  ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                  : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              }`}
            >
              + Fijos
            </button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {includeFixed && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowFixedBreakdown((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-950"
                >
                  <span>
                    Fijos est.:{" "}
                    <span className="font-mono-num font-bold">
                      {formatMoney(monthlyFixedDisplay, displayCurrency)}/mes
                    </span>
                  </span>
                  {showFixedBreakdown ? (
                    <ChevronUp className="h-3 w-3 shrink-0" />
                  ) : (
                    <ChevronDown className="h-3 w-3 shrink-0" />
                  )}
                </button>

                {incomeDisplay > 0 &&
                  firstFixedMonth &&
                  firstFixedMonth.libre !== null && (
                    <Badge
                      variant={firstFixedMonth.libre >= 0 ? "success" : "danger"}
                      className="text-[11px]"
                    >
                      Libre {firstFixedMonth.label}:{" "}
                      <span className="font-mono-num">
                        {formatMoney(firstFixedMonth.libre, displayCurrency)}
                      </span>
                    </Badge>
                  )}
              </div>

              {showFixedBreakdown && (
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
                  {futureCommitmentsWithFixed.items.length === 0 ? (
                    <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Sin plantillas recurrentes ni gastos marcados como Fijo en los últimos meses.
                    </p>
                  ) : (
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {futureCommitmentsWithFixed.items.map((item) => {
                        const val =
                          displayCurrency === "USD"
                            ? item.montoMensualUsd
                            : item.montoMensualArs;
                        return (
                          <div
                            key={item.key}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="truncate font-medium text-[#111318] dark:text-[#f3f4f6]">
                                {item.label}
                              </span>
                              <span className="shrink-0 rounded-md border border-[#e2dfd6] bg-white px-1.5 py-0.5 text-[10px] text-[#747b88] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]">
                                {item.source === "RECURRING_TEMPLATE"
                                  ? "Recurrente"
                                  : `Fijo (prom. ${item.monthsSampled ?? 1}m)`}
                              </span>
                            </div>
                            <span className="font-mono-num shrink-0 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                              {formatMoney(val, displayCurrency)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              {includeFixed ? (
                <ComposedChart data={fixedChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                  <XAxis
                    dataKey="label"
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    minTickGap={16}
                  />
                  <YAxis
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    domain={fixedYMax ? [0, fixedYMax] : undefined}
                    tickFormatter={(v) =>
                      displayCurrency === "USD"
                        ? `U$S ${v}`
                        : v >= 1000000
                          ? `${(v / 1000000).toFixed(1)}M`
                          : `${Math.round(v / 1000)}k`
                    }
                  />
                  <Tooltip
                    content={(props) => (
                      <CommitmentsTooltip
                        active={props.active}
                        label={props.label}
                        payload={
                          props.payload as
                            | readonly CommitmentsTooltipEntry[]
                            | undefined
                        }
                        isDark={isDark}
                        currency={displayCurrency}
                        includeFixed
                        incomeLabel={incomeTooltipLabel}
                      />
                    )}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                  {incomeDisplay > 0 && (
                    <ReferenceLine
                      y={incomeDisplay}
                      stroke={isDark ? "#34d399" : "#059669"}
                      strokeDasharray="5 4"
                      strokeWidth={1.5}
                      label={{
                        value: incomeRefLineLabel,
                        position: "insideTopRight",
                        fill: isDark ? "#34d399" : "#059669",
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                  )}
                  <Bar
                    dataKey="cuotas"
                    name="Tarjetas"
                    stackId="commitments"
                    fill={isDark ? "#818cf8" : "#4f46e5"}
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="fijos"
                    name="Fijos estimados"
                    stackId="commitments"
                    fill={isDark ? "#fbbf24" : "#d97706"}
                    radius={[4, 4, 0, 0]}
                  />
                </ComposedChart>
              ) : (
                <BarChart data={commitmentsChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                  <XAxis
                    dataKey="label"
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    minTickGap={16}
                  />
                  <YAxis
                    tick={chartTickStyle}
                    stroke={chartGridStroke}
                    tickFormatter={(v) =>
                      displayCurrency === "USD"
                        ? `U$S ${v}`
                        : v >= 1000000
                          ? `${(v / 1000000).toFixed(1)}M`
                          : `${Math.round(v / 1000)}k`
                    }
                  />
                  <Tooltip
                    content={(props) => (
                      <CommitmentsTooltip
                        active={props.active}
                        label={props.label}
                        payload={
                          props.payload as
                            | readonly CommitmentsTooltipEntry[]
                            | undefined
                        }
                        isDark={isDark}
                        currency={displayCurrency}
                        includeFixed={false}
                      />
                    )}
                  />
                  <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                  {cardNames.length === 0 ? (
                    <Bar
                      dataKey="total"
                      name="Sin consumos"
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
              )}
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Evolución histórica en USD constantes
          </h3>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={historicalUsdSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                <XAxis
                  dataKey="label"
                  tick={chartTickStyle}
                  stroke={chartGridStroke}
                  minTickGap={16}
                />
                <YAxis
                  tick={chartTickStyle}
                  stroke={chartGridStroke}
                  tickFormatter={(v) => `U$S ${v}`}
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

      {/* PLATA QUE SE LIBERA POR FIN DE CUOTAS (PRÓXIMOS 12 MESES) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Plata que se libera por fin de cuotas (12 meses)
            </h3>
          </div>

          {firstReleasePoint && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="success">
                Próx.: {firstReleasePoint.label} · +
                {formatMoney(
                  displayCurrency === "USD"
                    ? firstReleasePoint.liberadoMesUsd
                    : firstReleasePoint.liberadoMesArs,
                  displayCurrency
                )}
                /mes
              </Badge>
              <Badge variant="indigo">
                Alivio en 12m: +{formatMoney(cumulative12mRelief, displayCurrency)}/mes
              </Badge>
            </div>
          )}
        </CardHeader>

        <CardContent>
          {monthsWithReleases.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#e2dfd6] p-6 text-center text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
              No tenés compras en cuotas (2+ cuotas) con vencimiento en los próximos 12 meses para este espacio.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="h-64 w-full min-w-0 lg:col-span-7">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={releasesChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} />
                    <XAxis
                      dataKey="label"
                      tick={chartTickStyle}
                      stroke={chartGridStroke}
                      minTickGap={16}
                    />
                    <YAxis
                      tick={chartTickStyle}
                      stroke={chartGridStroke}
                      tickFormatter={(v) =>
                        displayCurrency === "USD"
                          ? `U$S ${v}`
                          : v >= 1000000
                            ? `${(v / 1000000).toFixed(1)}M`
                            : `${Math.round(v / 1000)}k`
                      }
                    />
                    <Tooltip
                      content={(props) => (
                        <ReleasesTooltip
                          active={props.active}
                          payload={
                            props.payload as
                              | ReadonlyArray<{ payload?: ReleasesChartRow }>
                              | undefined
                          }
                          isDark={isDark}
                          currency={displayCurrency}
                        />
                      )}
                    />
                    <Legend wrapperStyle={{ fontSize: 11, color: chartTickStyle.fill }} />
                    <Bar
                      dataKey="liberadoMes"
                      name="Se libera ese mes"
                      fill={isDark ? "#34d399" : "#059669"}
                      radius={[4, 4, 0, 0]}
                      className="cursor-pointer"
                      onClick={(barData) => {
                        const row = (barData as { payload?: ReleasesChartRow } | null)
                          ?.payload;
                        if (row && row.point.planesFinalizados.length > 0) {
                          setSelectedReleasePeriod(row.periodo);
                        }
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="liberadoAcumulado"
                      name="Alivio acumulado/mes"
                      stroke={isDark ? "#818cf8" : "#4f46e5"}
                      strokeWidth={2.25}
                      strokeDasharray="4 4"
                      dot={{ r: 3 }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="min-w-0 space-y-3 lg:col-span-5">
                <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
                  {monthsWithReleases.map((m) => {
                    const isSelected = activeReleasePoint?.periodo === m.periodo;
                    const monthAmount =
                      displayCurrency === "USD" ? m.liberadoMesUsd : m.liberadoMesArs;
                    return (
                      <button
                        key={m.periodo}
                        type="button"
                        onClick={() => setSelectedReleasePeriod(m.periodo)}
                        className={`font-mono-num shrink-0 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
                          isSelected
                            ? "border-[#111318] bg-[#111318] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0a0d12]"
                            : "border-[#e2dfd6] bg-[#faf9f6] text-[#49505b] hover:bg-[#eceae3] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1b2230]"
                        }`}
                      >
                        {m.label} · +{formatMoney(monthAmount, displayCurrency)}
                      </button>
                    );
                  })}
                </div>

                {activeReleasePoint && (
                  <div className="space-y-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                    <div>
                      <p className="text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                        A partir de{" "}
                        <span className="capitalize">
                          {formatPeriodLong(activeReleasePoint.periodo)}
                        </span>{" "}
                        se liberan{" "}
                        <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                          +
                          {formatMoney(
                            displayCurrency === "USD"
                              ? activeReleasePoint.liberadoMesUsd
                              : activeReleasePoint.liberadoMesArs,
                            displayCurrency
                          )}
                          /mes
                        </span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Alivio acumulado desde hoy:{" "}
                        <span className="font-mono-num font-semibold text-indigo-700 dark:text-indigo-400">
                          +
                          {formatMoney(
                            displayCurrency === "USD"
                              ? activeReleasePoint.liberadoAcumuladoUsd
                              : activeReleasePoint.liberadoAcumuladoArs,
                            displayCurrency
                          )}
                          /mes
                        </span>
                      </p>
                    </div>

                    <div className="divide-y divide-[#e2dfd6] rounded-lg border border-[#e2dfd6] bg-white dark:divide-[#1f2735] dark:border-[#2a3446] dark:bg-[#11161f]">
                      {activeReleasePoint.planesFinalizados.map((item) => {
                        const val =
                          displayCurrency === "USD"
                            ? item.montoMensualUsd
                            : item.montoMensualArs;
                        return (
                          <div
                            key={item.planId}
                            className="flex items-start justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-[#111318] dark:text-[#f3f4f6]">
                                {item.descripcion}
                              </p>
                              <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                                {item.cardName} · {item.cantidadCuotas} cuotas · última en{" "}
                                {formatPeriodLabel(item.ultimaCuotaPeriodo)}
                              </p>
                            </div>
                            <span className="font-mono-num shrink-0 font-bold text-emerald-700 dark:text-emerald-400">
                              +{formatMoney(val, displayCurrency)}/mes
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
