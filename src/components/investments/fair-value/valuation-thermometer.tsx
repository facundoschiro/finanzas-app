"use client";

import React from "react";
import { HelpCircle } from "lucide-react";
import { cn, formatMoney } from "@/lib/utils";
import type { QualityLabel, QualityPillarStatus } from "@/types/investments";

export function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}U$S ${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}U$S ${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}U$S ${(abs / 1e6).toFixed(1)}M`;
  return `${sign}${formatMoney(abs, "USD")}`;
}

export function formatPct(decimalVal: number, showPlus = false): string {
  const pct = decimalVal * 100;
  const sign = showPlus && pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

export function InfoTip({ text }: { text: string }) {
  return (
    <span
      title={text}
      className="inline-flex cursor-help items-center text-[#747b88] transition hover:text-indigo-600 dark:text-[#9ca3af] dark:hover:text-indigo-400"
    >
      <HelpCircle className="h-3.5 w-3.5" />
    </span>
  );
}

export function PillarDot({ status }: { status: QualityPillarStatus }) {
  const cls =
    status === "BUENO"
      ? "bg-emerald-500"
      : status === "REGULAR"
        ? "bg-amber-500"
        : "bg-rose-500";
  return <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", cls)} />;
}

export function qualityBadgeVariant(
  label: QualityLabel
): "success" | "warning" | "danger" {
  if (label === "ALTA") return "success";
  if (label === "TRAMPA") return "danger";
  return "warning";
}

export function qualityBadgeText(label: QualityLabel): string {
  if (label === "ALTA") return "Calidad Alta";
  if (label === "TRAMPA") return "Alerta Trampa de Valor";
  return "Calidad Aceptable";
}

export function ValuationThermometer({
  currentPrice,
  fairValue,
  overvaluedThreshold,
  marginOfSafety,
  upsidePotential,
  meetsTargetMoS,
  targetMoS,
  projectedCAGR,
  projectedPriceYear10,
  externalRefUsd,
  externalRefSource,
}: {
  currentPrice: number;
  fairValue: number;
  overvaluedThreshold: number;
  marginOfSafety: number;
  upsidePotential: number;
  meetsTargetMoS: boolean;
  targetMoS: number;
  projectedCAGR?: number | null;
  projectedPriceYear10?: number | null;
  externalRefUsd?: number | null;
  externalRefSource?: string | null;
}) {
  const isDiscount = marginOfSafety >= 0.05;
  const isOvervalued = marginOfSafety <= -0.05;

  const statusHeadline = isDiscount
    ? meetsTargetMoS
      ? "Con descuento (cumple objetivo)"
      : "Con descuento"
    : isOvervalued
      ? "Sobrevalorada"
      : "Cerca del precio justo";

  const statusColor = isDiscount
    ? "text-emerald-700 dark:text-emerald-400"
    : isOvervalued
      ? "text-rose-600 dark:text-rose-400"
      : "text-amber-700 dark:text-amber-400";

  const scaleMin = Math.max(0, Math.min(currentPrice, fairValue * 0.55));
  const scaleMax = Math.max(currentPrice * 1.1, overvaluedThreshold * 1.15, 1);
  const toBottomPct = (val: number) =>
    Math.max(4, Math.min(96, ((val - scaleMin) / (scaleMax - scaleMin)) * 100));

  const pricePos = toBottomPct(currentPrice);
  const fvPos = toBottomPct(fairValue);
  const overPos = toBottomPct(overvaluedThreshold);

  return (
    <div className="flex h-full flex-col justify-between gap-4 bg-[#faf9f6]/75 p-5 dark:bg-[#171d29]/50">
      <div>
        <span className="text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
          ¿Está barata?
        </span>
        <p className={cn("mt-0.5 text-lg font-extrabold tracking-tight", statusColor)}>
          {statusHeadline}
        </p>
        <p className="font-mono-num mt-0.5 text-xs text-[#49505b] dark:text-[#d1d5db]">
          <strong>{formatPct(marginOfSafety, true)}</strong> margen de seguridad{" "}
          <span className="text-[#747b88] dark:text-[#9ca3af]">
            (obj. {(targetMoS * 100).toFixed(0)}%) · Upside{" "}
            {formatPct(upsidePotential, true)}
          </span>
        </p>
      </div>

      {/* Termómetro vertical de precios */}
      <div className="relative my-1 flex items-stretch gap-4">
        <div className="relative h-36 w-3 shrink-0 overflow-hidden rounded-full bg-gradient-to-t from-emerald-500/80 via-amber-400/75 to-rose-500/80 dark:from-emerald-500/70 dark:via-amber-400/65 dark:to-rose-500/75">
          <div
            style={{ bottom: `${pricePos}%` }}
            className="absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white bg-[#111318] shadow dark:border-[#11161f] dark:bg-white"
          />
        </div>

        <div className="relative h-36 flex-1 text-xs">
          <div
            style={{ bottom: `${overPos}%` }}
            className="absolute right-0 left-0 flex translate-y-1/2 items-center gap-1.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]"
          >
            <span className="h-px w-3 bg-rose-400" />
            <span className="font-mono-num font-semibold text-rose-700 dark:text-rose-400">
              {formatMoney(overvaluedThreshold, "USD")}
            </span>
            <span>Sobrevalorada</span>
          </div>

          <div
            style={{ bottom: `${fvPos}%` }}
            className="absolute right-0 left-0 flex translate-y-1/2 items-center gap-1.5 text-xs"
          >
            <span className="h-0.5 w-3 bg-[#111318] dark:bg-white" />
            <span className="font-mono-num font-extrabold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(fairValue, "USD")}
            </span>
            <span className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Fair Value
            </span>
          </div>

          <div
            style={{ bottom: `${pricePos}%` }}
            className="absolute right-0 left-0 flex translate-y-1/2 items-center gap-1.5 text-xs"
          >
            <span className="h-0.5 w-3 bg-indigo-600 dark:bg-indigo-400" />
            <span className="font-mono-num font-bold text-indigo-700 dark:text-indigo-300">
              {formatMoney(currentPrice, "USD")}
            </span>
            <span className="font-semibold text-indigo-700 dark:text-indigo-300">
              Hoy
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        {externalRefUsd && externalRefUsd > 0 && (
          <div className="flex items-center justify-between rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]">
            <span className="text-[#747b88] dark:text-[#9ca3af]">
              Ref. {externalRefSource?.trim() || "Externa"}
            </span>
            <div className="font-mono-num text-right">
              <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(externalRefUsd, "USD")}
              </span>
              <span
                className={cn(
                  "ml-1.5 text-[11px] font-semibold",
                  externalRefUsd >= currentPrice
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                )}
              >
                ({formatPct((externalRefUsd - currentPrice) / externalRefUsd, true)} MoS)
              </span>
            </div>
          </div>
        )}

        {projectedCAGR !== null && projectedCAGR !== undefined && (
          <div className="flex items-center justify-between rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]">
            <span className="text-[#747b88] dark:text-[#9ca3af]">
              Retorno est. 10 años (PER salida)
            </span>
            <div className="text-right">
              <span
                className={cn(
                  "font-mono-num block font-extrabold",
                  projectedCAGR >= 0.12
                    ? "text-emerald-700 dark:text-emerald-400"
                    : projectedCAGR >= 0.07
                      ? "text-[#111318] dark:text-[#f3f4f6]"
                      : "text-rose-600 dark:text-rose-400"
                )}
              >
                {formatPct(projectedCAGR)} anual
              </span>
              {projectedPriceYear10 ? (
                <span className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Año 10: {formatMoney(projectedPriceYear10, "USD")}
                </span>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
