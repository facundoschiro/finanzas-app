"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Briefcase,
  Check,
  CheckCircle2,
  Eye,
  PlusCircle,
  Scale,
  ShieldAlert,
  Sparkles,
  Star,
  TrendingDown,
} from "lucide-react";
import { Badge, Modal } from "@/components/ui/primitives";
import { getCountryDividendTaxInfo } from "@/lib/investments/valuation-engine";
import { cn } from "@/lib/utils";
import type { FeaturedLiveEvaluation } from "@/types/investments";
import {
  CONVICTION_META,
  ENTRY_STATUS_META,
  MOAT_META,
  REPORT_VERDICT_LABELS,
  UNCERTAINTY_META,
  WEIGHT_STATUS_META,
  formatEntryActionText,
  formatFeaturedArs,
  formatFeaturedUsd,
  formatSignedPct,
  getMoSColorClass,
} from "./featured-ui-helpers";

interface FeaturedDetailModalProps {
  evaluation: FeaturedLiveEvaluation | null;
  onClose: () => void;
  cclRate: number;
  isStarred: boolean;
  isCompared: boolean;
  onToggleWatchlist: (tickerUsa: string) => void;
  onToggleCompare: (tickerUsa: string) => void;
  onOperate: (evaluation: FeaturedLiveEvaluation) => void;
}

