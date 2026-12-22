"use client";

import React from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { cn, formatMoney } from "@/lib/utils";
import type {
  BankValuationInputs,
  BankValuationResult,
  EtfValuationInputs,
  EtfValuationResult,
} from "@/types/investments";
import { InfoTip, formatPct } from "./valuation-thermometer";

export function BankInputsFields({
  bankInputs,
  setBankInputs,
  inputClass,
}: {
  bankInputs: BankValuationInputs;
  setBankInputs: React.Dispatch<React.SetStateAction<BankValuationInputs | null>>;
  inputClass: string;
}) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Valor Libros / acc. (U$S)
            <InfoTip text="Patrimonio neto dividido acciones (Book Value per Share). Base de valoración para bancos." />
          </label>
          <input
            type="number"
            step="0.5"
            value={bankInputs.bookValuePerShare}
            onChange={(e) =>
              setBankInputs({
                ...bankInputs,
                bookValuePerShare: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            ROE sostenible (%)
            <InfoTip text="Rentabilidad promedio sobre el patrimonio neto a lo largo del ciclo económico." />
          </label>
          <input
            type="number"
            step="0.5"
            value={Number((bankInputs.sustainableRoe * 100).toFixed(2))}
            onChange={(e) =>
              setBankInputs({
                ...bankInputs,
                sustainableRoe: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Costo de capital Ke (%)
            <InfoTip text="Retorno anual mínimo exigido al capital propio del banco." />
          </label>
          <input
            type="number"
            step="0.25"
            value={Number((bankInputs.costOfEquity * 100).toFixed(2))}
            onChange={(e) =>
              setBankInputs({
                ...bankInputs,
                costOfEquity: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Crecimiento perpetuo (%)
            <InfoTip text="Crecimiento de largo plazo del patrimonio y utilidades." />
          </label>
          <input
            type="number"
            step="0.25"
            value={Number((bankInputs.perpetualGrowth * 100).toFixed(2))}
            onChange={(e) =>
              setBankInputs({
                ...bankInputs,
                perpetualGrowth: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Dividend yield (%)
          </label>
          <input
            type="number"
            step="0.1"
            value={Number((bankInputs.dividendYield * 100).toFixed(2))}
            onChange={(e) =>
              setBankInputs({
                ...bankInputs,
                dividendYield: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            MoS objetivo (%)
          </label>
          <input
            type="number"
            step="5"
            value={Math.round(bankInputs.targetMoS * 100)}
            onChange={(e) =>
              setBankInputs({
                ...bankInputs,
                targetMoS: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}

export function EtfInputsFields({
  etfInputs,
  setEtfInputs,
  inputClass,
}: {
  etfInputs: EtfValuationInputs;
  setEtfInputs: React.Dispatch<React.SetStateAction<EtfValuationInputs | null>>;
  inputClass: string;
}) {
  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            P/E actual del índice
            <InfoTip text="Múltiplo precio/ganancias actual de las empresas que componen el ETF." />
          </label>
          <input
            type="number"
            step="0.5"
            value={etfInputs.currentPE}
            onChange={(e) =>
              setEtfInputs({
                ...etfInputs,
                currentPE: Math.max(0.1, Number(e.target.value) || 20),
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            P/E histórico referencia
            <InfoTip text="P/E razonable de largo plazo del índice (ej. ~19x S&P 500, ~25x Nasdaq 100)." />
          </label>
          <input
            type="number"
            step="0.5"
            value={etfInputs.referencePE}
            onChange={(e) =>
              setEtfInputs({
                ...etfInputs,
                referencePE: Math.max(0.1, Number(e.target.value) || 19),
              })
            }
            className={inputClass}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Dividend yield (%)
          </label>
          <input
            type="number"
            step="0.1"
            value={Number((etfInputs.dividendYield * 100).toFixed(2))}
            onChange={(e) =>
              setEtfInputs({
                ...etfInputs,
                dividendYield: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Crec. ganancias est. (%)
          </label>
          <input
            type="number"
            step="0.5"
            value={Number((etfInputs.expectedEarningsGrowth * 100).toFixed(2))}
            onChange={(e) =>
              setEtfInputs({
                ...etfInputs,
                expectedEarningsGrowth: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Expense ratio (%)
          </label>
          <input
            type="number"
            step="0.01"
            value={Number((etfInputs.expenseRatio * 100).toFixed(3))}
            onChange={(e) =>
              setEtfInputs({
                ...etfInputs,
                expenseRatio: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Inflación USD est. (%)
          </label>
          <input
            type="number"
            step="0.25"
            value={Number((etfInputs.inflationUsd * 100).toFixed(2))}
            onChange={(e) =>
              setEtfInputs({
                ...etfInputs,
                inflationUsd: (Number(e.target.value) || 0) / 100,
              })
            }
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}

export function BankResultsCard({ bankResult }: { bankResult: BankValuationResult }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
          Valuación de Bancos (P/B Justificado por ROE)
        </h3>
        <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
          P/B actual{" "}
          <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
            {bankResult.currentPB.toFixed(2)}x
          </strong>{" "}
          vs. P/B justificado{" "}
          <strong className="font-mono-num text-indigo-700 dark:text-indigo-400">
            {bankResult.justifiedPB.toFixed(2)}x
          </strong>{" "}
          · Retorno estimado{" "}
          <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
            {formatPct(bankResult.expectedAnnualReturn)} anual
          </strong>
        </p>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        {bankResult.scenarios.map((sc) => (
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
              <span className="font-bold">{sc.label}</span>
              <span className="font-mono-num text-[11px] text-[#747b88]">
                P/B {sc.justifiedPB.toFixed(2)}x
              </span>
            </div>
            <p className="font-mono-num mt-1.5 text-base font-extrabold">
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
              MoS {formatPct(sc.marginOfSafety, true)}
            </p>
            <p className="font-mono-num mt-1 text-[10px] text-[#747b88]">
              ROE {(sc.roe * 100).toFixed(1)}% · Ke{" "}
              {(sc.costOfEquity * 100).toFixed(1)}%
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

export function EtfResultsCard({ etfResult }: { etfResult: EtfValuationResult }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
          Análisis del ETF (Rendimiento esperado y costo acumulado)
        </h3>
      </CardHeader>
      <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
          <span className="block text-[11px] text-[#747b88]">
            Earnings Yield (1/PE)
          </span>
          <span className="font-mono-num mt-1 block text-base font-extrabold">
            {formatPct(etfResult.earningsYield)}
          </span>
        </div>
        <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
          <span className="block text-[11px] text-[#747b88]">
            Retorno nominal est.
          </span>
          <span className="font-mono-num mt-1 block text-base font-extrabold text-emerald-700 dark:text-emerald-400">
            {formatPct(etfResult.expectedNominalReturn)}
          </span>
        </div>
        <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
          <span className="block text-[11px] text-[#747b88]">
            Retorno real (sobre infl.)
          </span>
          <span className="font-mono-num mt-1 block text-base font-extrabold">
            {formatPct(etfResult.expectedRealReturn)}
          </span>
        </div>
        <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
          <span className="block text-[11px] text-[#747b88]">
            Impacto comisiones 20a
          </span>
          <span className="font-mono-num mt-1 block text-base font-extrabold">
            -{(etfResult.feeDrag20Y * 100).toFixed(1)}%
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
