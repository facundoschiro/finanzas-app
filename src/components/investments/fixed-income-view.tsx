"use client";

import React, { useMemo, useState } from "react";
import {
  Calendar,
  Coins,
  Plus,
  Settings2,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import { buildFixedIncomeAndIncomeCalendar } from "@/lib/investments/fixed-income-engine";
import { cn, formatDateDisplay, formatMoney, getTodayIso } from "@/lib/utils";

export function FixedIncomeView() {
  const {
    portfolioSummary,
    valuations,
    latestRatesMap,
    settings,
    displayCurrency,
    openOperationModal,
    setSelectedAssetId,
  } = useInvestments();

  const [eventFilter, setEventFilter] = useState<"ALL" | "BONOS" | "DIVIDENDOS">("ALL");

  const refFx = latestRatesMap[settings.dolar_referencia] || latestRatesMap.CCL || 1;
  const dashboard = useMemo(
    () =>
      buildFixedIncomeAndIncomeCalendar({
        summary: portfolioSummary,
        valuations,
        referenceFxRate: refFx,
      }),
    [portfolioSummary, valuations, refFx]
  );

  const isUsd = displayCurrency === "USD";
  const chartData = useMemo(
    () =>
      dashboard.monthlyBuckets.map((b) => ({
        monthLabel: b.monthLabel,
        cupones: isUsd ? b.couponsUsd : Math.round(b.couponsUsd * refFx),
        amortizaciones: isUsd
          ? b.amortizationsUsd
          : Math.round(b.amortizationsUsd * refFx),
        dividendos: isUsd ? b.dividendsUsd : Math.round(b.dividendsUsd * refFx),
      })),
    [dashboard.monthlyBuckets, isUsd, refFx]
  );

  const filteredEvents = useMemo(
    () =>
      dashboard.upcomingEvents.filter((ev) => {
        if (eventFilter === "BONOS") return ev.kind !== "DIVIDENDO_EST";
        if (eventFilter === "DIVIDENDOS") return ev.kind === "DIVIDENDO_EST";
        return true;
      }),
    [dashboard.upcomingEvents, eventFilter]
  );

  const today = getTodayIso();

  return (
    <div className="space-y-5">
      {/* KPIs SUPERIORES */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Cobros proyectados (12M)
            </span>
            <p className="font-mono-num mt-1 text-xl font-extrabold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(
                isUsd ? dashboard.total12mUsd : dashboard.total12mArs,
                displayCurrency
              )}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              ≈{" "}
              {formatMoney(
                isUsd ? dashboard.total12mArs : dashboard.total12mUsd,
                isUsd ? "ARS" : "USD"
              )}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Renta Fija (Cupones + Amort.)
            </span>
            <p className="font-mono-num mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-400">
              {formatMoney(
                isUsd
                  ? dashboard.total12mCouponsAndAmortUsd
                  : dashboard.total12mCouponsAndAmortUsd * refFx,
                displayCurrency
              )}
            </p>
            <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              {dashboard.bonds.length} bonos / ONs en cartera
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Dividendos netos estimados
            </span>
            <p className="font-mono-num mt-1 text-xl font-extrabold text-indigo-600 dark:text-indigo-400">
              {formatMoney(
                isUsd
                  ? dashboard.total12mDividendsUsd
                  : dashboard.total12mDividendsUsd * refFx,
                displayCurrency
              )}
            </p>
            <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              CEDEARs y ETFs descontando withholding
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              TIR y Duration ponderada
            </span>
            <p className="font-mono-num mt-1 text-xl font-extrabold text-[#111318] dark:text-[#f3f4f6]">
              {dashboard.weightedAvgYtmPct !== null
                ? `${dashboard.weightedAvgYtmPct.toFixed(1)}% TIR`
                : "—"}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Dur: {dashboard.weightedAvgDurationYears ?? "—"} años · Paridad:{" "}
              {dashboard.weightedAvgParityPct !== null
                ? `${dashboard.weightedAvgParityPct.toFixed(1)}%`
                : "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* GRÁFICO MENSUAL 12M */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div>
            <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              Flujos de caja proyectados (próximos 12 meses)
            </h3>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Cupones, amortizaciones de capital y dividendos netos estimados expresados en{" "}
              {displayCurrency}.
            </p>
          </div>
          <Badge variant="indigo">{displayCurrency}</Badge>
        </CardHeader>
        <CardContent>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart data={chartData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fontSize: 11, fill: "#747b88" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatMoney(Number(v), displayCurrency, true)}
                  tick={{ fontSize: 11, fill: "#747b88" }}
                  axisLine={false}
                  tickLine={false}
                  width={74}
                />
                <Tooltip
                  formatter={(v, name) => [
                    formatMoney(Number(v) || 0, displayCurrency),
                    name === "cupones"
                      ? "Cupones"
                      : name === "amortizaciones"
                        ? "Amortizaciones"
                        : "Dividendos est.",
                  ]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="cupones" name="Cupones" stackId="a" fill="#10b981" radius={[0, 0, 0, 0]} />
                <Bar dataKey="amortizaciones" name="Amortizaciones" stackId="a" fill="#4f46e5" radius={[0, 0, 0, 0]} />
                <Bar dataKey="dividendos" name="Dividendos est." stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* ANALÍTICA DE BONOS Y ONs EN CARTERA */}
      <Card>
        <CardHeader className="pb-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            <Coins className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Bonos y Obligaciones Negociables en cartera ({dashboard.bonds.length})
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Métricas en vivo cada 100 VN. Tocá &ldquo;Configurar&rdquo; en cualquier bono para editar su cronograma custom.
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {dashboard.bonds.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#747b88] dark:text-[#9ca3af]">
              No tenés tenencia activa en Bonos u ONs. Cargá una operación de renta fija para ver TIR, Paridad y Duration.
            </p>
          ) : (
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                <tr>
                  <th className="px-4 py-2.5">Instrumento</th>
                  <th className="px-3 py-2.5 text-right">Precio c/100 VN</th>
                  <th className="px-3 py-2.5 text-right">Val. Técnico</th>
                  <th className="px-3 py-2.5 text-right">Paridad</th>
                  <th className="px-3 py-2.5 text-right">TIR (YTM)</th>
                  <th className="px-3 py-2.5 text-right">Duration</th>
                  <th className="px-3 py-2.5 text-right">Próx. Cobro</th>
                  <th className="px-4 py-2.5 text-right">Ajustes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                {dashboard.bonds.map((b) => (
                  <tr key={b.assetId} className="hover:bg-[#faf9f6] dark:hover:bg-[#171d29]/50">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {b.ticker}
                        </span>
                        <Badge
                          variant={
                            b.scheduleSource === "CUSTOM"
                              ? "indigo"
                              : b.scheduleSource === "PRESET"
                                ? "success"
                                : "warning"
                          }
                          className="text-[10px]"
                        >
                          {b.scheduleSource === "CUSTOM"
                            ? "Custom"
                            : b.scheduleSource === "PRESET"
                              ? "Oficial"
                              : "Sin cronograma"}
                        </Badge>
                      </div>
                      <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        VN {b.cantidadNominal.toLocaleString("es-AR")} · Residual {b.residualVnPct.toFixed(1)}%
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold">
                      {formatMoney(b.marketPricePer100Vn, b.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num">
                      {formatMoney(b.technicalValuePer100Vn, b.currency)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-semibold">
                      {b.parityPct !== null ? `${b.parityPct.toFixed(1)}%` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                      {b.ytmPct !== null ? `${b.ytmPct.toFixed(2)}%` : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-num">
                      {b.modifiedDurationYears !== null
                        ? `${b.modifiedDurationYears.toFixed(2)} a`
                        : "—"}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {b.nextPaymentDate && b.nextPaymentAmountNative !== null ? (
                        <div>
                          <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {formatMoney(b.nextPaymentAmountNative, b.currency)}
                          </span>
                          <span className="block text-[10px] text-[#747b88]">
                            {formatDateDisplay(b.nextPaymentDate)}
                          </span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedAssetId(b.assetId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                      >
                        <Settings2 className="h-3 w-3" /> Cronograma
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* AGENDA DE PRÓXIMOS COBROS */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              <Calendar className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Agenda de cobros próximos 12 meses ({filteredEvents.length})
            </h3>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            {(
              [
                { id: "ALL", label: "Todos" },
                { id: "BONOS", label: "Cupones & Amort." },
                { id: "DIVIDENDOS", label: "Dividendos est." },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEventFilter(tab.id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 font-semibold transition",
                  eventFilter === tab.id
                    ? "border-[#111318] bg-[#111318] text-white dark:border-[#eceae3] dark:bg-[#eceae3] dark:text-[#0a0d12]"
                    : "border-[#e2dfd6] bg-white text-[#5e6573] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="divide-y divide-[#e2dfd6] p-0 dark:divide-[#1f2735]">
          {filteredEvents.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#747b88] dark:text-[#9ca3af]">
              No hay eventos proyectados para este filtro.
            </p>
          ) : (
            filteredEvents.slice(0, 40).map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num font-semibold text-[#5e6573] dark:text-[#9ca3af]">
                      {formatDateDisplay(ev.date)}
                    </span>
                    <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {ev.ticker}
                    </span>
                    <Badge
                      variant={
                        ev.kind === "DIVIDENDO_EST"
                          ? "warning"
                          : ev.kind === "CUPON_Y_AMORT"
                            ? "indigo"
                            : "success"
                      }
                      className="text-[10px]"
                    >
                      {ev.kind === "CUPON_Y_AMORT"
                        ? "Cupón + Amortización"
                        : ev.kind === "AMORTIZACION"
                          ? "Amortización"
                          : ev.kind === "CUPON"
                            ? "Cupón"
                            : "Dividendo est."}
                    </Badge>
                  </div>
                  <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    {ev.nombre}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="font-mono-num block font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {formatMoney(ev.amountNative, ev.currency)}
                    </span>
                    <span className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                      ≈{" "}
                      {formatMoney(
                        isUsd ? ev.amountArs : ev.amountUsd,
                        isUsd ? "ARS" : "USD"
                      )}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openOperationModal({
                        assetId: ev.assetId,
                        tipo: "DIVIDENDO",
                        precio_unitario: ev.amountNative,
                        moneda: ev.currency,
                        fecha: ev.date <= today ? ev.date : today,
                        notas: `Acreditación ${ev.kind} ${ev.ticker} (${ev.date})`,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300"
                  >
                    <Plus className="h-3 w-3" /> Acreditar cobro
                  </button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
