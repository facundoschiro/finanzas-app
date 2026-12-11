"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDashed,
  Globe,
  XCircle,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/primitives";
import {
  calculateAltmanZScore,
  calculatePiotroskiFScore,
  getCountryDividendTaxInfo,
} from "@/lib/investments/valuation-engine";
import { cn } from "@/lib/utils";
import type {
  CompanyFundamentalsSnapshot,
  FairValueProfile,
} from "@/types/investments";

type Tone = "good" | "warn" | "bad" | "cool" | "neutral";

function toneSurface(tone: Tone): string {
  switch (tone) {
    case "good":
      return "border-emerald-200/80 bg-emerald-50/55 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200";
    case "cool":
      return "border-sky-200/80 bg-sky-50/55 text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200";
    case "warn":
      return "border-amber-200/80 bg-amber-50/55 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200";
    case "bad":
      return "border-rose-200/80 bg-rose-50/55 text-rose-950 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200";
    default:
      return "border-[#e2dfd6] bg-[#faf9f6] text-[#111318] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#f3f4f6]";
  }
}

function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

function fmtMult(v: number | null | undefined, suffix = "x", digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toFixed(digits)}${suffix}`;
}

interface MetricCellProps {
  label: string;
  value: string;
  tone: Tone;
  hint?: string;
}

function MetricCell({ label, value, tone, hint }: MetricCellProps) {
  return (
    <div
      title={hint}
      className={cn(
        "rounded-xl border px-2.5 py-2 transition",
        toneSurface(value === "—" ? "neutral" : tone)
      )}
    >
      <span className="block truncate text-[10px] font-medium opacity-75">
        {label}
      </span>
      <span className="font-mono-num mt-0.5 block text-xs font-bold">
        {value}
      </span>
    </div>
  );
}

export const FairValueRatiosPanel = React.memo(function FairValueRatiosPanel({
  snapshot,
  profile,
}: {
  snapshot: CompanyFundamentalsSnapshot;
  profile: FairValueProfile;
}) {
  const [expanded, setExpanded] = useState(false);

  const piotroski = useMemo(
    () => calculatePiotroskiFScore(snapshot, profile),
    [snapshot, profile]
  );
  const altman = useMemo(
    () => calculateAltmanZScore(snapshot, profile),
    [snapshot, profile]
  );
  const countryTax = useMemo(
    () => getCountryDividendTaxInfo(snapshot.country),
    [snapshot.country]
  );

  // Tones con criterios de lectura rápida (estilo mapa de calor pastel)
  const profitabilityTone = (v: number | null | undefined, good: number): Tone =>
    v === null || v === undefined
      ? "neutral"
      : v >= good
        ? "good"
        : v < 0
          ? "bad"
          : "neutral";

  const lowMultipleTone = (
    v: number | null | undefined,
    cheap: number,
    expensive: number
  ): Tone =>
    v === null || v === undefined || v <= 0
      ? "neutral"
      : v <= cheap
        ? "cool"
        : v >= expensive
          ? "warn"
          : "neutral";

  const payoutTone = (v: number | null | undefined): Tone =>
    v === null || v === undefined
      ? "neutral"
      : v > 0.85 || v < 0
        ? "bad"
        : v <= 0.65 && v > 0
          ? "good"
          : "warn";

  const deTone = (v: number | null | undefined): Tone =>
    v === null || v === undefined || profile === "BANCO"
      ? "neutral"
      : v <= 0.8
        ? "good"
        : v >= 2.2
          ? "bad"
          : "warn";

  const liqTone = (v: number | null | undefined): Tone =>
    v === null || v === undefined || profile === "BANCO"
      ? "neutral"
      : v >= 1.5
        ? "good"
        : v < 1.0
          ? "bad"
          : "neutral";

  return (
    <Card>
      <CardHeader className="py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            className="flex items-center gap-2 text-left"
          >
            {expanded ? (
              <ChevronDown className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-[#747b88]" />
            )}
            <Activity className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              Radiografía de ratios y fortaleza
            </span>
          </button>

          {/* Resumen compacto siempre visible */}
          <div className="flex flex-wrap items-center gap-1.5">
            {piotroski && (
              <Badge
                variant={
                  piotroski.label === "FUERTE"
                    ? "success"
                    : piotroski.label === "MODERADA"
                      ? "warning"
                      : "danger"
                }
                className="font-mono-num"
              >
                Piotroski {piotroski.score}/{piotroski.evaluatedCount}
              </Badge>
            )}
            {altman && (
              <Badge
                variant={
                  altman.zone === "SEGURA"
                    ? "success"
                    : altman.zone === "GRIS"
                      ? "warning"
                      : "danger"
                }
                className="font-mono-num"
              >
                Altman Z {altman.score.toFixed(2)}
              </Badge>
            )}
            {snapshot.roic !== null && profile !== "ETF" && (
              <Badge variant="default" className="font-mono-num">
                ROIC {fmtPct(snapshot.roic)}
              </Badge>
            )}
            {snapshot.priceToFcf !== null &&
              snapshot.priceToFcf !== undefined &&
              profile === "OPERATIVA" && (
                <Badge variant="default" className="font-mono-num">
                  P/FCF {fmtMult(snapshot.priceToFcf)}
                </Badge>
              )}
            {snapshot.dividendYield !== null && snapshot.dividendYield > 0 && (
              <Badge variant="default" className="font-mono-num">
                Div {fmtPct(snapshot.dividendYield, 2)}
                {snapshot.payoutRatio !== null
                  ? ` · Payout ${fmtPct(snapshot.payoutRatio, 0)}`
                  : ""}
              </Badge>
            )}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="ml-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              {expanded ? "Ocultar" : "Ver 18 ratios"}
            </button>
          </div>
        </div>
      </CardHeader>

      {expanded && (
        <CardContent className="space-y-4 border-t border-[#e2dfd6] pt-4 dark:border-[#1f2735]">
          {/* Bloque país y withholding de dividendos */}
          {countryTax && (
            <div
              className={cn(
                "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs",
                countryTax.noUsWithholding
                  ? "border-emerald-200 bg-emerald-50/50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
                  : "border-[#e2dfd6] bg-[#faf9f6] text-[#49505b] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db]"
              )}
            >
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 shrink-0" />
                <span className="font-semibold">
                  Origen: {countryTax.label} ({countryTax.code})
                </span>
                <span className="opacity-80">· {countryTax.note}</span>
              </div>
              {countryTax.withholdingPct !== null && (
                <Badge
                  variant={countryTax.withholdingPct === 0 ? "success" : "default"}
                  className="font-mono-num"
                >
                  Retención div. {countryTax.withholdingPct}%
                </Badge>
              )}
            </div>
          )}

          {/* 4 grupos de ratios estilo mapa de calor */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Rentabilidad + Márgenes */}
            <div className="space-y-2.5">
              <h4 className="text-[11px] font-bold tracking-wider text-[#747b88] uppercase dark:text-[#9ca3af]">
                Rentabilidad y márgenes
              </h4>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <MetricCell
                  label="ROA"
                  value={fmtPct(snapshot.roa)}
                  tone={profitabilityTone(snapshot.roa, 0.08)}
                  hint="Return on Assets: ganancia neta sobre activos totales."
                />
                <MetricCell
                  label="ROE"
                  value={fmtPct(snapshot.roe)}
                  tone={profitabilityTone(snapshot.roe, 0.15)}
                  hint="Return on Equity: ganancia neta sobre patrimonio neto."
                />
                <MetricCell
                  label="ROIC"
                  value={fmtPct(snapshot.roic)}
                  tone={profitabilityTone(snapshot.roic, 0.15)}
                  hint="Retorno sobre capital invertido (NOPAT / Capital invertido)."
                />
                <MetricCell
                  label="Mg. Bruto"
                  value={fmtPct(snapshot.grossMargin)}
                  tone={profitabilityTone(snapshot.grossMargin, 0.4)}
                  hint="Margen bruto sobre ventas."
                />
                <MetricCell
                  label="Mg. Operat."
                  value={fmtPct(snapshot.operatingMargin)}
                  tone={profitabilityTone(snapshot.operatingMargin, 0.15)}
                  hint="Margen operativo (EBIT / Ventas)."
                />
                <MetricCell
                  label="Mg. Neto"
                  value={fmtPct(snapshot.profitMargin)}
                  tone={profitabilityTone(snapshot.profitMargin, 0.12)}
                  hint="Margen neto (Utilidad neta / Ventas)."
                />
                <MetricCell
                  label="Mg. FCF"
                  value={fmtPct(snapshot.fcfMargin)}
                  tone={profitabilityTone(snapshot.fcfMargin, 0.12)}
                  hint="Flujo de caja libre sobre ingresos TTM."
                />
                <MetricCell
                  label="Crec. EPS YoY"
                  value={fmtPct(snapshot.earningsGrowthYoY)}
                  tone={profitabilityTone(snapshot.earningsGrowthYoY, 0.1)}
                  hint="Crecimiento interanual de ganancias por acción."
                />
              </div>
            </div>

            {/* Múltiplos + Solvencia + Dividendos */}
            <div className="space-y-2.5">
              <h4 className="text-[11px] font-bold tracking-wider text-[#747b88] uppercase dark:text-[#9ca3af]">
                Múltiplos, solvencia y dividendos
              </h4>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <MetricCell
                  label="P/E"
                  value={fmtMult(snapshot.trailingPE)}
                  tone={lowMultipleTone(snapshot.trailingPE, 18, 35)}
                  hint="Price / Earnings TTM."
                />
                <MetricCell
                  label="Fwd P/E"
                  value={fmtMult(snapshot.forwardPE)}
                  tone={lowMultipleTone(snapshot.forwardPE, 16, 30)}
                  hint="Price / Earnings estimado próximos 12 meses."
                />
                <MetricCell
                  label="P/S"
                  value={fmtMult(snapshot.priceToSales)}
                  tone={lowMultipleTone(snapshot.priceToSales, 3, 10)}
                  hint="Price / Sales (Capitalización / Ingresos)."
                />
                <MetricCell
                  label="P/FCF"
                  value={fmtMult(snapshot.priceToFcf)}
                  tone={lowMultipleTone(snapshot.priceToFcf, 18, 35)}
                  hint="Capitalización / Free Cash Flow TTM."
                />
                <MetricCell
                  label="P/B"
                  value={fmtMult(snapshot.priceToBook, "x", 2)}
                  tone={lowMultipleTone(snapshot.priceToBook, 2, 8)}
                  hint="Price / Book Value."
                />
                <MetricCell
                  label="PEG"
                  value={fmtMult(snapshot.pegRatio, "", 2)}
                  tone={lowMultipleTone(snapshot.pegRatio, 1.2, 2.5)}
                  hint="P/E ajustado por crecimiento (< 1,2 suele ser atractivo)."
                />
                <MetricCell
                  label="D/E"
                  value={fmtMult(snapshot.debtToEquity, "x", 2)}
                  tone={deTone(snapshot.debtToEquity)}
                  hint="Deuda total / Patrimonio neto."
                />
                <MetricCell
                  label="Liq. Cte."
                  value={fmtMult(snapshot.currentRatio, "x", 2)}
                  tone={liqTone(snapshot.currentRatio)}
                  hint="Activo corriente / Pasivo corriente."
                />
                <MetricCell
                  label="Test Ácido"
                  value={fmtMult(snapshot.quickRatio, "x", 2)}
                  tone={liqTone(snapshot.quickRatio)}
                  hint="Quick Ratio: liquidez inmediata sin inventarios."
                />
                <MetricCell
                  label="Cob. Intereses"
                  value={fmtMult(snapshot.interestCoverage)}
                  tone={
                    snapshot.interestCoverage === null ||
                    snapshot.interestCoverage === undefined
                      ? "neutral"
                      : snapshot.interestCoverage >= 6
                        ? "good"
                        : snapshot.interestCoverage < 2
                          ? "bad"
                          : "warn"
                  }
                  hint="EBIT / Gastos por intereses (último balance anual)."
                />
                <MetricCell
                  label="Div. Yield"
                  value={fmtPct(snapshot.dividendYield, 2)}
                  tone={
                    snapshot.dividendYield && snapshot.dividendYield >= 0.025
                      ? "good"
                      : "neutral"
                  }
                  hint="Rendimiento anual por dividendos."
                />
                <MetricCell
                  label="Payout"
                  value={fmtPct(snapshot.payoutRatio, 0)}
                  tone={payoutTone(snapshot.payoutRatio)}
                  hint="Porcentaje de ganancias repartidas en dividendos (< 65% suele ser sano)."
                />
              </div>
            </div>
          </div>

          {/* Piotroski F-Score (9 criterios) + Altman Z-Score */}
          {profile !== "ETF" && (piotroski || altman) && (
            <div className="grid grid-cols-1 gap-3 border-t border-[#e2dfd6] pt-3 lg:grid-cols-12 dark:border-[#1f2735]">
              {piotroski && (
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 lg:col-span-8 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                      Piotroski F-Score ({piotroski.score}/
                      {piotroski.evaluatedCount} criterios)
                    </span>
                    <Badge
                      variant={
                        piotroski.label === "FUERTE"
                          ? "success"
                          : piotroski.label === "MODERADA"
                            ? "warning"
                            : "danger"
                      }
                    >
                      Fortaleza {piotroski.label.toLowerCase()}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {piotroski.criteria.map((c) => (
                      <div
                        key={c.id}
                        title={c.detail}
                        className="flex items-start gap-1.5 rounded-lg bg-white/80 px-2 py-1.5 text-[11px] dark:bg-[#11161f]/80"
                      >
                        {c.passed === true ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : c.passed === false ? (
                          <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500 dark:text-rose-400" />
                        ) : (
                          <CircleDashed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9ca3af]" />
                        )}
                        <div className="min-w-0">
                          <span className="block truncate font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {c.label}
                          </span>
                          <span className="block truncate text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            {c.detail}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                className={cn(
                  "rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]",
                  piotroski ? "lg:col-span-4" : "lg:col-span-12"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    Altman Z-Score
                  </span>
                  {altman && (
                    <Badge
                      variant={
                        altman.zone === "SEGURA"
                          ? "success"
                          : altman.zone === "GRIS"
                            ? "warning"
                            : "danger"
                      }
                      className="font-mono-num"
                    >
                      {altman.score.toFixed(2)} · {altman.zone}
                    </Badge>
                  )}
                </div>
                {altman ? (
                  <div className="mt-2 space-y-2 text-xs text-[#49505b] dark:text-[#d1d5db]">
                    <p>{altman.detail}</p>
                    <div className="grid grid-cols-3 gap-1 text-center font-mono-num text-[10px]">
                      <span className="rounded bg-rose-100/80 px-1.5 py-0.5 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                        &lt; 1,81 Riesgo
                      </span>
                      <span className="rounded bg-amber-100/80 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                        1,81–2,99 Gris
                      </span>
                      <span className="rounded bg-emerald-100/80 px-1.5 py-0.5 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
                        &gt; 2,99 Segura
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#747b88] dark:text-[#9ca3af]">
                    {profile === "BANCO" || snapshot.isFintechOrBankHybrid
                      ? "No aplica a bancos ni híbridos Fintech: sus pasivos financieros distorsionan la fórmula clásica."
                      : "Se requieren datos completos de balance anual (activos, pasivos y resultados acumulados) para calcularlo."}
                  </p>
                )}
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Card>
  );
});
