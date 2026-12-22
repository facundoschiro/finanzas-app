"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Download,
  FileText,
  Landmark,
} from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import { downloadTextFile } from "@/lib/finance/browser-download";
import {
  buildAnnualTaxReport,
  exportTaxReportToCsv,
  exportTaxReportToMarkdown,
} from "@/lib/investments/tax-report-engine";
import { cn, formatDateDisplay, formatMoney } from "@/lib/utils";

export function TaxReportView() {
  const { assets, transactions, quotes, latestRatesMap, settings } =
    useInvestments();

  const availableYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear(), new Date().getFullYear() - 1]);
    for (const tx of transactions) {
      const y = Number(tx.fecha.slice(0, 4));
      if (Number.isFinite(y) && y >= 2000) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [transactions]);

  const [selectedYear, setSelectedYear] = useState<number>(
    availableYears[0] ?? new Date().getFullYear()
  );
  const [activeTab, setActiveTab] = useState<
    "HOLDINGS" | "SALES" | "INCOME"
  >("HOLDINGS");

  const refFx =
    latestRatesMap[settings.dolar_referencia] || latestRatesMap.CCL || 1200;

  const report = useMemo(
    () =>
      buildAnnualTaxReport({
        year: selectedYear,
        assets,
        transactions,
        quotesByAssetId: quotes,
        referenceFxRate: refFx,
      }),
    [selectedYear, assets, transactions, quotes, refFx]
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              <Landmark className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />
              Reporte Impositivo Anual (Cierre 31/12/{selectedYear})
            </h2>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Tenencias al cierre para Bienes Personales, compraventas cerradas y rentas del ejercicio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 font-mono-num text-xs font-bold text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  Año {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `reporte-fiscal-inversiones-${selectedYear}.csv`,
                  exportTaxReportToCsv(report),
                  "text/csv;charset=utf-8;"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 text-xs font-semibold text-[#111318] hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  `reporte-fiscal-inversiones-${selectedYear}.md`,
                  exportTaxReportToMarkdown(report),
                  "text/markdown;charset=utf-8;"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#252a34] dark:bg-indigo-500"
            >
              <FileText className="h-3.5 w-3.5" /> Markdown
            </button>
          </div>
        </CardHeader>

        <CardContent className="pt-0">
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-[11px] text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Papel de trabajo orientativo:</strong> la clasificación fiscal y las cotizaciones deben validarse con tu contador frente a las valuaciones oficiales publicadas por ARCA/AFIP al 31/12/{selectedYear}.
            </span>
          </div>
        </CardContent>
      </Card>

      {/* KPIs FISCALES */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Valuación 31/12/{selectedYear}
            </span>
            <p className="font-mono-num mt-1 text-lg font-extrabold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(report.totals.valuacionDec31Ars, "ARS")}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88]">
              ≈ {formatMoney(report.totals.valuacionDec31Usd, "USD")}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Gravado vs. Exento (BBPP)
            </span>
            <p className="font-mono-num mt-1 text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
              {formatMoney(report.totals.valuacionGravadaOrientativaArs, "ARS")}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              Exento/Resp. Sust.: {formatMoney(report.totals.valuacionExentaOrientativaArs, "ARS")}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Resultado Compraventa
            </span>
            <p
              className={cn(
                "font-mono-num mt-1 text-lg font-extrabold",
                report.totals.realizedResultArs >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-700 dark:text-rose-400"
              )}
            >
              {formatMoney(report.totals.realizedResultArs, "ARS")}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88]">
              {report.realizedSales.length} ventas cerradas · ≈ {formatMoney(report.totals.realizedResultUsd, "USD")}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Rentas Netas (Div./Cupones)
            </span>
            <p className="font-mono-num mt-1 text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
              {formatMoney(report.totals.incomeNetoArs, "ARS")}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88]">
              Gastos deducibles: {formatMoney(report.totals.gastosDeduciblesTotalesArs, "ARS")}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* PESTAÑAS DE DETALLE */}
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center gap-2 border-b border-[#e2dfd6] pb-3 dark:border-[#1f2735]">
          {(
            [
              {
                id: "HOLDINGS",
                label: `Tenencias 31/12 (${report.holdingsDec31.length})`,
              },
              {
                id: "SALES",
                label: `Compraventas (${report.realizedSales.length})`,
              },
              {
                id: "INCOME",
                label: `Dividendos & Cupones (${report.incomeEvents.length})`,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={cn(
                "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                activeTab === t.id
                  ? "border-[#111318] bg-[#111318] text-white dark:border-indigo-500 dark:bg-indigo-500"
                  : "border-[#e2dfd6] bg-white text-[#5e6573] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
              )}
            >
              {t.label}
            </button>
          ))}
        </CardHeader>

        <CardContent className="overflow-x-auto p-0">
          {activeTab === "HOLDINGS" && (
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                <tr>
                  <th className="px-4 py-2.5">Activo</th>
                  <th className="px-3 py-2.5 text-right">Cant. al 31/12</th>
                  <th className="px-3 py-2.5 text-right">Costo Fiscal ARS</th>
                  <th className="px-3 py-2.5 text-right">Valuación ARS</th>
                  <th className="px-3 py-2.5 text-right">Valuación USD</th>
                  <th className="px-4 py-2.5">Tratamiento BBPP (Orientativo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                {report.holdingsDec31.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[#747b88]">
                      Sin tenencias abiertas al 31/12/{selectedYear}.
                    </td>
                  </tr>
                ) : (
                  report.holdingsDec31.map((h) => (
                    <tr key={h.assetId}>
                      <td className="px-4 py-2.5">
                        <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {h.ticker}
                        </span>
                        <span className="block truncate text-[11px] text-[#747b88]">
                          {h.nombre}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {h.cantidadDec31.toLocaleString("es-AR")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(h.costoFiscalArs, "ARS")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-bold">
                        {formatMoney(h.valuacionDec31Ars, "ARS")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-[#5e6573] dark:text-[#9ca3af]">
                        {formatMoney(h.valuacionDec31Usd, "USD")}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={
                            h.bbppStatus === "EXENTO_SOBERANO"
                              ? "success"
                              : h.bbppStatus === "GRAVADO_CEDEAR_EXTERIOR"
                                ? "warning"
                                : "info"
                          }
                          className="text-[10px]"
                        >
                          {h.bbppLabel}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === "SALES" && (
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                <tr>
                  <th className="px-4 py-2.5">Fecha</th>
                  <th className="px-3 py-2.5">Ticker</th>
                  <th className="px-3 py-2.5">Fuente</th>
                  <th className="px-3 py-2.5 text-right">Venta Bruta ARS</th>
                  <th className="px-3 py-2.5 text-right">Costo Comp. ARS</th>
                  <th className="px-3 py-2.5 text-right">Gastos Ded.</th>
                  <th className="px-4 py-2.5 text-right">Resultado ARS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                {report.realizedSales.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[#747b88]">
                      No hubo ventas cerradas en {selectedYear}.
                    </td>
                  </tr>
                ) : (
                  report.realizedSales.map((s) => (
                    <tr key={s.txId}>
                      <td className="px-4 py-2.5 font-mono-num">
                        {formatDateDisplay(s.fecha)}
                      </td>
                      <td className="px-3 py-2.5 font-bold">{s.ticker}</td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant={s.fuente === "ARGENTINA" ? "info" : "indigo"}
                          className="text-[10px]"
                        >
                          Fuente {s.fuente === "ARGENTINA" ? "AR" : "Ext."}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(s.ventaBrutaArs, "ARS")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(s.costoComputableArs, "ARS")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(s.gastosDeduciblesArs, "ARS")}
                      </td>
                      <td
                        className={cn(
                          "px-4 py-2.5 text-right font-mono-num font-bold",
                          s.resultadoArs >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        )}
                      >
                        {formatMoney(s.resultadoArs, "ARS")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {activeTab === "INCOME" && (
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                <tr>
                  <th className="px-4 py-2.5">Fecha</th>
                  <th className="px-3 py-2.5">Ticker</th>
                  <th className="px-3 py-2.5">Fuente</th>
                  <th className="px-3 py-2.5 text-right">Bruto ARS</th>
                  <th className="px-3 py-2.5 text-right">Retenciones/Gastos</th>
                  <th className="px-4 py-2.5 text-right">Neto ARS / USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                {report.incomeEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-[#747b88]">
                      Sin dividendos ni cupones acreditados en {selectedYear}.
                    </td>
                  </tr>
                ) : (
                  report.incomeEvents.map((d) => (
                    <tr key={d.txId}>
                      <td className="px-4 py-2.5 font-mono-num">
                        {formatDateDisplay(d.fecha)}
                      </td>
                      <td className="px-3 py-2.5 font-bold">{d.ticker}</td>
                      <td className="px-3 py-2.5">
                        <Badge
                          variant={d.fuente === "ARGENTINA" ? "info" : "indigo"}
                          className="text-[10px]"
                        >
                          Fuente {d.fuente === "ARGENTINA" ? "AR" : "Ext."}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(d.brutoArs, "ARS")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(d.retencionGastosArs, "ARS")}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        {formatMoney(d.netoArs, "ARS")} ({formatMoney(d.netoUsd, "USD")})
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
