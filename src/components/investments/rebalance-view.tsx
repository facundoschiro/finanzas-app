"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Coins,
  Plus,
  Save,
  Scale,
  Sparkles,
} from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import {
  ASSET_CLASS_META,
  ASSET_CLASS_ORDER,
} from "@/lib/investments/catalog";
import { computeSmartDcaPlan } from "@/lib/investments/rebalance-engine";
import { cn, formatMoney } from "@/lib/utils";

const BALANCED_CLASS_PRESET: Record<string, number> = {
  CEDEAR: 45,
  ETF: 25,
  BONO: 15,
  ON: 10,
  CRIPTO: 5,
};

const CONSERVATIVE_AR_PRESET: Record<string, number> = {
  CEDEAR: 25,
  ETF: 15,
  BONO: 25,
  ON: 25,
  FCI: 10,
};

const GROWTH_GLOBAL_PRESET: Record<string, number> = {
  CEDEAR: 55,
  ETF: 35,
  CRIPTO: 10,
};

export function RebalanceView() {
  const {
    portfolioSummary,
    assets,
    quotes,
    valuations,
    settings,
    latestRatesMap,
    displayCurrency,
    saveTargetWeights,
    openOperationModal,
  } = useInvestments();

  const refFx =
    latestRatesMap[settings.dolar_referencia] || latestRatesMap.CCL || 1200;

  const [mode, setMode] = useState<"BY_CLASS" | "BY_ASSET">("BY_CLASS");
  const [rebalanceStrategy, setRebalanceStrategy] = useState<
    "FLOW_ONLY" | "FULL_REBALANCE"
  >("FLOW_ONLY");
  const [contributionCurrency, setContributionCurrency] = useState<"USD" | "ARS">(
    displayCurrency
  );
  const [contributionStr, setContributionStr] = useState<string>(() =>
    displayCurrency === "USD" ? "500" : String(Math.round(500 * refFx))
  );
  const [targets, setTargets] = useState<Record<string, number>>(() => {
    const saved = settings.target_weights_json;
    if (saved && Object.keys(saved).length > 0) return saved;
    if (portfolioSummary.allocations.length > 0) {
      return Object.fromEntries(
        portfolioSummary.allocations.map((a) => [
          a.assetClass,
          Math.round(a.pesoPct * 10) / 10,
        ])
      );
    }
    return BALANCED_CLASS_PRESET;
  });
  const [savingTargets, setSavingTargets] = useState(false);

  useEffect(() => {
    if (
      settings.target_weights_json &&
      Object.keys(settings.target_weights_json).length > 0
    ) {
      setTargets(settings.target_weights_json);
    }
  }, [settings.target_weights_json]);

  const handleToggleContributionCurrency = (nextCur: "USD" | "ARS") => {
    if (nextCur === contributionCurrency) return;
    const rawNum = Math.max(0, Number(contributionStr.replace(",", ".")) || 0);
    const converted =
      nextCur === "ARS" ? Math.round(rawNum * refFx) : Math.round((rawNum / refFx) * 100) / 100;
    setContributionCurrency(nextCur);
    setContributionStr(String(converted));
  };

  const contributionAmount = Math.max(
    0,
    Number(contributionStr.replace(",", ".")) || 0
  );

  const plan = useMemo(
    () =>
      computeSmartDcaPlan({
        mode,
        rebalanceStrategy,
        contributionAmount,
        contributionCurrency,
        referenceFxRate: refFx,
        mepRate: latestRatesMap.MEP,
        cclRate: latestRatesMap.CCL,
        settings,
        targets,
        summary: portfolioSummary,
        assets,
        quotes,
        valuations,
      }),
    [
      mode,
      rebalanceStrategy,
      contributionAmount,
      contributionCurrency,
      refFx,
      latestRatesMap.MEP,
      latestRatesMap.CCL,
      settings,
      targets,
      portfolioSummary,
      assets,
      quotes,
      valuations,
    ]
  );

  const editableKeys = useMemo(() => {
    if (mode === "BY_CLASS") {
      return ASSET_CLASS_ORDER;
    }
    const set = new Set<string>(
      portfolioSummary.positions.map((p) => p.asset.ticker.toUpperCase())
    );
    Object.keys(targets).forEach((k) => {
      if (!ASSET_CLASS_ORDER.includes(k as (typeof ASSET_CLASS_ORDER)[number])) {
        set.add(k.toUpperCase());
      }
    });
    return Array.from(set);
  }, [mode, portfolioSummary.positions, targets]);

  const handleApplyPreset = (preset: Record<string, number>) => {
    setMode("BY_CLASS");
    setTargets(preset);
  };

  const handleNormalizeTo100 = () => {
    const relevantEntries = editableKeys.map((k) => [
      k,
      Math.max(0, Number(targets[k] ?? 0)),
    ] as const);
    const total = relevantEntries.reduce((acc, [, v]) => acc + v, 0);
    if (total <= 0) return;
    const next = { ...targets };
    for (const [k, v] of relevantEntries) {
      next[k] = Math.round((v / total) * 1000) / 10;
    }
    setTargets(next);
  };

  const handleSaveTargets = async () => {
    setSavingTargets(true);
    try {
      await saveTargetWeights(targets);
    } finally {
      setSavingTargets(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* PANEL DE CONFIGURACIÓN BIMONETARIO ARS / USD */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              <Scale className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />
              Asistente de Rebalanceo y Smart DCA (ARS / USD)
            </h2>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Simulá tu próximo aporte en pesos o en dólares y obtené órdenes exactas por especie más barata.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(["FLOW_ONLY", "FULL_REBALANCE"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setRebalanceStrategy(st)}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                  rebalanceStrategy === st
                    ? "border-[#111318] bg-[#111318] text-white dark:border-indigo-500 dark:bg-indigo-500"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
                )}
              >
                {st === "FLOW_ONLY"
                  ? "Smart DCA (Solo compras)"
                  : "Rebalanceo Completo (Compra/Venta)"}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* APORTE BIMONETARIO */}
          <div className="space-y-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-4 lg:col-span-5 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                Nuevo aporte a invertir
              </span>
              <div className="flex rounded-lg border border-[#e2dfd6] bg-white p-0.5 text-[11px] font-bold dark:border-[#2a3446] dark:bg-[#11161f]">
                {(["ARS", "USD"] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => handleToggleContributionCurrency(cur)}
                    className={cn(
                      "rounded-md px-2.5 py-1 transition",
                      contributionCurrency === cur
                        ? "bg-[#111318] text-white dark:bg-indigo-500"
                        : "text-[#747b88] dark:text-[#9ca3af]"
                    )}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 font-mono-num text-xs font-bold text-[#747b88]">
                {contributionCurrency === "USD" ? "U$S" : "$"}
              </span>
              <input
                type="number"
                step="any"
                min={0}
                value={contributionStr}
                onChange={(e) => setContributionStr(e.target.value)}
                className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2.5 pr-3 pl-11 font-mono-num text-base font-extrabold text-[#111318] outline-none focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
              />
            </div>

            <p className="font-mono-num text-xs text-[#5e6573] dark:text-[#9ca3af]">
              Equivalente bimonetario:{" "}
              <strong className="text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(plan.contribution.usd, "USD")}
              </strong>{" "}
              ≈{" "}
              <strong className="text-[#111318] dark:text-[#f3f4f6]">
                {formatMoney(plan.contribution.ars, "ARS")}
              </strong>{" "}
              (Ref. {settings.dolar_referencia} ${refFx.toLocaleString("es-AR")})
            </p>

            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] font-semibold text-[#747b88]">
                Agrupar objetivo:
              </span>
              {(
                [
                  { id: "BY_CLASS", label: "Por Clase" },
                  { id: "BY_ASSET", label: "Por Activo" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[11px] font-semibold",
                    mode === m.id
                      ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200"
                      : "border-[#e2dfd6] bg-white text-[#5e6573] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* EDITOR DE PONDERACIÓN OBJETIVO (%) */}
          <div className="space-y-3 rounded-xl border border-[#e2dfd6] bg-white p-4 lg:col-span-7 dark:border-[#1f2735] dark:bg-[#11161f]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Ponderación objetivo (%)
                </span>
                <Badge
                  variant={plan.isTargetSumValid ? "success" : "warning"}
                  className="font-mono-num text-[10px]"
                >
                  Suma: {plan.targetSumPct.toFixed(1)}%
                </Badge>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleApplyPreset(CONSERVATIVE_AR_PRESET)}
                  className="rounded-lg border border-[#e2dfd6] px-2 py-1 font-semibold hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:hover:bg-[#171d29]"
                >
                  Conservador AR
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset(BALANCED_CLASS_PRESET)}
                  className="rounded-lg border border-[#e2dfd6] px-2 py-1 font-semibold hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:hover:bg-[#171d29]"
                >
                  Balanceado
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyPreset(GROWTH_GLOBAL_PRESET)}
                  className="rounded-lg border border-[#e2dfd6] px-2 py-1 font-semibold hover:bg-[#f4f2ec] dark:border-[#2a3446] dark:hover:bg-[#171d29]"
                >
                  Crecimiento Global
                </button>
                {!plan.isTargetSumValid && (
                  <button
                    type="button"
                    onClick={handleNormalizeTo100}
                    className="rounded-lg bg-amber-100 px-2 py-1 font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                  >
                    Ajustar a 100%
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {editableKeys.map((key) => {
                const label =
                  mode === "BY_CLASS" && key in ASSET_CLASS_META
                    ? ASSET_CLASS_META[key as keyof typeof ASSET_CLASS_META].shortLabel
                    : key;
                return (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1.5 text-xs dark:border-[#242e40] dark:bg-[#171d29]"
                  >
                    <span className="truncate font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      {label}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={targets[key] ?? 0}
                      onChange={(e) =>
                        setTargets((prev) => ({
                          ...prev,
                          [key]: Math.max(0, Number(e.target.value) || 0),
                        }))
                      }
                      className="w-16 rounded-lg border border-[#e2dfd6] bg-white px-1.5 py-1 text-right font-mono-num text-xs font-bold dark:border-[#2a3446] dark:bg-[#11161f]"
                    />
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingTargets}
                onClick={() => void handleSaveTargets()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#111318] transition hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <Save className="h-3.5 w-3.5" />
                {savingTargets ? "Guardando..." : "Guardar ponderación objetivo"}
              </button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ÓRDENES SUGERIDAS BIMONETARIAS */}
      <Card>
        <CardHeader className="pb-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Órdenes sugeridas ({plan.orders.length})
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Cada orden expresa montos en USD y ARS, estima unidades netas de aranceles y evalúa arbitraje ARS vs Especie D.
          </p>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {plan.orders.length === 0 ? (
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Ajustá tu aporte o ponderaciones objetivo (%) para generar órdenes accionables.
            </p>
          ) : (
            plan.orders.map((o) => (
              <div
                key={o.orderId}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-4 dark:border-[#1f2735] dark:bg-[#171d29]"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={o.action === "COMPRA" ? "success" : "danger"}
                      >
                        {o.action}
                      </Badge>
                      <span className="text-sm font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                        {o.ticker}
                      </span>
                      {o.opportunityBadge && (
                        <Badge variant="indigo" className="text-[10px]">
                          {o.opportunityBadge}
                        </Badge>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="font-mono-num block text-sm font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(o.grossAmount.usd, "USD")}
                      </span>
                      <span className="font-mono-num text-[11px] text-[#5e6573] dark:text-[#9ca3af]">
                        {formatMoney(o.grossAmount.ars, "ARS")}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-[#5e6573] dark:text-[#9ca3af]">
                    {o.allocationReason}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-0.5 font-mono-num dark:border-[#2a3446] dark:bg-[#11161f]">
                      ~{o.estimatedUnits.toLocaleString("es-AR")} nominales
                    </span>
                    <span className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-0.5 font-mono-num dark:border-[#2a3446] dark:bg-[#11161f]">
                      Comisión est.: {formatMoney(o.estimatedFee.ars, "ARS")} ({formatMoney(o.estimatedFee.usd, "USD")})
                    </span>
                    {o.recommendedCurrencyRoute !== "UNICA" && (
                      <Badge variant="info" className="text-[10px]">
                        Ruta óptima: {o.recommendedCurrencyRoute} (ahorro {o.routeSavingsPct.toFixed(2)}%)
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-[#e2dfd6] pt-2.5 dark:border-[#242e40]">
                  <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    Especie sugerida: {o.suggestedOperationCurrency}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      openOperationModal({
                        assetId: o.assetId,
                        catalogTicker: o.catalogTicker,
                        tipo: o.action,
                        cantidad:
                          o.estimatedUnits > 0 ? o.estimatedUnits : undefined,
                        precio_unitario:
                          o.suggestedOperationUnitPrice > 0
                            ? o.suggestedOperationUnitPrice
                            : undefined,
                        moneda: o.suggestedOperationCurrency,
                        notas: `Smart DCA (${o.bucketKey}) · ${o.recommendedCurrencyRoute}`,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-[#111318] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Cargar orden
                  </button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* TABLA COMPARATIVA ANTES -> DESPUÉS BIMONETARIA */}
      <Card>
        <CardHeader className="pb-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
            <Coins className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Comparativa de Ponderación Antes <ArrowRight className="h-3.5 w-3.5" /> Después
          </h3>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
              <tr>
                <th className="px-4 py-2.5">Destino</th>
                <th className="px-3 py-2.5 text-right">Actual (USD / ARS)</th>
                <th className="px-3 py-2.5 text-right">Peso Actual</th>
                <th className="px-3 py-2.5 text-right">Objetivo</th>
                <th className="px-3 py-2.5 text-right">Desvío (pp / USD)</th>
                <th className="px-4 py-2.5 text-right">Peso Proyectado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
              {plan.buckets.map((b) => (
                <tr key={b.key}>
                  <td className="px-4 py-2.5 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {b.label}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num">
                    <div>{formatMoney(b.currentValue.usd, "USD")}</div>
                    <div className="text-[10px] text-[#747b88]">
                      {formatMoney(b.currentValue.ars, "ARS")}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num">
                    {b.currentWeightPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num font-bold">
                    {b.targetWeightPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono-num">
                    <span
                      className={cn(
                        "font-semibold",
                        b.status === "SUBPONDERADO"
                          ? "text-amber-700 dark:text-amber-400"
                          : b.status === "SOBREPONDERADO"
                            ? "text-indigo-700 dark:text-indigo-400"
                            : "text-emerald-700 dark:text-emerald-400"
                      )}
                    >
                      {b.driftPct >= 0 ? "+" : ""}
                      {b.driftPct.toFixed(1)} pp
                    </span>
                    <span className="block text-[10px] text-[#747b88]">
                      {formatMoney(b.driftValue.usd, "USD")} / {formatMoney(b.driftValue.ars, "ARS")}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                    {b.projectedWeightPct.toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
