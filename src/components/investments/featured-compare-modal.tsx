"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  Award,
  CheckCircle2,
  ExternalLink,
  PlusCircle,
  Scale,
  Star,
  TrendingDown,
  Trophy,
  X,
} from "lucide-react";
import { Badge, Modal } from "@/components/ui/primitives";
import { getCountryDividendTaxInfo } from "@/lib/investments/valuation-engine";
import { cn } from "@/lib/utils";
import type { FeaturedLiveEvaluation } from "@/types/investments";
import {
  CONVICTION_META,
  ENTRY_STATUS_META,
  MOAT_META,
  UNCERTAINTY_META,
  WEIGHT_STATUS_META,
  formatEntryActionText,
  formatFeaturedArs,
  formatFeaturedUsd,
  formatSignedPct,
  getMoSColorClass,
} from "./featured-ui-helpers";

interface FeaturedCompareModalProps {
  open: boolean;
  onClose: () => void;
  evaluations: FeaturedLiveEvaluation[];
  watchlistTickers: string[];
  onToggleWatchlist: (tickerUsa: string) => void;
  onRemoveCompare: (tickerUsa: string) => void;
  onOpenDetail: (tickerUsa: string) => void;
  onOperate: (evaluation: FeaturedLiveEvaluation) => void;
}

function WinnerBadge({ label = "Mejor" }: { label?: string }) {
  return (
    <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
      <Trophy className="h-2.5 w-2.5" />
      {label}
    </span>
  );
}

