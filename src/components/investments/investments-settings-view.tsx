"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sliders,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import {
  ASSET_CLASS_META,
  calculateEstimatedBrokerFee,
  DEFAULT_INVESTMENT_SETTINGS,
} from "@/lib/investments/catalog";
import {
  detectPortfolioRatioMismatches,
  formatCedearRatioLabel,
} from "@/lib/investments/cedear-ratios-parser";
import { cn } from "@/lib/utils";
import type { Currency } from "@/types/finance";
import type { InvestmentReferenceDollar } from "@/types/investments";

export function InvestmentsSettingsView() {
  const {
    settings,
    assets,
    cedearRatiosSnapshot,
    cedearRatiosMap,
    cedearRatiosSyncing,
    syncCedearRatios,
    upsertAsset,
    saveSettings,
    updateManualPrice,
    deleteAsset,
    setSelectedAssetId,
    showToast,
  } = useInvestments();

  const [dolarRef, setDolarRef] = useState<InvestmentReferenceDollar>(
    settings.dolar_referencia
  );
  const [monedaDisplay, setMonedaDisplay] = useState<Currency>(
    settings.moneda_display
  );
  const [comisionPct, setComisionPct] = useState(
    String(settings.comision_broker_pct)
  );
  const [derechosPct, setDerechosPct] = useState(
    String(settings.derechos_mercado_pct)
  );
  const [ivaPct, setIvaPct] = useState(String(settings.iva_comisiones_pct));
  const [telegramAlertsEnabled, setTelegramAlertsEnabled] = useState<boolean>(
    settings.telegram_alerts_enabled ?? true
  );
  const [checkingAlerts, setCheckingAlerts] = useState(false);
  const [alertCheckMsg, setAlertCheckMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [applyingRatioAssetId, setApplyingRatioAssetId] = useState<string | null>(
    null
  );
  const [confirmDeleteAssetId, setConfirmDeleteAssetId] = useState<
    string | null
  >(null);

  useEffect(() => {
    setDolarRef(settings.dolar_referencia);
    setMonedaDisplay(settings.moneda_display);
    setComisionPct(String(settings.comision_broker_pct));
    setDerechosPct(String(settings.derechos_mercado_pct));
    setIvaPct(String(settings.iva_comisiones_pct));
    setTelegramAlertsEnabled(settings.telegram_alerts_enabled ?? true);
  }, [settings]);

  const handleCheckAlertsNow = async () => {
    setCheckingAlerts(true);
    setAlertCheckMsg(null);
    try {
      const res = await fetch("/api/investments/check-alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceResend: false }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        report?: {
          evaluatedCount: number;
          actionableCount: number;
          newTransitionsCount: number;
          sentToTelegram: boolean;
        };
      };
      if (!res.ok || !json.ok) {
        const msg = json.error ?? "No se pudo ejecutar el chequeo.";
        setAlertCheckMsg(msg);
        showToast(msg, "error");
        return;
      }
      if (json.message) {
        setAlertCheckMsg(json.message);
        showToast(json.message);
        return;
      }
      const r = json.report;
      if (r) {
        const msg = r.sentToTelegram
          ? `Telegram enviado: ${r.newTransitionsCount} novedades detectadas sobre ${r.evaluatedCount} activos.`
          : `Revisados ${r.evaluatedCount} activos (${r.actionableCount} en zona, ${r.newTransitionsCount} transiciones nuevas).`;
        setAlertCheckMsg(msg);
        showToast(msg);
      }
    } catch {
      showToast("Error de red al chequear alertas.", "error");
    } finally {
      setCheckingAlerts(false);
    }
  };

  const effectiveFeePreview = useMemo(() => {
    const c = Number(comisionPct.replace(",", ".")) || 0;
    const d = Number(derechosPct.replace(",", ".")) || 0;
    const i = Number(ivaPct.replace(",", ".")) || 0;
    return calculateEstimatedBrokerFee(100, {
      comision_broker_pct: c,
      derechos_mercado_pct: d,
      iva_comisiones_pct: i,
    });
  }, [comisionPct, derechosPct, ivaPct]);

  const ratioMismatches = useMemo(
    () =>
      detectPortfolioRatioMismatches(
        assets,
        cedearRatiosMap,
        cedearRatiosSnapshot?.rawLabels
      ),
    [assets, cedearRatiosMap, cedearRatiosSnapshot?.rawLabels]
  );

  const handleApplyOfficialRatio = async (
    assetId: string,
    officialRatio: number,
    officialLabel: string
  ) => {
    const target = assets.find((a) => a.id === assetId);
    if (!target) return;
    setApplyingRatioAssetId(assetId);
    try {
      const saved = await upsertAsset({
        id: target.id,
        ticker: target.ticker,
        ticker_usd: target.ticker_usd,
        ticker_usa: target.ticker_usa,
        fci_slug: target.fci_slug,
        nombre: target.nombre,
        asset_class: target.asset_class,
        valuation_profile: target.valuation_profile,
        moneda_cotizacion: target.moneda_cotizacion,
        ratio_cedear: officialRatio,
        quote_unit_divisor: target.quote_unit_divisor,
        sector: target.sector,
        en_watchlist: target.en_watchlist,
        precio_manual_ars: target.precio_manual_ars,
        precio_manual_usd: target.precio_manual_usd,
        fixed_income_meta: target.fixed_income_meta ?? null,
      });
      if (saved) {
        showToast(
          `Ratio oficial de ${target.ticker} actualizado a ${officialLabel}.`
        );
      }
    } finally {
      setApplyingRatioAssetId(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSettings({
        ...settings,
        dolar_referencia: dolarRef,
        moneda_display: monedaDisplay,
        comision_broker_pct: Math.max(
          0,
          Number(comisionPct.replace(",", ".")) || 0
        ),
        derechos_mercado_pct: Math.max(
          0,
          Number(derechosPct.replace(",", ".")) || 0
        ),
        iva_comisiones_pct: Math.max(0, Number(ivaPct.replace(",", ".")) || 0),
        telegram_alerts_enabled: telegramAlertsEnabled,
      });
    } finally {
      setSaving(false);
    }
  };

  const applyIolGoldPreset = () => {
    setComisionPct(String(DEFAULT_INVESTMENT_SETTINGS.comision_broker_pct));
    setDerechosPct(String(DEFAULT_INVESTMENT_SETTINGS.derechos_mercado_pct));
    setIvaPct(String(DEFAULT_INVESTMENT_SETTINGS.iva_comisiones_pct));
  };

  const inputClass =
    "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm text-[#111318] outline-none transition focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]";

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* VALUACIÓN Y MONEDA */}
        <Card>
          <CardHeader>
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Valuación y dólar de referencia
            </h3>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Elegí cómo valuar tus CEDEARs y activos locales en dólares.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Dólar de referencia principal
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      id: "MEP" as const,
                      title: "Dólar MEP",
                      desc: "Por defecto en Argentina (especie D y dólar local).",
                    },
                    {
                      id: "CCL" as const,
                      title: "Dólar CCL",
                      desc: "Sigue el dólar cable / especie C de los CEDEARs.",
                    },
                  ] as const
                ).map((opt) => {
                  const active = dolarRef === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDolarRef(opt.id)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition",
                        active
                          ? "border-indigo-500 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-950/40"
                          : "border-[#e2dfd6] bg-[#faf9f6] hover:bg-white dark:border-[#2a3446] dark:bg-[#171d29]"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {opt.title}
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        {opt.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Moneda principal al abrir Inversiones
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["USD", "ARS"] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setMonedaDisplay(cur)}
                    className={cn(
                      "rounded-xl border py-2 text-xs font-semibold transition",
                      monedaDisplay === cur
                        ? "border-[#111318] bg-[#111318] text-white dark:border-[#eceae3] dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]"
                    )}
                  >
                    {cur === "USD" ? "Dólares (U$S)" : "Pesos ($)"}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* COMISIONES DEL BROKER */}
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Esquema de comisiones
              </h3>
              <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
                Se usa para sugerir gastos en cargas y para calcular tu PPC real.
              </p>
            </div>
            <button
              type="button"
              onClick={applyIolGoldPreset}
              className="shrink-0 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 transition hover:bg-white dark:border-[#2a3446] dark:bg-[#171d29] dark:text-indigo-400"
            >
              Preset IOL Gold
            </button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Comisión (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="20"
                  step="0.01"
                  value={comisionPct}
                  onChange={(e) => setComisionPct(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Derechos (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="10"
                  step="0.01"
                  value={derechosPct}
                  onChange={(e) => setDerechosPct(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  IVA (%)
                </label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="0.1"
                  value={ivaPct}
                  onChange={(e) => setIvaPct(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3.5 py-2.5 text-xs dark:border-[#2a3446] dark:bg-[#171d29]">
              <span className="text-[#49505b] dark:text-[#9ca3af]">
                Costo total efectivo por operación
              </span>
              <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                {effectiveFeePreview.effectiveRatePct.toFixed(4)}%
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Guardar preferencias
              </button>
            </div>
          </CardContent>
        </Card>
      </form>

      {/* ALERTAS INTELIGENTES DE OPORTUNIDADES EN TELEGRAM */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              <Bell className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Alertas de Inversión en Telegram
            </h3>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Se evalúan automáticamente cada día junto al cron diario (con deduplicación anti-spam).
            </p>
          </div>
          <button
            type="button"
            disabled={checkingAlerts}
            onClick={() => void handleCheckAlertsNow()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200"
          >
            {checkingAlerts ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Bell className="h-3.5 w-3.5" />
            )}
            Chequear alertas ahora
          </button>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-4 py-3 text-xs dark:border-[#242e40] dark:bg-[#171d29]">
            <div>
              <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                Enviar alertas de zonas de compra y Fair Value por Telegram
              </span>
              <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                Notifica ingresos a T1–T5 en tu watchlist de Destacados o cruces de Margen de Seguridad (recordá presionar &ldquo;Guardar preferencias&rdquo;).
              </span>
            </div>
            <input
              type="checkbox"
              checked={telegramAlertsEnabled}
              onChange={(e) => setTelegramAlertsEnabled(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>
          {alertCheckMsg && (
            <p className="rounded-xl border border-[#e2dfd6] bg-white px-3.5 py-2 text-xs text-[#49505b] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#d1d5db]">
              {alertCheckMsg}
            </p>
          )}
        </CardContent>
      </Card>

      {/* RATIOS OFICIALES DE CEDEARS (BYMA + CAJA DE VALORES) */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              <RefreshCw className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Ratios oficiales de CEDEARs (BYMA / Caja de Valores)
            </h3>
            <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Se sincroniza automáticamente todos los lunes en el cron semanal (fuente oficial gratuita, sin API keys). También podés actualizarlo manualmente.
            </p>
          </div>
          <button
            type="button"
            disabled={cedearRatiosSyncing}
            onClick={() => void syncCedearRatios(true)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200"
          >
            {cedearRatiosSyncing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Actualizar ratios ahora
          </button>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-4 py-3 dark:border-[#242e40] dark:bg-[#171d29]">
            {cedearRatiosSnapshot ? (
              <>
                <div>
                  <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {cedearRatiosSnapshot.totalTickers} CEDEARs sincronizados
                  </span>
                  <span className="ml-2 text-[#747b88] dark:text-[#9ca3af]">
                    (
                    {cedearRatiosSnapshot.sources
                      .map((s) => (s === "BYMA_PDF" ? "BYMA" : "Caja de Valores"))
                      .join(" + ")}
                    )
                  </span>
                </div>
                <span className="font-mono-num text-[11px] text-[#5e6573] dark:text-[#9ca3af]">
                  Última actualización:{" "}
                  {new Date(cedearRatiosSnapshot.updatedAt).toLocaleString(
                    "es-AR",
                    {
                      dateStyle: "short",
                      timeStyle: "short",
                    }
                  )}
                </span>
              </>
            ) : (
              <span className="text-[#747b88] dark:text-[#9ca3af]">
                Todavía no hay una sincronización guardada. Tocá &ldquo;Actualizar ratios ahora&rdquo; para descargar el listado oficial vigente.
              </span>
            )}
          </div>

          {ratioMismatches.length > 0 && (
            <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-3.5 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <div>
                  <p className="font-bold">
                    Diferencias detectadas en tus activos ({ratioMismatches.length})
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-amber-900/90 dark:text-amber-200/90">
                    Si ya tenías posición antes de un cambio de ratio (split), recordá cargar también el movimiento de Split en tus operaciones para ajustar tus nominales.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-amber-200/70 rounded-lg border border-amber-200 bg-white/80 dark:divide-amber-900/50 dark:border-amber-900/60 dark:bg-[#11161f]/80">
                {ratioMismatches.map((m) => {
                  const isApplying = applyingRatioAssetId === m.assetId;
                  return (
                    <div
                      key={m.assetId}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {m.ticker}
                        </span>
                        <span className="ml-2 text-[11px] text-[#5e6573] dark:text-[#9ca3af]">
                          Actual:{" "}
                          <strong className="font-mono-num">
                            {formatCedearRatioLabel(m.currentRatio)}
                          </strong>{" "}
                          → Oficial:{" "}
                          <strong className="font-mono-num text-amber-800 dark:text-amber-300">
                            {m.officialLabel}
                          </strong>
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isApplying}
                        onClick={() =>
                          void handleApplyOfficialRatio(
                            m.assetId,
                            m.officialRatio,
                            m.officialLabel
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-amber-500 disabled:opacity-60"
                      >
                        {isApplying && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        Aplicar {m.officialLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* GESTIÓN DE ACTIVOS */}
      <Card>
        <CardHeader>
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Activos registrados ({assets.length})
          </h3>
          <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
            Revisá ratios CEDEAR, divisores cada 100 VN o precios manuales.
          </p>
        </CardHeader>
        <CardContent className="divide-y divide-[#e2dfd6] p-0 dark:divide-[#1f2735]">
          {assets.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#747b88] dark:text-[#9ca3af]">
              Todavía no creaste activos. Se agregan automáticamente cuando
              cargás tu primera operación.
            </p>
          ) : (
            assets.map((asset) => {
              const meta = ASSET_CLASS_META[asset.asset_class];
              const hasManual = Boolean(
                asset.precio_manual_ars || asset.precio_manual_usd
              );
              const isConfirming = confirmDeleteAssetId === asset.id;
              const officialRatio =
                asset.asset_class === "CEDEAR" || asset.asset_class === "ETF"
                  ? cedearRatiosMap[asset.ticker.toUpperCase()]
                  : undefined;
              const hasRatioMismatch = Boolean(
                officialRatio &&
                  officialRatio > 0 &&
                  (asset.ratio_cedear === null ||
                    asset.ratio_cedear === undefined ||
                    Math.abs(asset.ratio_cedear - officialRatio) > 0.001)
              );

              return (
                <div
                  key={asset.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {asset.ticker}
                      </span>
                      <Badge
                        className={cn("px-2 py-0 text-[10px]", meta.badgeClass)}
                      >
                        {meta.shortLabel}
                      </Badge>
                      {asset.ratio_cedear && (
                        <span className="font-mono-num text-[11px] text-[#747b88]">
                          Ratio {asset.ratio_cedear}:1
                        </span>
                      )}
                      {hasRatioMismatch && officialRatio && (
                        <Badge variant="warning" className="px-2 py-0 text-[10px]">
                          Oficial{" "}
                          {formatCedearRatioLabel(
                            officialRatio,
                            cedearRatiosSnapshot?.rawLabels?.[
                              asset.ticker.toUpperCase()
                            ]
                          )}
                        </Badge>
                      )}
                      {asset.quote_unit_divisor > 1 && (
                        <span className="font-mono-num text-[11px] text-[#747b88]">
                          c/{asset.quote_unit_divisor} VN
                        </span>
                      )}
                      {hasManual && (
                        <Badge variant="warning" className="px-2 py-0 text-[10px]">
                          Precio manual
                        </Badge>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {asset.nombre}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {hasManual && (
                      <button
                        type="button"
                        onClick={() =>
                          updateManualPrice({
                            assetId: asset.id,
                            precio_manual_ars: null,
                            precio_manual_usd: null,
                          })
                        }
                        title="Volver a cotización automática"
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1 text-[11px] font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]"
                      >
                        <RotateCcw className="h-3 w-3" /> Auto
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedAssetId(asset.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                    >
                      <Sliders className="h-3 w-3" /> Editar
                    </button>

                    {isConfirming ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteAsset(asset.id);
                          setConfirmDeleteAssetId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Confirmar borrado
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAssetId(asset.id)}
                        title="Eliminar activo y operaciones"
                        className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