export function FeaturedDetailModal({
  evaluation,
  onClose,
  cclRate,
  isStarred,
  isCompared,
  onToggleWatchlist,
  onToggleCompare,
  onOperate,
}: FeaturedDetailModalProps) {
  const [selectedTrancheIndex, setSelectedTrancheIndex] = useState<number>(0);

  useEffect(() => {
    if (!evaluation) return;
    if (evaluation.activeTrancheNumber) {
      setSelectedTrancheIndex(evaluation.activeTrancheNumber - 1);
    } else {
      setSelectedTrancheIndex(0);
    }
  }, [evaluation]);

  if (!evaluation) {
    return (
      <Modal open={false} onClose={onClose} title="">
        <div />
      </Modal>
    );
  }

  const { item, portfolioFit } = evaluation;
  const entryMeta = ENTRY_STATUS_META[evaluation.entryStatus];
  const moatMeta = MOAT_META[item.moat];
  const convMeta = CONVICTION_META[item.conviccion];
  const uncMeta = UNCERTAINTY_META[item.incertidumbre];
  const weightMeta = WEIGHT_STATUS_META[portfolioFit.weightStatus];
  const taxInfo = getCountryDividendTaxInfo(item.pais);
  const isReviewOnly =
    item.veredictoInforme === "ZONA_REVISION" &&
    item.precioZonaRevisionUsd !== null &&
    Math.abs(item.precioZonaRevisionUsd - item.precioObjetivoEntradaUsd) < 0.01;

  const activeTrancheUsd =
    item.tramosEntradaUsd[selectedTrancheIndex] ?? item.precioObjetivoEntradaUsd;
  const activeTrancheArs =
    item.ratioCedear && item.ratioCedear > 0 && cclRate > 0
      ? Math.round((activeTrancheUsd / item.ratioCedear) * cclRate)
      : null;
  const activeTrancheMoS =
    item.fairValueBaseUsd > 0
      ? ((item.fairValueBaseUsd - activeTrancheUsd) / item.fairValueBaseUsd) * 100
      : 0;
  const estCedearsForOneTranche =
    portfolioFit.suggestedOneTrancheArs && activeTrancheArs && activeTrancheArs > 0
      ? Math.floor(portfolioFit.suggestedOneTrancheArs / activeTrancheArs)
      : portfolioFit.suggestedOneTrancheUsd && activeTrancheUsd > 0 && !item.tickerCedear
        ? Number((portfolioFit.suggestedOneTrancheUsd / activeTrancheUsd).toFixed(2))
        : null;

  return (
    <Modal
      open={Boolean(evaluation)}
      onClose={onClose}
      title={`${item.tickerUsa} · ${item.nombre}`}
      subtitle={`${item.sector} · ${item.industria}`}
      maxWidthClass="sm:max-w-4xl"
    >
      <div className="space-y-5">
        {/* Cabecera ejecutiva */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#e2dfd6] bg-[#faf9f6] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1f2735] dark:bg-[#0d1118]">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {item.tickerCedear ? (
                <Badge className="border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300">
                  CEDEAR {item.tickerCedear} · Ratio {item.ratioCedear}:1
                </Badge>
              ) : (
                <Badge className="border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300">
                  Acción USA directa (sin CEDEAR)
                </Badge>
              )}
              <Badge className={entryMeta.badgeClass}>{entryMeta.label}</Badge>
              <Badge className="border-[#dcd8ce] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]">
                Informe: {item.etiquetaFecha}
              </Badge>
              {taxInfo && (
                <Badge className="border-[#dcd8ce] bg-white text-[#5e6573] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]">
                  {item.pais}
                  {taxInfo.withholdingPct !== null
                    ? ` · WT div. ${taxInfo.withholdingPct}%`
                    : ""}
                </Badge>
              )}
            </div>

            <p className="text-xs font-medium text-[#49505b] dark:text-[#9ca3af]">
              Veredicto del informe:{" "}
              <strong className="text-[#111318] dark:text-[#f3f4f6]">
                {REPORT_VERDICT_LABELS[item.veredictoInforme]}
              </strong>{" "}
              · {formatEntryActionText(evaluation)}
            </p>
          </div>

          <div className="flex flex-row items-baseline justify-between gap-4 border-t border-[#e2dfd6] pt-2.5 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0 dark:border-[#1f2735]">
            <div className="sm:text-right">
              <div className="flex items-center gap-1.5 sm:justify-end">
                <span className="font-mono-num text-xl font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatFeaturedUsd(evaluation.effectivePriceUsd)}
                </span>
                {evaluation.dayChangePct !== null && (
                  <span
                    className={cn(
                      "font-mono-num text-xs font-semibold",
                      evaluation.dayChangePct >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    )}
                  >
                    {formatSignedPct(evaluation.dayChangePct, 2)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                {evaluation.isLivePrice ? "Precio en vivo" : "Precio ref. informe"}{" "}
                · Δ vs informe ({formatFeaturedUsd(item.precioReferenciaInformeUsd)}):{" "}
                <span className="font-mono-num font-semibold">
                  {formatSignedPct(evaluation.priceChangeVsReportPct, 1)}
                </span>
              </p>
            </div>

            {evaluation.cedearPriceArs !== null && (
              <div className="text-right">
                <span className="font-mono-num text-sm font-bold text-indigo-700 dark:text-indigo-400">
                  {formatFeaturedArs(evaluation.cedearPriceArs)}
                </span>
                <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  CEDEAR est. al CCL
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Nota de actualización si aplica */}
        {item.tieneActualizacion && item.notaActualizacion && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs text-indigo-950 dark:border-indigo-800/60 dark:bg-indigo-950/30 dark:text-indigo-200">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div>
              <p className="font-bold">Actualización incorporada ({item.etiquetaFecha})</p>
              <p className="mt-0.5 leading-relaxed">{item.notaActualizacion}</p>
            </div>
          </div>
        )}

        {/* Encaje con tu cartera */}
        <div className="rounded-2xl border border-[#e2dfd6] bg-white p-3.5 dark:border-[#1f2735] dark:bg-[#11161f]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Briefcase className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#111318] dark:text-[#f3f4f6]">
                Encaje con tu cartera actual
              </h3>
              <Badge className={cn("text-[10px]", weightMeta.badgeClass)}>
                {weightMeta.label}
              </Badge>
            </div>
            <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Sector en tu cartera:{" "}
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {portfolioFit.sectorWeightCurrentPct.toFixed(1).replace(".", ",")}%
              </strong>
            </span>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl bg-[#faf9f6] p-2.5 dark:bg-[#171d29]">
              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                Peso actual vs. RGG
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {portfolioFit.currentWeightPct.toFixed(1).replace(".", ",")}%
                <span className="ml-1 text-[11px] font-normal text-[#747b88] dark:text-[#9ca3af]">
                  / {item.pesoSugeridoMinPct}–{item.pesoSugeridoMaxPct}%
                </span>
              </p>
            </div>

            <div className="rounded-xl bg-[#faf9f6] p-2.5 dark:bg-[#171d29]">
              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                Tu PPC (equiv. USA)
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {portfolioFit.currentPpcUsd
                  ? formatFeaturedUsd(portfolioFit.currentPpcUsd)
                  : "Sin posición"}
              </p>
              {portfolioFit.averagesDownPpc !== null && (
                <p
                  className={cn(
                    "mt-0.5 flex items-center gap-1 text-[10px] font-semibold",
                    portfolioFit.averagesDownPpc
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-[#747b88] dark:text-[#9ca3af]"
                  )}
                >
                  {portfolioFit.averagesDownPpc && (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {portfolioFit.averagesDownPpc
                    ? "Hoy promedias a la baja"
                    : "Cotiza sobre tu PPC"}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-[#faf9f6] p-2.5 dark:bg-[#171d29]">
              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                1 tramo sugerido (1/5)
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {portfolioFit.suggestedOneTrancheUsd
                  ? formatFeaturedUsd(portfolioFit.suggestedOneTrancheUsd)
                  : "—"}
              </p>
              {portfolioFit.suggestedOneTrancheArs && (
                <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  {formatFeaturedArs(portfolioFit.suggestedOneTrancheArs)}
                </p>
              )}
            </div>

            <div className="rounded-xl bg-[#faf9f6] p-2.5 dark:bg-[#171d29]">
              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                Tenencia actual
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                {portfolioFit.inPortfolio
                  ? formatFeaturedUsd(portfolioFit.currentValuacionUsd)
                  : "US$0"}
              </p>
            </div>
          </div>
        </div>

        {/* Escalera interactiva de 5 tramos */}
        <div className="rounded-2xl border border-[#e2dfd6] bg-white p-4 dark:border-[#1f2735] dark:bg-[#11161f]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#111318] dark:text-[#f3f4f6]">
                {isReviewOnly
                  ? `Protocolo de revisión y referencia (-${item.intervaloTramosPct}%)`
                  : `Protocolo de compra en ${item.tramosEntradaUsd.length} tramos (-${item.intervaloTramosPct}%)`}
              </h3>
              <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                {item.veredictoResumen}
              </p>
            </div>
            <div className="text-right text-[11px]">
              <span className="text-[#747b88] dark:text-[#9ca3af]">
                Promedio 5 tramos:{" "}
              </span>
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {formatFeaturedUsd(item.precioPromedioProtocoloUsd)}
              </strong>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {item.tramosEntradaUsd.map((tramoUsd, idx) => {
              const tramoNum = idx + 1;
              const isReached =
                !isReviewOnly &&
                evaluation.entryStatus === "EN_ZONA_COMPRA" &&
                evaluation.effectivePriceUsd <= tramoUsd * 1.005;
              const isCurrentBest =
                !isReviewOnly && evaluation.activeTrancheNumber === tramoNum;
              const isNext =
                evaluation.nextTrancheNumber === tramoNum && !isReached;
              const tramoArs =
                item.ratioCedear && item.ratioCedear > 0 && cclRate > 0
                  ? Math.round((tramoUsd / item.ratioCedear) * cclRate)
                  : null;
              const mos =
                item.fairValueBaseUsd > 0
                  ? ((item.fairValueBaseUsd - tramoUsd) / item.fairValueBaseUsd) *
                    100
                  : 0;
              const selected = selectedTrancheIndex === idx;

              return (
                <button
                  key={tramoNum}
                  type="button"
                  onClick={() => setSelectedTrancheIndex(idx)}
                  className={cn(
                    "flex flex-col justify-between rounded-xl border p-2.5 text-left transition",
                    selected &&
                      "ring-2 ring-indigo-500/70 dark:ring-indigo-400/70",
                    isReached
                      ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/70 dark:bg-emerald-950/30"
                      : isNext
                        ? "border-amber-300 bg-amber-50/60 dark:border-amber-800/60 dark:bg-amber-950/20"
                        : "border-[#e2dfd6] bg-[#faf9f6] hover:bg-[#f2efe8] dark:border-[#242e40] dark:bg-[#171d29] dark:hover:bg-[#1d2433]"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-[#111318] dark:text-[#f3f4f6]">
                      T{tramoNum}
                    </span>
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[9px] font-bold",
                        isCurrentBest
                          ? "bg-emerald-600 text-white"
                          : isReached
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300"
                            : isNext
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300"
                              : "bg-[#ebe8df] text-[#5e6573] dark:bg-[#232c3e] dark:text-[#9ca3af]"
                      )}
                    >
                      {isCurrentBest
                        ? "Activo hoy"
                        : isReached
                          ? "Alcanzado"
                          : isNext
                            ? "Próximo"
                            : "Pendiente"}
                    </span>
                  </div>

                  <div className="mt-2 font-mono-num">
                    <p className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {formatFeaturedUsd(tramoUsd)}
                    </p>
                    {tramoArs !== null && (
                      <p className="text-[10px] text-[#5e6573] dark:text-[#9ca3af]">
                        {formatFeaturedArs(tramoArs)}
                      </p>
                    )}
                    <p
                      className={cn(
                        "mt-1 text-[10px] font-semibold",
                        getMoSColorClass(mos)
                      )}
                    >
                      MoS {formatSignedPct(mos, 0)}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#eceae3] bg-[#faf9f6] px-3 py-2 text-[11px] dark:border-[#222b3c] dark:bg-[#161c27]">
            <span>
              Detalle <strong>T{selectedTrancheIndex + 1}</strong>:{" "}
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {formatFeaturedUsd(activeTrancheUsd)}
              </strong>
              {activeTrancheArs !== null && (
                <> · CEDEAR est. {formatFeaturedArs(activeTrancheArs)}</>
              )}{" "}
              · MoS s/ Base{" "}
              <strong className={cn("font-mono-num", getMoSColorClass(activeTrancheMoS))}>
                {formatSignedPct(activeTrancheMoS, 1)}
              </strong>
              {estCedearsForOneTranche !== null && estCedearsForOneTranche > 0 && (
                <>
                  {" "}
                  · Equivale a{" "}
                  <strong className="font-mono-num text-indigo-700 dark:text-indigo-400">
                    ~{estCedearsForOneTranche}{" "}
                    {item.tickerCedear ? "CEDEARs" : "acciones"}
                  </strong>{" "}
                  con tu tramo 1/5
                </>
              )}
            </span>

            <span className="text-[#5e6573] dark:text-[#9ca3af]">
              Regla de salida:{" "}
              <strong className="text-[#111318] dark:text-[#e5e7eb]">
                {item.estrategiaSalida}
              </strong>
            </span>
          </div>
        </div>

        {/* Escenarios cuantitativos y Doble Check */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-[#e2dfd6] bg-white p-4 dark:border-[#1f2735] dark:bg-[#11161f]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#111318] dark:text-[#f3f4f6]">
                Escenarios de valoración RGG
              </h3>
              <span className="text-[10px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                {item.metodoPrincipal}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 font-mono-num">
              <div className="rounded-xl border border-[#eceae3] bg-[#faf9f6] p-2.5 dark:border-[#242e40] dark:bg-[#171d29]">
                <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Conservador
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatFeaturedUsd(item.fairValueConservadorUsd)}
                </p>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-2.5 dark:border-indigo-800/70 dark:bg-indigo-950/30">
                <p className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                  Base (Normal)
                </p>
                <p className="mt-0.5 text-sm font-bold text-indigo-900 dark:text-indigo-200">
                  {formatFeaturedUsd(item.fairValueBaseUsd)}
                </p>
                {item.fairValueRangoMinUsd && item.fairValueRangoMaxUsd && (
                  <p className="text-[9px] text-indigo-700/80 dark:text-indigo-300/80">
                    {formatFeaturedUsd(item.fairValueRangoMinUsd)}–
                    {formatFeaturedUsd(item.fairValueRangoMaxUsd)}
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-[#eceae3] bg-[#faf9f6] p-2.5 dark:border-[#242e40] dark:bg-[#171d29]">
                <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Optimista
                </p>
                <p className="mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatFeaturedUsd(item.fairValueOptimistaUsd)}
                </p>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl bg-[#faf9f6] px-3 py-2 dark:bg-[#171d29]">
                <span className="text-[#747b88] dark:text-[#9ca3af]">MoS hoy s/ Base: </span>
                <strong
                  className={cn(
                    "font-mono-num",
                    getMoSColorClass(evaluation.liveMoSRggPct)
                  )}
                >
                  {formatSignedPct(evaluation.liveMoSRggPct, 1)}
                </strong>
              </div>
              <div className="rounded-xl bg-[#faf9f6] px-3 py-2 dark:bg-[#171d29]">
                <span className="text-[#747b88] dark:text-[#9ca3af]">Upside hoy s/ Base: </span>
                <strong
                  className={cn(
                    "font-mono-num",
                    evaluation.liveUpsideRggPct >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  )}
                >
                  {formatSignedPct(evaluation.liveUpsideRggPct, 1)}
                </strong>
              </div>
              <div className="rounded-xl bg-[#faf9f6] px-3 py-2 dark:bg-[#171d29]">
                <span className="text-[#747b88] dark:text-[#9ca3af]">Morningstar FVE: </span>
                <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                  {formatFeaturedUsd(item.fairValueMorningstarUsd)}
                </strong>
                {evaluation.liveMoSMorningstarPct !== null && (
                  <span
                    className={cn(
                      "ml-1 font-mono-num font-semibold",
                      getMoSColorClass(evaluation.liveMoSMorningstarPct)
                    )}
                  >
                    ({formatSignedPct(evaluation.liveMoSMorningstarPct, 0)})
                  </span>
                )}
              </div>
              <div className="rounded-xl bg-[#faf9f6] px-3 py-2 dark:bg-[#171d29]">
                <span className="text-[#747b88] dark:text-[#9ca3af]">Consenso / WACC: </span>
                <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                  {item.consensoAnalistasUsd
                    ? `${formatFeaturedUsd(item.consensoAnalistasUsd)} · `
                    : ""}
                  {item.tasaDescuentoPct.toFixed(2).replace(".", ",")}%
                </strong>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#e2dfd6] bg-white p-4 dark:border-[#1f2735] dark:bg-[#11161f]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#111318] dark:text-[#f3f4f6]">
                Doble Check, RTP y Calidad
              </h3>
              <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                {item.dobleCheckPrecioInforme}/{item.dobleCheckTotal} hoy ·{" "}
                {item.dobleCheckPrecioObjetivo}/{item.dobleCheckTotal} obj.
              </span>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge className={cn("text-[10px]", moatMeta.badgeClass)}>
                {moatMeta.label}
              </Badge>
              <Badge className={cn("text-[10px]", convMeta.badgeClass)}>
                {convMeta.label}
              </Badge>
              <Badge className={cn("text-[10px]", uncMeta.badgeClass)}>
                Incertidumbre {uncMeta.label}
              </Badge>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono-num text-xs">
              <div className="rounded-xl bg-[#faf9f6] p-2 dark:bg-[#171d29]">
                <p className="font-sans text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  RTP 10a hoy (est.)
                </p>
                <p
                  className={cn(
                    "mt-0.5 font-bold",
                    evaluation.estimatedLiveRtp10yPct !== null &&
                      evaluation.estimatedLiveRtp10yPct >= 10
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-[#111318] dark:text-[#f3f4f6]"
                  )}
                >
                  {evaluation.estimatedLiveRtp10yPct !== null
                    ? `${evaluation.estimatedLiveRtp10yPct.toFixed(1).replace(".", ",")}%`
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl bg-[#faf9f6] p-2 dark:bg-[#171d29]">
                <p className="font-sans text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  RTP 5a / 10a obj.
                </p>
                <p className="mt-0.5 font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {item.rtp5yPrecioObjetivoPct !== null
                    ? `${item.rtp5yPrecioObjetivoPct.toFixed(1).replace(".", ",")}%`
                    : "—"}{" "}
                  /{" "}
                  {item.rtp10yPrecioObjetivoPct !== null
                    ? `${item.rtp10yPrecioObjetivoPct.toFixed(1).replace(".", ",")}%`
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl bg-[#faf9f6] p-2 dark:bg-[#171d29]">
                <p className="font-sans text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Dividendo / Beta
                </p>
                <p className="mt-0.5 font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {item.dividendYieldInformePct !== null
                    ? `${item.dividendYieldInformePct.toFixed(2).replace(".", ",")}%`
                    : "0%"}{" "}
                  · β{" "}
                  {item.beta !== null
                    ? item.beta.toFixed(2).replace(".", ",")
                    : "—"}
                </p>
              </div>
            </div>

            <p className="mt-2.5 text-[11px] leading-snug text-[#5e6573] dark:text-[#9ca3af]">
              <strong className="text-[#111318] dark:text-[#d1d5db]">4ª condición: </strong>
              {item.metodoCuartaCondicion}
            </p>
          </div>
        </div>

        {/* Síntesis, fuentes del Moat y alertas contables */}
        <div className="space-y-3 rounded-2xl border border-[#e2dfd6] bg-white p-4 dark:border-[#1f2735] dark:bg-[#11161f]">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#111318] dark:text-[#f3f4f6]">
              Síntesis de tesis e identidad del foso económico
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#343a44] dark:text-[#d1d5db]">
              {item.sintesisTesis}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {item.fuentesMoat.map((src, i) => (
              <span
                key={i}
                className="rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1 text-[11px] text-[#49505b] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#d1d5db]"
              >
                {src}
              </span>
            ))}
          </div>

          {item.alertasContables && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <span className="font-bold">Alerta contable / normalización: </span>
                {item.alertasContables}
              </div>
            </div>
          )}
        </div>

        {/* Bull vs Bear */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/15">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Puntos fuertes (Caso Alcista)
            </h4>
            <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#2d333d] dark:text-[#d1d5db]">
              {item.puntosFuertesBull.map((b, i) => (
                <li key={i} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-rose-200/80 bg-rose-50/30 p-4 dark:border-rose-900/50 dark:bg-rose-950/15">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              Riesgos clave (Caso Bajista)
            </h4>
            <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-[#2d333d] dark:text-[#d1d5db]">
              {item.riesgosClaveBear.map((r, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Disciplina: Cuándo NO comprar & Triggers a monitorear */}
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/20">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-800 dark:text-rose-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Cuándo NO comprar aunque llegue al precio
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs text-rose-950 dark:text-rose-200">
              {item.cuandoNoComprar.map((c, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
                  <span>{c}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#141a24]">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#111318] dark:text-[#f3f4f6]">
              <Eye className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Triggers clave a monitorear
            </h4>
            <ul className="mt-2 space-y-1.5 text-xs text-[#49505b] dark:text-[#d1d5db]">
              {item.triggersMonitoreo.map((t, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Barra de acciones rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleWatchlist(item.tickerUsa)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition",
                isStarred
                  ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                  : "border-[#e2dfd6] bg-white text-[#49505b] hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
              )}
            >
              <Star className={cn("h-3.5 w-3.5", isStarred && "fill-current")} />
              {isStarred ? "En mi mira" : "Guardar en mira"}
            </button>

            <button
              type="button"
              onClick={() => onToggleCompare(item.tickerUsa)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition",
                isCompared
                  ? "border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300"
                  : "border-[#e2dfd6] bg-white text-[#49505b] hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
              )}
            >
              {isCompared ? "✓ En comparador" : "☑ Sumar al comparador"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {item.tickerCedear && (
              <Link
                href={`/inversiones/arbitraje?ticker=${encodeURIComponent(
                  item.tickerCedear
                )}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <ArrowLeftRight className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Arbitraje ARS vs. D
              </Link>
            )}

            <Link
              href={`/inversiones/fair-value?ticker=${encodeURIComponent(
                item.tickerUsa
              )}`}
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <Scale className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Calculadora Fair Value
            </Link>

            <button
              type="button"
              onClick={() => onOperate(evaluation)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-600 dark:hover:bg-indigo-500"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Registrar operación
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