export function FeaturedCompareModal({
  open,
  onClose,
  evaluations,
  watchlistTickers,
  onToggleWatchlist,
  onRemoveCompare,
  onOpenDetail,
  onOperate,
}: FeaturedCompareModalProps) {
  const winners = useMemo(() => {
    if (evaluations.length === 0) {
      return {
        bestMos: null as string | null,
        bestRtpLive: null as string | null,
        bestRtpObj: null as string | null,
        bestDobleCheck: null as string | null,
        lowestBeta: null as string | null,
        closestEntry: null as string | null,
      };
    }

    const bestMosItem = [...evaluations].sort(
      (a, b) => b.liveMoSRggPct - a.liveMoSRggPct
    )[0];

    const withLiveRtp = evaluations.filter(
      (e) => e.estimatedLiveRtp10yPct !== null
    );
    const bestRtpLiveItem =
      withLiveRtp.length > 0
        ? [...withLiveRtp].sort(
            (a, b) =>
              (b.estimatedLiveRtp10yPct ?? -999) -
              (a.estimatedLiveRtp10yPct ?? -999)
          )[0]
        : null;

    const withObjRtp = evaluations.filter(
      (e) => e.item.rtp10yPrecioObjetivoPct !== null
    );
    const bestRtpObjItem =
      withObjRtp.length > 0
        ? [...withObjRtp].sort(
            (a, b) =>
              (b.item.rtp10yPrecioObjetivoPct ?? -999) -
              (a.item.rtp10yPrecioObjetivoPct ?? -999)
          )[0]
        : null;

    const bestDcItem = [...evaluations].sort((a, b) => {
      const ra = a.item.dobleCheckTotal > 0 ? a.item.dobleCheckPrecioInforme / a.item.dobleCheckTotal : 0;
      const rb = b.item.dobleCheckTotal > 0 ? b.item.dobleCheckPrecioInforme / b.item.dobleCheckTotal : 0;
      return rb - ra;
    })[0];

    const withBeta = evaluations.filter((e) => e.item.beta !== null);
    const lowestBetaItem =
      withBeta.length > 0
        ? [...withBeta].sort((a, b) => (a.item.beta ?? 99) - (b.item.beta ?? 99))[0]
        : null;

    const closestEntryItem = [...evaluations].sort((a, b) => {
      const pa = ENTRY_STATUS_META[a.entryStatus].priority;
      const pb = ENTRY_STATUS_META[b.entryStatus].priority;
      if (pa !== pb) return pa - pb;
      return b.distanceToEntryPct - a.distanceToEntryPct;
    })[0];

    return {
      bestMos: bestMosItem?.item.tickerUsa ?? null,
      bestRtpLive: bestRtpLiveItem?.item.tickerUsa ?? null,
      bestRtpObj: bestRtpObjItem?.item.tickerUsa ?? null,
      bestDobleCheck: bestDcItem?.item.tickerUsa ?? null,
      lowestBeta: lowestBetaItem?.item.tickerUsa ?? null,
      closestEntry: closestEntryItem?.item.tickerUsa ?? null,
    };
  }, [evaluations]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Comparador RGG (${evaluations.length} ${
        evaluations.length === 1 ? "empresa" : "empresas"
      })`}
      subtitle="Compará precio en vivo, tramos, márgenes de seguridad, calidad, encaje con tu cartera y tesis Bull/Bear."
      maxWidthClass="sm:max-w-6xl"
    >
      {evaluations.length < 2 ? (
        <div className="rounded-2xl border border-dashed border-[#dcd8ce] bg-[#f8f7f3] px-4 py-10 text-center dark:border-[#2a3446] dark:bg-[#11161f]">
          <p className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
            Seleccioná al menos 2 empresas para comparar lado a lado.
          </p>
          <p className="mt-1 text-xs text-[#747b88] dark:text-[#9ca3af]">
            Podés seleccionar hasta 4 CEDEARs destacados desde el listado principal.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[11px] text-[#747b88] md:hidden dark:text-[#9ca3af]">
            Deslizá horizontalmente la tabla para ver todas las columnas; la métrica izquierda queda fija.
          </p>

          <div className="overflow-x-auto rounded-2xl border border-[#e2dfd6] bg-white dark:border-[#1f2735] dark:bg-[#11161f]">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2dfd6] bg-[#f7f6f2] dark:border-[#1f2735] dark:bg-[#0d1118]">
                  <th className="sticky left-0 z-20 w-40 min-w-[144px] border-r border-[#e2dfd6] bg-[#f7f6f2] px-3 py-3 text-[11px] font-bold uppercase tracking-wider text-[#5e6573] dark:border-[#1f2735] dark:bg-[#0d1118] dark:text-[#9ca3af]">
                    Métrica / Criterio
                  </th>
                  {evaluations.map((ev) => {
                    const isStarred = watchlistTickers.includes(ev.item.tickerUsa);
                    return (
                      <th
                        key={ev.item.tickerUsa}
                        className="min-w-[205px] border-r border-[#e2dfd6] px-3 py-3 align-top last:border-r-0 dark:border-[#1f2735]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                                {ev.item.tickerUsa}
                              </span>
                              {ev.item.tickerCedear ? (
                                <Badge className="border-indigo-200 bg-indigo-50 px-1.5 py-0 text-[10px] text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300">
                                  {ev.item.tickerCedear} ({ev.item.ratioCedear}:1)
                                </Badge>
                              ) : (
                                <Badge className="border-amber-200 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                                  USA Directa
                                </Badge>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-[#111318] dark:text-[#e5e7eb]">
                              {ev.item.nombre}
                            </p>
                            <p className="text-[10px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                              {ev.item.etiquetaFecha} · {ev.item.sector}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onToggleWatchlist(ev.item.tickerUsa)}
                              title="Marcar En mi mira"
                              className={cn(
                                "rounded-lg border p-1 transition",
                                isStarred
                                  ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-400"
                                  : "border-[#e2dfd6] text-[#747b88] hover:text-[#111318] dark:border-[#2a3446] dark:text-[#9ca3af]"
                              )}
                            >
                              <Star
                                className={cn(
                                  "h-3.5 w-3.5",
                                  isStarred && "fill-current"
                                )}
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveCompare(ev.item.tickerUsa)}
                              title="Quitar del comparador"
                              className="rounded-lg border border-[#e2dfd6] p-1 text-[#747b88] transition hover:bg-rose-50 hover:text-rose-700 dark:border-[#2a3446] dark:text-[#9ca3af] dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-[#eceae3] dark:divide-[#1f2735]">
                {/* BLOQUE 1: PRECIO Y OPORTUNIDAD HOY */}
                <SectionDividerRow
                  title="1. Precio y oportunidad hoy"
                  colSpan={evaluations.length + 1}
                />

                <CompareRow
                  label="Precio hoy (USD)"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {formatFeaturedUsd(ev.effectivePriceUsd)}
                          </span>
                          <span
                            className={cn(
                              "rounded px-1 py-0.5 text-[9px] font-bold uppercase",
                              ev.isLivePrice
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-[#f3f1ea] text-[#747b88] dark:bg-[#1a2230] dark:text-[#9ca3af]"
                            )}
                          >
                            {ev.isLivePrice ? "En vivo" : "Ref."}
                          </span>
                        </div>
                        <p className="mt-0.5 font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          vs. informe ({formatFeaturedUsd(ev.item.precioReferenciaInformeUsd)}):{" "}
                          <span
                            className={cn(
                              "font-semibold",
                              ev.priceChangeVsReportPct <= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            )}
                          >
                            {formatSignedPct(ev.priceChangeVsReportPct, 1)}
                          </span>
                        </p>
                      </div>
                    ),
                  }))}
                />

                <CompareRow
                  label="CEDEAR estimado (ARS)"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: ev.item.tickerCedear ? (
                      <div>
                        <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          {formatFeaturedArs(ev.cedearPriceArs)}
                        </span>
                        <p className="mt-0.5 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          Objetivo T1:{" "}
                          <span className="font-mono-num">
                            {formatFeaturedArs(ev.targetEntryCedearArs)}
                          </span>
                        </p>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Solo ticker EE.UU.
                      </span>
                    ),
                  }))}
                />

                <CompareRow
                  label="Estado / Tramo hoy"
                  cells={evaluations.map((ev) => {
                    const meta = ENTRY_STATUS_META[ev.entryStatus];
                    const isBest = winners.closestEntry === ev.item.tickerUsa;
                    return {
                      key: ev.item.tickerUsa,
                      highlight: isBest,
                      content: (
                        <div>
                          <div className="flex flex-wrap items-center">
                            <Badge className={cn("text-[10px]", meta.badgeClass)}>
                              {meta.label}
                            </Badge>
                            {isBest && <WinnerBadge label="Más cerca" />}
                          </div>
                          <p className="mt-1 text-[11px] font-medium text-[#49505b] dark:text-[#d1d5db]">
                            {formatEntryActionText(ev)}
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                <CompareRow
                  label="Escalera T1 → T5 (USD)"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div>
                        <div className="flex flex-wrap gap-1 font-mono-num text-[10px]">
                          {ev.item.tramosEntradaUsd.map((t, i) => {
                            const reached =
                              ev.entryStatus === "EN_ZONA_COMPRA" &&
                              ev.effectivePriceUsd <= t * 1.005;
                            return (
                              <span
                                key={i}
                                className={cn(
                                  "rounded border px-1 py-0.5",
                                  reached
                                    ? "border-emerald-300 bg-emerald-50 font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : "border-[#e2dfd6] bg-[#faf9f5] text-[#49505b] dark:border-[#252f42] dark:bg-[#171d29] dark:text-[#9ca3af]"
                                )}
                              >
                                T{i + 1} {formatFeaturedUsd(t)}
                              </span>
                            );
                          })}
                        </div>
                        <p className="mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          Paso -{ev.item.intervaloTramosPct}% · Prom.{" "}
                          <span className="font-mono-num">
                            {formatFeaturedUsd(ev.item.precioPromedioProtocoloUsd)}
                          </span>
                        </p>
                      </div>
                    ),
                  }))}
                />

                {/* BLOQUE 2: VALORACIÓN Y RETORNO */}
                <SectionDividerRow
                  title="2. Valoración y retorno esperado"
                  colSpan={evaluations.length + 1}
                />

                <CompareRow
                  label="Fair Value RGG (Base / Rangos)"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div className="space-y-0.5 font-mono-num">
                        <div className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {formatFeaturedUsd(ev.item.fairValueBaseUsd)}
                          {ev.item.fairValueRangoMinUsd && ev.item.fairValueRangoMaxUsd && (
                            <span className="ml-1 text-[10px] font-normal text-[#747b88] dark:text-[#9ca3af]">
                              ({formatFeaturedUsd(ev.item.fairValueRangoMinUsd)}–
                              {formatFeaturedUsd(ev.item.fairValueRangoMaxUsd)})
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          Cons. {formatFeaturedUsd(ev.item.fairValueConservadorUsd)} · Opt.{" "}
                          {formatFeaturedUsd(ev.item.fairValueOptimistaUsd)}
                        </p>
                      </div>
                    ),
                  }))}
                />

                <CompareRow
                  label="Morningstar / Consenso"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div className="font-mono-num text-[11px]">
                        <p className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          M*: {formatFeaturedUsd(ev.item.fairValueMorningstarUsd)}
                          {ev.liveMoSMorningstarPct !== null && (
                            <span
                              className={cn(
                                "ml-1.5",
                                getMoSColorClass(ev.liveMoSMorningstarPct)
                              )}
                            >
                              ({formatSignedPct(ev.liveMoSMorningstarPct, 0)})
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[#747b88] dark:text-[#9ca3af]">
                          Consenso: {formatFeaturedUsd(ev.item.consensoAnalistasUsd)}
                        </p>
                      </div>
                    ),
                  }))}
                />

                <CompareRow
                  label="Margen de seguridad hoy"
                  cells={evaluations.map((ev) => {
                    const isBest = winners.bestMos === ev.item.tickerUsa;
                    return {
                      key: ev.item.tickerUsa,
                      highlight: isBest,
                      content: (
                        <div>
                          <div className="flex flex-wrap items-center">
                            <span
                              className={cn(
                                "font-mono-num text-sm font-bold",
                                getMoSColorClass(ev.liveMoSRggPct)
                              )}
                            >
                              {formatSignedPct(ev.liveMoSRggPct, 1)}
                            </span>
                            {isBest && <WinnerBadge />}
                          </div>
                          <p className="mt-0.5 font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            Potencial a FV: {formatSignedPct(ev.liveUpsideRggPct, 1)}
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                <CompareRow
                  label="RTP 10 años neto (CEDEAR)"
                  cells={evaluations.map((ev) => {
                    const isBest = winners.bestRtpLive === ev.item.tickerUsa;
                    const liveRtp = ev.estimatedLiveRtp10yPct;
                    const objRtp = ev.item.rtp10yPrecioObjetivoPct;
                    return {
                      key: ev.item.tickerUsa,
                      highlight: isBest,
                      content: (
                        <div>
                          <div className="flex flex-wrap items-center">
                            <span
                              className={cn(
                                "font-mono-num text-sm font-bold",
                                liveRtp !== null && liveRtp >= 10
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-[#111318] dark:text-[#f3f4f6]"
                              )}
                            >
                              {liveRtp !== null
                                ? `${liveRtp.toFixed(1).replace(".", ",")}%/año`
                                : "No informado"}
                            </span>
                            {isBest && <WinnerBadge />}
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            Al objetivo:{" "}
                            <span className="font-mono-num font-semibold">
                              {objRtp !== null
                                ? `${objRtp.toFixed(1).replace(".", ",")}%`
                                : "—"}
                            </span>
                            {winners.bestRtpObj === ev.item.tickerUsa &&
                            winners.bestRtpLive !== ev.item.tickerUsa ? (
                              <span className="ml-1 text-emerald-600 dark:text-emerald-400">
                                ★
                              </span>
                            ) : null}
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                <CompareRow
                  label="Doble Check & Dividendo"
                  cells={evaluations.map((ev) => {
                    const tax = getCountryDividendTaxInfo(ev.item.pais);
                    const isBest = winners.bestDobleCheck === ev.item.tickerUsa;
                    return {
                      key: ev.item.tickerUsa,
                      highlight: isBest,
                      content: (
                        <div>
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {ev.item.dobleCheckPrecioInforme}/{ev.item.dobleCheckTotal} hoy
                            </span>
                            <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                              ({ev.item.dobleCheckPrecioObjetivo}/{ev.item.dobleCheckTotal} obj.)
                            </span>
                            {isBest && <WinnerBadge />}
                          </div>
                          <p className="mt-0.5 font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            Yield:{" "}
                            {ev.item.dividendYieldInformePct !== null
                              ? `${ev.item.dividendYieldInformePct.toFixed(2).replace(".", ",")}%`
                              : "0%"}{" "}
                            · {ev.item.pais}
                            {tax?.withholdingPct !== null && tax?.withholdingPct !== undefined
                              ? ` (WT ${tax.withholdingPct}%)`
                              : ""}
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                {/* BLOQUE 3: CALIDAD Y RIESGO */}
                <SectionDividerRow
                  title="3. Calidad, moat y riesgo"
                  colSpan={evaluations.length + 1}
                />

                <CompareRow
                  label="Foso económico (Moat)"
                  cells={evaluations.map((ev) => {
                    const moat = MOAT_META[ev.item.moat];
                    return {
                      key: ev.item.tickerUsa,
                      content: (
                        <div>
                          <Badge className={cn("text-[10px]", moat.badgeClass)}>
                            {moat.shortLabel}
                          </Badge>
                          <p className="mt-1 line-clamp-2 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                            {ev.item.fuentesMoat[0] ?? "—"}
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                <CompareRow
                  label="Convicción e Incertidumbre"
                  cells={evaluations.map((ev) => {
                    const conv = CONVICTION_META[ev.item.conviccion];
                    const unc = UNCERTAINTY_META[ev.item.incertidumbre];
                    return {
                      key: ev.item.tickerUsa,
                      content: (
                        <div className="space-y-1">
                          <div className="flex flex-wrap gap-1">
                            <Badge className={cn("text-[10px]", conv.badgeClass)}>
                              Conv. {conv.shortLabel}
                            </Badge>
                            <Badge className={cn("text-[10px]", unc.badgeClass)}>
                              Incert. {unc.label}
                            </Badge>
                          </div>
                          <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            Peso sugerido:{" "}
                            <span className="font-mono-num font-semibold text-[#111318] dark:text-[#e5e7eb]">
                              {ev.item.pesoSugeridoMinPct}–{ev.item.pesoSugeridoMaxPct}%
                            </span>
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                <CompareRow
                  label="WACC / Ke y Beta"
                  cells={evaluations.map((ev) => {
                    const isBestBeta = winners.lowestBeta === ev.item.tickerUsa;
                    return {
                      key: ev.item.tickerUsa,
                      highlight: isBestBeta,
                      content: (
                        <div className="font-mono-num">
                          <p className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            Tasa {ev.item.tasaDescuentoPct.toFixed(2).replace(".", ",")}%
                            {ev.item.crecimientoTerminalPct !== null
                              ? ` · g ${ev.item.crecimientoTerminalPct.toFixed(1).replace(".", ",")}%`
                              : ""}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            <span>
                              Beta{" "}
                              {ev.item.beta !== null
                                ? ev.item.beta.toFixed(2).replace(".", ",")
                                : "—"}
                            </span>
                            {isBestBeta && <WinnerBadge label="Menor β" />}
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                {/* BLOQUE 4: ENCAJE CON TU CARTERA */}
                <SectionDividerRow
                  title="4. Encaje con tu cartera actual"
                  colSpan={evaluations.length + 1}
                />

                <CompareRow
                  label="Tu peso actual vs. RGG"
                  cells={evaluations.map((ev) => {
                    const ws = WEIGHT_STATUS_META[ev.portfolioFit.weightStatus];
                    return {
                      key: ev.item.tickerUsa,
                      content: (
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {ev.portfolioFit.currentWeightPct.toFixed(1).replace(".", ",")}%
                            </span>
                            <Badge className={cn("text-[10px]", ws.badgeClass)}>
                              {ws.label}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            Rango RGG:{" "}
                            <span className="font-mono-num">
                              {ev.item.pesoSugeridoMinPct}–{ev.item.pesoSugeridoMaxPct}%
                            </span>
                          </p>
                        </div>
                      ),
                    };
                  })}
                />

                <CompareRow
                  label="Tu PPC vs. Precio hoy"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: ev.portfolioFit.inPortfolio && ev.portfolioFit.currentPpcUsd ? (
                      <div>
                        <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          PPC {formatFeaturedUsd(ev.portfolioFit.currentPpcUsd)}
                        </span>
                        {ev.portfolioFit.averagesDownPpc !== null && (
                          <p
                            className={cn(
                              "mt-0.5 flex items-center gap-1 text-[10px] font-semibold",
                              ev.portfolioFit.averagesDownPpc
                                ? "text-emerald-700 dark:text-emerald-400"
                                : "text-[#747b88] dark:text-[#9ca3af]"
                            )}
                          >
                            {ev.portfolioFit.averagesDownPpc && (
                              <TrendingDown className="h-3 w-3" />
                            )}
                            {ev.portfolioFit.averagesDownPpc
                              ? "Promedia a la baja"
                              : "Sobre tu PPC"}
                          </p>
                        )}
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Aún no la tenés en cartera
                      </span>
                    ),
                  }))}
                />

                <CompareRow
                  label="Concentración sectorial y 1 tramo"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div className="text-[11px]">
                        <p className="text-[#49505b] dark:text-[#d1d5db]">
                          Exposición sector:{" "}
                          <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                            {ev.portfolioFit.sectorWeightCurrentPct.toFixed(1).replace(".", ",")}%
                          </strong>
                        </p>
                        <p className="mt-0.5 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          1 tramo (1/5):{" "}
                          {ev.portfolioFit.suggestedOneTrancheUsd ? (
                            <span className="font-mono-num font-semibold text-[#111318] dark:text-[#e5e7eb]">
                              {formatFeaturedUsd(ev.portfolioFit.suggestedOneTrancheUsd)}
                              {ev.portfolioFit.suggestedOneTrancheArs
                                ? ` (${formatFeaturedArs(ev.portfolioFit.suggestedOneTrancheArs)})`
                                : ""}
                            </span>
                          ) : (
                            "Sin cartera cargada"
                          )}
                        </p>
                      </div>
                    ),
                  }))}
                />

                {/* BLOQUE 5: TESIS ENFRENTADAS */}
                <SectionDividerRow
                  title="5. Tesis enfrentadas y decisión"
                  colSpan={evaluations.length + 1}
                />

                <CompareRow
                  label="Síntesis ejecutiva"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <p className="text-[11px] leading-relaxed text-[#343a44] dark:text-[#d1d5db]">
                        {ev.item.sintesisTesis}
                      </p>
                    ),
                  }))}
                />

                <CompareRow
                  label="Puntos fuertes (Bull)"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <ul className="space-y-1 text-[11px] leading-snug text-[#343a44] dark:text-[#d1d5db]">
                        {ev.item.puntosFuertesBull.slice(0, 3).map((b, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    ),
                  }))}
                />

                <CompareRow
                  label="Riesgos clave (Bear)"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <ul className="space-y-1 text-[11px] leading-snug text-[#343a44] dark:text-[#d1d5db]">
                        {ev.item.riesgosClaveBear.slice(0, 3).map((r, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-rose-600 dark:text-rose-400" />
                            <span>{r}</span>
                          </li>
                        ))}
                      </ul>
                    ),
                  }))}
                />

                <CompareRow
                  label="Alertas contables / No comprar"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div className="space-y-1.5 text-[11px] leading-snug">
                        {ev.item.alertasContables && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-1.5 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                            <span className="font-bold">Contable: </span>
                            {ev.item.alertasContables}
                          </div>
                        )}
                        {ev.item.cuandoNoComprar[0] && (
                          <p className="text-[#49505b] dark:text-[#9ca3af]">
                            <strong className="text-rose-700 dark:text-rose-400">
                              Tesis rota:{" "}
                            </strong>
                            {ev.item.cuandoNoComprar[0]}
                          </p>
                        )}
                      </div>
                    ),
                  }))}
                />

                <CompareRow
                  label="Acciones rápidas"
                  cells={evaluations.map((ev) => ({
                    key: ev.item.tickerUsa,
                    content: (
                      <div className="flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenDetail(ev.item.tickerUsa);
                          }}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111318] transition hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:hover:bg-[#1e2636]"
                        >
                          <Award className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                          Ver ficha completa
                        </button>
                        <div className="grid grid-cols-2 gap-1.5">
                          {ev.item.tickerCedear ? (
                            <Link
                              href={`/inversiones/arbitraje?ticker=${encodeURIComponent(
                                ev.item.tickerCedear
                              )}`}
                              onClick={onClose}
                              className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2 py-1.5 text-[10px] font-semibold text-[#49505b] transition hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              Arbitraje
                            </Link>
                          ) : (
                            <Link
                              href={`/inversiones/fair-value?ticker=${encodeURIComponent(
                                ev.item.tickerUsa
                              )}`}
                              onClick={onClose}
                              className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2 py-1.5 text-[10px] font-semibold text-[#49505b] transition hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                            >
                              <Scale className="h-3 w-3" />
                              Fair Value
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => onOperate(ev)}
                            className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#111318] px-2 py-1.5 text-[10px] font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-600 dark:hover:bg-indigo-500"
                          >
                            <PlusCircle className="h-3 w-3" />
                            Operar
                          </button>
                        </div>
                        {ev.item.tickerCedear && (
                          <Link
                            href={`/inversiones/fair-value?ticker=${encodeURIComponent(
                              ev.item.tickerUsa
                            )}`}
                            onClick={onClose}
                            className="inline-flex items-center justify-center gap-1 text-[10px] font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            <ExternalLink className="h-2.5 w-2.5" />
                            Abrir en Fair Value ({ev.item.tickerUsa})
                          </Link>
                        )}
                      </div>
                    ),
                  }))}
                />
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Modal>
  );
}

function SectionDividerRow({
  title,
  colSpan,
}: {
  title: string;
  colSpan: number;
}) {
  return (
    <tr className="bg-[#f2efe8] dark:bg-[#141b26]">
      <td
        colSpan={colSpan}
        className="sticky left-0 z-10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400"
      >
        {title}
      </td>
    </tr>
  );
}

function CompareRow({
  label,
  cells,
}: {
  label: string;
  cells: Array<{
    key: string;
    content: React.ReactNode;
    highlight?: boolean;
  }>;
}) {
  return (
    <tr className="align-top">
      <th className="sticky left-0 z-10 border-r border-[#e2dfd6] bg-[#faf9f6] px-3 py-2.5 text-[11px] font-semibold text-[#49505b] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#9ca3af]">
        {label}
      </th>
      {cells.map((cell) => (
        <td
          key={cell.key}
          className={cn(
            "border-r border-[#e2dfd6] px-3 py-2.5 last:border-r-0 dark:border-[#1f2735]",
            cell.highlight &&
              "bg-emerald-50/40 dark:bg-emerald-950/15"
          )}
        >
          {cell.content}
        </td>
      ))}
    </tr>
  );
}
