"use client";

import React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { cn, formatMoney } from "@/lib/utils";
import type {
  OperativeValuationInputs,
  OperativeValuationResult,
} from "@/types/investments";
import { InfoTip, formatCompactUsd, formatPct } from "./valuation-thermometer";

export function OperativeInputsFields({
  opInputs,
  setOpInputs,
  showBalanceOverride,
  setShowBalanceOverride,
  inputClass,
}: {
  opInputs: OperativeValuationInputs;
  setOpInputs: React.Dispatch<
    React.SetStateAction<OperativeValuationInputs | null>
  >;
  showBalanceOverride: boolean;
  setShowBalanceOverride: React.Dispatch<React.SetStateAction<boolean>>;
  inputClass: string;
}) {
  return (
    <>
      {/* Margen normalizado */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label className="flex items-center gap-1.5 font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Margen normalizado (FCF)
            <InfoTip text="Porcentaje de los ingresos que la empresa convierte en flujo de caja libre en un año normal. Evita distorsiones si hoy está reinvirtiendo fuerte." />
          </label>
          <span className="font-mono-num font-bold">
            {(opInputs.normalizedMargin * 100).toFixed(1)}%
          </span>
        </div>
        <input
          type="range"
          min="1"
          max="45"
          step="0.5"
          value={Number((opInputs.normalizedMargin * 100).toFixed(1))}
          onChange={(e) =>
            setOpInputs({
              ...opInputs,
              normalizedMargin: Number(e.target.value) / 100,
            })
          }
          className="w-full accent-indigo-600"
        />
      </div>

      {/* Crecimiento años 1-5 y 6-10 */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-1 font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Crec. años 1–5
              <InfoTip text="Tasa anual compuesta de crecimiento esperada para los próximos 5 años." />
            </label>
            <span className="font-mono-num font-bold">
              {(opInputs.growthStage1 * 100).toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min="-5"
            max="35"
            step="0.5"
            value={Number((opInputs.growthStage1 * 100).toFixed(1))}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                growthStage1: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-indigo-600"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-1 font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Crec. años 6–10
              <InfoTip text="Crecimiento moderado en la segunda etapa a medida que el negocio madura." />
            </label>
            <span className="font-mono-num font-bold">
              {(opInputs.growthStage2 * 100).toFixed(1)}%
            </span>
          </div>
          <input
            type="range"
            min="0"
            max="25"
            step="0.5"
            value={Number((opInputs.growthStage2 * 100).toFixed(1))}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                growthStage2: Number(e.target.value) / 100,
              })
            }
            className="w-full accent-indigo-600"
          />
        </div>
      </div>

      {/* WACC y Tasa terminal */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            WACC / Descuento (%)
            <InfoTip text="Tasa de retorno anual mínima que exigís por el riesgo de invertir en esta empresa (ej. 9% en EE.UU. estable, 10,5%-12% en emergentes)." />
          </label>
          <input
            type="number"
            step="0.15"
            min="3"
            max="25"
            value={Number((opInputs.wacc * 100).toFixed(2))}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                wacc: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Tasa terminal (%)
            <InfoTip text="Crecimiento perpetuo a partir del año 10. Por prudencia suele ir entre 1,5% y 3% (inflación/PBI largo plazo)." />
          </label>
          <input
            type="number"
            step="0.25"
            min="0"
            max="6"
            value={Number((opInputs.terminalGrowth * 100).toFixed(2))}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                terminalGrowth: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>

      {/* PER salida, Recompra/Dilución, Margen objetivo */}
      <div className="grid grid-cols-3 gap-2">
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
            PER año 10
            <InfoTip text="Múltiplo P/E conservador al año 10 para estimar el CAGR compuesto." />
          </label>
          <input
            type="number"
            step="1"
            min="5"
            max="45"
            value={opInputs.exitPER}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                exitPER: Math.max(1, Number(e.target.value) || 15),
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Recompra (%)
            <InfoTip text="Positivo = recompra anual de acciones. Negativo = dilución (emite acciones)." />
          </label>
          <input
            type="number"
            step="0.25"
            min="-15"
            max="15"
            value={Number((opInputs.buybackRate * 100).toFixed(2))}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                buybackRate: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
            MoS obj. (%)
            <InfoTip text="Margen de seguridad mínimo deseado antes de comprar (ej. 20% desarrollados, 30% emergentes)." />
          </label>
          <input
            type="number"
            step="5"
            min="0"
            max="60"
            value={Math.round(opInputs.targetMoS * 100)}
            onChange={(e) =>
              setOpInputs({
                ...opInputs,
                targetMoS: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>

      {/* Toggle Híbrido Fintech */}
      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#171d29]">
        <input
          type="checkbox"
          checked={Boolean(opInputs.ignoreNetDebt)}
          onChange={(e) =>
            setOpInputs({
              ...opInputs,
              ignoreNetDebt: e.target.checked,
            })
          }
          className="mt-0.5 h-4 w-4 rounded accent-indigo-600"
        />
        <span>
          <strong className="block font-semibold text-[#111318] dark:text-[#f3f4f6]">
            Ignorar caja / deuda neta (híbrido Fintech)
          </strong>
          <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
            Útil en empresas con brazo crediticio (ej. MELI, PYPL) donde la
            deuda fondea préstamos.
          </span>
        </span>
      </label>

      {/* Override manual de datos del balance */}
      <div className="border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
        <button
          type="button"
          onClick={() => setShowBalanceOverride((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
        >
          {showBalanceOverride ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          Editar datos del balance (en millones de U$S)
        </button>

        {showBalanceOverride && (
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] text-[#747b88]">
                Ingresos TTM ($M)
              </label>
              <input
                type="number"
                step="10"
                value={Math.round(opInputs.revenueTTM / 1e6)}
                onChange={(e) =>
                  setOpInputs({
                    ...opInputs,
                    revenueTTM: Math.max(0, Number(e.target.value) || 0) * 1e6,
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#747b88]">
                Acciones diluidas (M)
              </label>
              <input
                type="number"
                step="0.1"
                value={Number((opInputs.dilutedShares / 1e6).toFixed(2))}
                onChange={(e) =>
                  setOpInputs({
                    ...opInputs,
                    dilutedShares:
                      Math.max(0, Number(e.target.value) || 0) * 1e6,
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#747b88]">
                Caja y equiv. ($M)
              </label>
              <input
                type="number"
                step="10"
                value={Math.round(opInputs.cashAndEquivalents / 1e6)}
                onChange={(e) =>
                  setOpInputs({
                    ...opInputs,
                    cashAndEquivalents:
                      Math.max(0, Number(e.target.value) || 0) * 1e6,
                  })
                }
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-[#747b88]">
                Deuda total ($M)
              </label>
              <input
                type="number"
                step="10"
                value={Math.round(opInputs.totalDebt / 1e6)}
                onChange={(e) =>
                  setOpInputs({
                    ...opInputs,
                    totalDebt: Math.max(0, Number(e.target.value) || 0) * 1e6,
                  })
                }
                className={inputClass}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export function OperativeResultsColumn({
  opResult,
  opInputs,
  showProjectionsTable,
  setShowProjectionsTable,
}: {
  opResult: OperativeValuationResult;
  opInputs: OperativeValuationInputs;
  showProjectionsTable: boolean;
  setShowProjectionsTable: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  return (
    <>
      {/* 3 ESCENARIOS AUTOMÁTICOS */}
      <Card>
        <CardHeader className="pb-2">
          <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            Escenarios automáticos (DCF 2 etapas + CAGR 10 años)
          </h3>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {opResult.scenarios.map((sc) => (
            <div
              key={sc.label}
              className={cn(
                "rounded-xl border p-3 text-xs",
                sc.label === "Base"
                  ? "border-indigo-300 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/30"
                  : "border-[#e2dfd6] bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#171d29]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {sc.label}
                </span>
                <span className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  WACC {(sc.wacc * 100).toFixed(1)}%
                </span>
              </div>
              <p className="font-mono-num mt-1.5 text-base font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(sc.fairValuePerShare, "USD")}
              </p>
              <p
                className={cn(
                  "font-mono-num mt-0.5 text-[11px] font-semibold",
                  sc.marginOfSafety >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                MoS {formatPct(sc.marginOfSafety, true)} · CAGR{" "}
                {formatPct(sc.projectedCAGR)}
              </p>
              <p className="font-mono-num mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                g1 {(sc.growthStage1 * 100).toFixed(1)}% · margen{" "}
                {(sc.normalizedMargin * 100).toFixed(1)}%
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* MATRIZ DE SENSIBILIDAD 5×5 */}
      <Card>
        <CardHeader className="pb-2">
          <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            Matriz de sensibilidad 5×5 (WACC vs. Crecimiento años 1–5)
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Verde = Fair Value por encima del precio actual (
            {formatMoney(opInputs.currentPrice, "USD")}). Celda destacada =
            escenario Base.
          </p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-[11px]">
              <thead>
                <tr>
                  <th className="border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1.5 text-left font-semibold text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]">
                    WACC \ g1
                  </th>
                  {opResult.sensitivity.growthValues.map((g, i) => (
                    <th
                      key={i}
                      className="font-mono-num border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1.5 font-semibold text-[#49505b] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db]"
                    >
                      {(g * 100).toFixed(1)}%
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {opResult.sensitivity.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    <td className="font-mono-num border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1.5 text-left font-semibold text-[#49505b] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db]">
                      {(opResult.sensitivity.waccValues[rIdx] * 100).toFixed(2)}%
                    </td>
                    {row.map((cell, cIdx) => {
                      const mos = cell.marginOfSafety;
                      const bg =
                        cell.fairValuePerShare === null
                          ? "bg-[#f5f4f0] text-[#747b88] dark:bg-[#171d29]"
                          : mos !== null && mos >= opInputs.targetMoS
                            ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : mos !== null && mos >= 0
                              ? "bg-emerald-50/40 text-[#111318] dark:bg-emerald-950/20 dark:text-[#f3f4f6]"
                              : "bg-rose-50/60 text-rose-900 dark:bg-rose-950/35 dark:text-rose-300";
                      return (
                        <td
                          key={cIdx}
                          className={cn(
                            "font-mono-num border border-[#e2dfd6] px-2 py-1.5 dark:border-[#1f2735]",
                            bg,
                            cell.isBase &&
                              "font-extrabold ring-2 ring-inset ring-indigo-500"
                          )}
                        >
                          {cell.fairValuePerShare !== null
                            ? formatMoney(cell.fairValuePerShare, "USD")
                            : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* GRÁFICO DE FLUJOS PROYECTADOS + PUENTE EV -> EQUITY */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Flujos de caja proyectados (10 años)
              </h3>
              <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                EV {formatCompactUsd(opResult.enterpriseValue)} · Peso Valor
                Terminal {(opResult.terminalValueWeight * 100).toFixed(0)}% ·
                Equity {formatCompactUsd(opResult.equityValue)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowProjectionsTable((v) => !v)}
              className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {showProjectionsTable ? "Ocultar tabla" : "Ver tabla"}
            </button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={opResult.projections.map((p) => ({
                  year: `A${p.year}`,
                  fcfM: Number((p.fcf / 1e6).toFixed(1)),
                  pvM: Number((p.presentValue / 1e6).toFixed(1)),
                }))}
                margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--border-subtle)"
                  vertical={false}
                />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11, fill: "#747b88" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `$${v}M`}
                  tick={{ fontSize: 11, fill: "#747b88" }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                />
                <Tooltip
                  formatter={(val, name) => [
                    `U$S ${Number(val).toLocaleString("es-AR")}M`,
                    name === "fcfM" ? "FCF proyectado" : "Valor presente",
                  ]}
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid var(--border-subtle)",
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="fcfM"
                  fill="#4f46e5"
                  fillOpacity={0.3}
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="pvM"
                  fill="#10b981"
                  fillOpacity={0.85}
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {showProjectionsTable && (
            <div className="overflow-x-auto rounded-xl border border-[#e2dfd6] dark:border-[#1f2735]">
              <table className="w-full border-collapse text-right text-xs">
                <thead>
                  <tr className="border-b border-[#e2dfd6] bg-[#faf9f6] text-[11px] text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]">
                    <th className="px-3 py-2 text-left">Año</th>
                    <th className="px-3 py-2">Ingresos</th>
                    <th className="px-3 py-2">FCF proyectado</th>
                    <th className="px-3 py-2">Valor presente</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2dfd6] font-mono-num dark:divide-[#1f2735]">
                  {opResult.projections.map((p) => (
                    <tr key={p.year}>
                      <td className="px-3 py-1.5 text-left font-semibold">
                        Año {p.year}
                      </td>
                      <td className="px-3 py-1.5">
                        {formatCompactUsd(p.revenue)}
                      </td>
                      <td className="px-3 py-1.5">{formatCompactUsd(p.fcf)}</td>
                      <td className="px-3 py-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatCompactUsd(p.presentValue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
