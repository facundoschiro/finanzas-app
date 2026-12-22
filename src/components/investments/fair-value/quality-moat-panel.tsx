"use client";

import React from "react";
import { AlertTriangle, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { QualityMoatAssessment } from "@/types/investments";
import {
  PillarDot,
  qualityBadgeText,
  qualityBadgeVariant,
} from "./valuation-thermometer";

export function QualityMoatPanel({
  quality,
  warnings,
}: {
  quality: QualityMoatAssessment;
  warnings: string[];
}) {
  return (
    <Card
      className={cn(
        quality.isValueTrapRisk && "border-rose-300 dark:border-rose-800/80"
      )}
    >
      <CardHeader className="flex flex-col gap-2 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {quality.isValueTrapRisk ? (
            <ShieldAlert className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          )}
          <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            Calidad del negocio
          </h3>
          <Badge variant={qualityBadgeVariant(quality.label)}>
            {qualityBadgeText(quality.label)} · {quality.score}/100
          </Badge>
        </div>
        <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
          {quality.headline}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {quality.pillars.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {p.question}
                </span>
                <span className="font-mono-num text-[11px] font-semibold text-[#747b88] dark:text-[#9ca3af]">
                  {p.score}/{p.maxScore}
                </span>
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                <PillarDot status={p.status} />
                <span>{p.verdict}</span>
              </p>
              <p className="mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                {p.detail}
              </p>
            </div>
          ))}
        </div>

        {(quality.redFlags.length > 0 || warnings.length > 0) && (
          <div
            className={cn(
              "rounded-xl border p-3.5 text-xs",
              quality.redFlags.length > 0
                ? "border-rose-300 bg-rose-50/70 text-rose-950 dark:border-rose-800/70 dark:bg-rose-950/35 dark:text-rose-200"
                : "border-amber-300 bg-amber-50/70 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200"
            )}
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-1">
                <p className="font-bold">
                  {quality.redFlags.length > 0
                    ? "Alertas Anti-Trampa de Valor y validaciones"
                    : "Validaciones del modelo"}
                </p>
                <ul className="list-disc space-y-0.5 pl-4">
                  {quality.redFlags.map((rf) => (
                    <li key={rf}>{rf}</li>
                  ))}
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
