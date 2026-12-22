"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Coins,
  Pencil,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { Badge, Modal } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import { ASSET_CLASS_META } from "@/lib/investments/catalog";
import {
  getTransactionAmounts,
  resolveAssetValuationPrice,
} from "@/lib/investments/portfolio-engine";
import { cn, formatDateDisplay, formatMoney } from "@/lib/utils";
import type { InvestmentTransaction } from "@/types/investments";

const SOURCE_LABELS: Record<string, string> = {
  DATA912: "data912",
  YAHOO: "Yahoo",
  BINANCE: "Binance",
  COINGECKO: "CoinGecko",
  ARGENTINA_DATOS: "CAFCI",
  SYNTHETIC: "Sintético CCL",
  MANUAL: "Manual",
};

const TX_TYPE_BADGE: Record<
  InvestmentTransaction["tipo"],
  { label: string; variant: "success" | "danger" | "info" | "indigo" }
> = {
  COMPRA: { label: "Compra", variant: "success" },
  VENTA: { label: "Venta", variant: "danger" },
  DIVIDENDO: { label: "Dividendo", variant: "info" },
  SPLIT: { label: "Split", variant: "indigo" },
};

export function AssetDetailModal() {
  const {
    assets,
    transactions,
    quotes,
    settings,
    latestRatesMap,
    portfolioSummary,
    displayCurrency,
    selectedAssetId,
    setSelectedAssetId,
    openOperationModal,
    upsertAsset,
    updateAssetFixedIncomeMeta,
    updateManualPrice,
    deleteTransaction,
  } = useInvestments();

  const [configOpen, setConfigOpen] = useState(false);
  const [confirmDeleteTxId, setConfirmDeleteTxId] = useState<string | null>(
    null
  );

  // Campos de edición rápida del activo
  const [ratioStr, setRatioStr] = useState("");
  const [divisorStr, setDivisorStr] = useState("1");
  const [tickerUsdStr, setTickerUsdStr] = useState("");
  const [tickerUsaStr, setTickerUsaStr] = useState("");
  const [fciSlugStr, setFciSlugStr] = useState("");
  const [manualPriceStr, setManualPriceStr] = useState("");
  const [fiMaturity, setFiMaturity] = useState("2030-12-31");
  const [fiCouponPct, setFiCouponPct] = useState("8");
  const [fiFreq, setFiFreq] = useState<
    "MENSUAL" | "TRIMESTRAL" | "SEMESTRAL" | "ANUAL" | "BULLET"
  >("SEMESTRAL");
  const [fiAmortType, setFiAmortType] = useState<"BULLET" | "ESCALONADA">("BULLET");
  const [fiCurrency, setFiCurrency] = useState<"USD" | "ARS">("USD");
  const [savingConfig, setSavingConfig] = useState(false);

  const asset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? null,
    [assets, selectedAssetId]
  );

  const position = useMemo(() => {
    if (!asset) return null;
    const found =
      portfolioSummary.positions.find((p) => p.asset.id === asset.id) ??
      portfolioSummary.closedPositions.find((p) => p.asset.id === asset.id);
    if (found) return found;

    const quote = quotes[asset.id] ?? null;
    const divisor = asset.quote_unit_divisor || 1;
    const valuation = resolveAssetValuationPrice({
      asset,
      quote,
      ratesMap: latestRatesMap,
      referenceDollar: settings.dolar_referencia,
    });

    return {
      asset,
      cantidad: 0,
      quoteUnitDivisor: divisor,
      ppcArs: 0,
      ppcUsd: 0,
      ppcCotizacionArs: 0,
      ppcCotizacionUsd: 0,
      costoTotalArs: 0,
      costoTotalUsd: 0,
      precioActualArs: valuation.precioActualArs,
      precioActualUsd: valuation.precioActualUsd,
      precioCotizacionActualArs: valuation.precioCotizacionActualArs,
      precioCotizacionActualUsd: valuation.precioCotizacionActualUsd,
      quoteSource: valuation.quoteSource,
      quoteChangePct: valuation.quoteChangePct,
      quoteUpdatedAt: valuation.quoteUpdatedAt,
      hasLiveOrManualPrice: valuation.hasLiveOrManualPrice,
      valuacionArs: 0,
      valuacionUsd: 0,
      gananciaNoRealizadaArs: 0,
      gananciaNoRealizadaUsd: 0,
      gananciaNoRealizadaPct: 0,
      gananciaRealizadaArs: 0,
      gananciaRealizadaUsd: 0,
      dividendosNetosArs: 0,
      dividendosNetosUsd: 0,
      retornoTotalArs: 0,
      retornoTotalUsd: 0,
      retornoTotalPct: 0,
      pesoPct: 0,
      operationsCount: 0,
      lastOperationDate: null,
    };
  }, [
    asset,
    portfolioSummary,
    quotes,
    latestRatesMap,
    settings.dolar_referencia,
  ]);

  const assetTransactions = useMemo(() => {
    if (!asset) return [];
    return transactions
      .filter((t) => t.asset_id === asset.id)
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [asset, transactions]);

  useEffect(() => {
    if (!asset) return;
    setConfigOpen(false);
    setConfirmDeleteTxId(null);
    setRatioStr(asset.ratio_cedear ? String(asset.ratio_cedear) : "");
    setDivisorStr(String(asset.quote_unit_divisor || 1));
    setTickerUsdStr(asset.ticker_usd ?? "");
    setTickerUsaStr(asset.ticker_usa ?? "");
    setFciSlugStr(asset.fci_slug ?? "");
    if (asset.fixed_income_meta) {
      setFiMaturity(asset.fixed_income_meta.fechaVencimiento);
      setFiCouponPct(String(asset.fixed_income_meta.cuponAnualPct));
      setFiFreq(asset.fixed_income_meta.frecuenciaCupon);
      setFiAmortType(asset.fixed_income_meta.tipoAmortizacion);
      setFiCurrency(asset.fixed_income_meta.monedaPago);
    } else {
      setFiMaturity("2030-12-31");
      setFiCouponPct("8");
      setFiFreq("SEMESTRAL");
      setFiAmortType("BULLET");
      setFiCurrency("USD");
    }
    if (asset.moneda_cotizacion === "USD") {
      setManualPriceStr(
        asset.precio_manual_usd ? String(asset.precio_manual_usd) : ""
      );
    } else {
      setManualPriceStr(
        asset.precio_manual_ars ? String(asset.precio_manual_ars) : ""
      );
    }
  }, [asset]);

  if (!asset || !position) return null;

  const meta = ASSET_CLASS_META[asset.asset_class];
  const quote = quotes[asset.id] ?? null;
  const isUsdDisplay = displayCurrency === "USD";
  const divisor = position.quoteUnitDivisor;

  const handleSaveAssetConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      const ratioNum = Number(ratioStr.replace(",", "."));
      const divisorNum = Number(divisorStr.replace(",", "."));
      const manualNum = Number(manualPriceStr.replace(",", "."));

      await upsertAsset({
        id: asset.id,
        ticker: asset.ticker,
        nombre: asset.nombre,
        asset_class: asset.asset_class,
        valuation_profile: asset.valuation_profile,
        moneda_cotizacion: asset.moneda_cotizacion,
        ratio_cedear: ratioNum > 0 ? ratioNum : null,
        quote_unit_divisor: divisorNum > 0 ? divisorNum : 1,
        ticker_usd: tickerUsdStr.trim().toUpperCase() || null,
        ticker_usa: tickerUsaStr.trim().toUpperCase() || null,
        fci_slug: fciSlugStr.trim() || null,
        sector: asset.sector,
        en_watchlist: asset.en_watchlist,
        precio_manual_ars:
          asset.moneda_cotizacion === "ARS" && manualNum > 0 ? manualNum : null,
        precio_manual_usd:
          asset.moneda_cotizacion === "USD" && manualNum > 0 ? manualNum : null,
        ...(asset.asset_class === "BONO" || asset.asset_class === "ON"
          ? {
              fixed_income_meta: {
                fechaVencimiento: fiMaturity,
                cuponAnualPct: Math.max(0, Number(fiCouponPct.replace(",", ".")) || 0),
                frecuenciaCupon: fiFreq,
                tipoAmortizacion: fiAmortType,
                monedaPago: fiCurrency,
              },
            }
          : {}),
      });
      setConfigOpen(false);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetAutoPrice = async () => {
    setManualPriceStr("");
    await updateManualPrice({
      assetId: asset.id,
      precio_manual_ars: null,
      precio_manual_usd: null,
    });
  };

  const inputClass =
    "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 text-xs text-[#111318] outline-none focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]";

  return (
    <Modal
      open={Boolean(selectedAssetId)}
      onClose={() => setSelectedAssetId(null)}
      title={`${asset.ticker} · ${asset.nombre}`}
      subtitle={`${meta.label}${divisor > 1 ? ` · Cotiza cada ${divisor} VN` : ""}${asset.ratio_cedear ? ` · Ratio ${asset.ratio_cedear}:1` : ""}`}
      maxWidthClass="sm:max-w-2xl"
    >
      <div className="space-y-5">
        {/* Métricas de la posición */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <p className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Tenencia
            </p>
            <p className="font-mono-num mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              {position.cantidad.toLocaleString("es-AR", {
                maximumFractionDigits: 6,
              })}{" "}
              <span className="text-xs font-normal text-[#747b88]">
                {meta.unitLabel}
              </span>
            </p>
            <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Peso: {position.pesoPct.toFixed(1)}%
            </p>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <p className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              PPC {divisor > 1 ? `(c/${divisor} VN)` : ""}
            </p>
            <p className="font-mono-num mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(
                isUsdDisplay
                  ? position.ppcCotizacionUsd
                  : position.ppcCotizacionArs,
                displayCurrency
              )}
            </p>
            <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              {formatMoney(
                isUsdDisplay
                  ? position.ppcCotizacionArs
                  : position.ppcCotizacionUsd,
                isUsdDisplay ? "ARS" : "USD"
              )}
            </p>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="flex items-center justify-between gap-1">
              <p className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                Precio hoy
              </p>
              {position.quoteSource && (
                <span className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#49505b] dark:bg-[#11161f] dark:text-[#9ca3af]">
                  {SOURCE_LABELS[position.quoteSource] ?? position.quoteSource}
                </span>
              )}
            </div>
            <p className="font-mono-num mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              {position.hasLiveOrManualPrice
                ? formatMoney(
                    isUsdDisplay
                      ? position.precioCotizacionActualUsd
                      : position.precioCotizacionActualArs,
                    displayCurrency
                  )
                : "Sin cotización"}
            </p>
            {quote && (quote.bid || quote.ask) && (
              <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                Puntas: {quote.bid ? formatMoney(quote.bid, quote.currency) : "-"} /{" "}
                {quote.ask ? formatMoney(quote.ask, quote.currency) : "-"}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <p className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Valuación actual
            </p>
            <p className="font-mono-num mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(
                isUsdDisplay ? position.valuacionUsd : position.valuacionArs,
                displayCurrency
              )}
            </p>
            <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Costo:{" "}
              {formatMoney(
                isUsdDisplay ? position.costoTotalUsd : position.costoTotalArs,
                displayCurrency
              )}
            </p>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <p className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Resultado no realizado
            </p>
            <p
              className={cn(
                "font-mono-num mt-0.5 text-sm font-bold",
                position.gananciaNoRealizadaUsd >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-700 dark:text-rose-400"
              )}
            >
              {position.gananciaNoRealizadaUsd >= 0 ? "+" : ""}
              {formatMoney(
                isUsdDisplay
                  ? position.gananciaNoRealizadaUsd
                  : position.gananciaNoRealizadaArs,
                displayCurrency
              )}
            </p>
            <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              {position.gananciaNoRealizadaPct >= 0 ? "+" : ""}
              {position.gananciaNoRealizadaPct.toFixed(2)}%
            </p>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <p className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
              Realizado + Dividendos
            </p>
            <p className="font-mono-num mt-0.5 text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(
                isUsdDisplay
                  ? position.gananciaRealizadaUsd + position.dividendosNetosUsd
                  : position.gananciaRealizadaArs + position.dividendosNetosArs,
                displayCurrency
              )}
            </p>
            <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Div:{" "}
              {formatMoney(
                isUsdDisplay
                  ? position.dividendosNetosUsd
                  : position.dividendosNetosArs,
                displayCurrency
              )}
            </p>
          </div>
        </div>

        {/* Acciones rápidas */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedAssetId(null);
                openOperationModal({ assetId: asset.id, tipo: "COMPRA" });
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-[#111318] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <ArrowDownLeft className="h-3.5 w-3.5" /> Comprar
            </button>
            {position.cantidad > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSelectedAssetId(null);
                  openOperationModal({ assetId: asset.id, tipo: "VENTA" });
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 text-xs font-semibold text-[#111318] transition hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <ArrowUpRight className="h-3.5 w-3.5" /> Vender
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedAssetId(null);
                openOperationModal({ assetId: asset.id, tipo: "DIVIDENDO" });
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 text-xs font-semibold text-[#111318] transition hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <Coins className="h-3.5 w-3.5" /> Dividendo
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedAssetId(null);
                openOperationModal({ assetId: asset.id, tipo: "SPLIT" });
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 text-xs font-semibold text-[#111318] transition hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <Scissors className="h-3.5 w-3.5" /> Split
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfigOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#49505b] transition hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Configurar / Precio manual
          </button>
        </div>

        {/* Panel colapsable de configuración y precio manual */}
        {configOpen && (
          <form
            onSubmit={handleSaveAssetConfig}
            className="space-y-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#2a3446] dark:bg-[#171d29]/60"
          >
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                  Precio manual ({asset.moneda_cotizacion})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Dejar vacío = automático"
                  value={manualPriceStr}
                  onChange={(e) => setManualPriceStr(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                  Divisor cotización (VN)
                </label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={divisorStr}
                  onChange={(e) => setDivisorStr(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                  Ratio CEDEAR
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={ratioStr}
                  onChange={(e) => setRatioStr(e.target.value)}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>

            {asset.asset_class === "FCI" ? (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                  Nombre CAFCI (para matching automático en ArgentinaDatos)
                </label>
                <input
                  type="text"
                  value={fciSlugStr}
                  onChange={(e) => setFciSlugStr(e.target.value)}
                  className={inputClass}
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Ticker Especie D
                  </label>
                  <input
                    type="text"
                    value={tickerUsdStr}
                    onChange={(e) =>
                      setTickerUsdStr(e.target.value.toUpperCase())
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Ticker USA
                  </label>
                  <input
                    type="text"
                    value={tickerUsaStr}
                    onChange={(e) =>
                      setTickerUsaStr(e.target.value.toUpperCase())
                    }
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              </div>
            )}

            {(asset.asset_class === "BONO" || asset.asset_class === "ON") && (
              <div className="space-y-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#242e40] dark:bg-[#171d29]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-[#111318] dark:text-[#f3f4f6]">
                    Cronograma de Renta Fija (Custom)
                  </span>
                  {asset.fixed_income_meta && (
                    <button
                      type="button"
                      onClick={() => void updateAssetFixedIncomeMeta(asset.id, null)}
                      className="text-[10px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Usar preset oficial
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-[#5e6573]">
                      Vencimiento
                    </label>
                    <input
                      type="date"
                      value={fiMaturity}
                      onChange={(e) => setFiMaturity(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-[#5e6573]">
                      Cupón Anual (%)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={fiCouponPct}
                      onChange={(e) => setFiCouponPct(e.target.value)}
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-[#5e6573]">
                      Frecuencia Cupón
                    </label>
                    <select
                      value={fiFreq}
                      onChange={(e) =>
                        setFiFreq(
                          e.target.value as
                            | "MENSUAL"
                            | "TRIMESTRAL"
                            | "SEMESTRAL"
                            | "ANUAL"
                            | "BULLET"
                        )
                      }
                      className={inputClass}
                    >
                      <option value="MENSUAL">Mensual</option>
                      <option value="TRIMESTRAL">Trimestral</option>
                      <option value="SEMESTRAL">Semestral</option>
                      <option value="ANUAL">Anual</option>
                      <option value="BULLET">Al vencimiento (Bullet)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold text-[#5e6573]">
                      Amortización / Moneda
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={fiAmortType}
                        onChange={(e) =>
                          setFiAmortType(e.target.value as "BULLET" | "ESCALONADA")
                        }
                        className={inputClass}
                      >
                        <option value="BULLET">Bullet</option>
                        <option value="ESCALONADA">Escalonada</option>
                      </select>
                      <select
                        value={fiCurrency}
                        onChange={(e) =>
                          setFiCurrency(e.target.value as "USD" | "ARS")
                        }
                        className={`${inputClass} w-20`}
                      >
                        <option value="USD">USD</option>
                        <option value="ARS">ARS</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {(asset.precio_manual_ars || asset.precio_manual_usd) && (
                <button
                  type="button"
                  onClick={handleResetAutoPrice}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Volver a precio
                  automático
                </button>
              )}
              <button
                type="submit"
                disabled={savingConfig}
                className="ml-auto rounded-xl bg-[#111318] px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-indigo-500"
              >
                {savingConfig ? "Guardando..." : "Guardar ajustes"}
              </button>
            </div>
          </form>
        )}

        {/* Historial de operaciones del activo */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold text-[#49505b] dark:text-[#d1d5db]">
            Operaciones registradas ({assetTransactions.length})
          </h4>
          <div className="max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
            {assetTransactions.map((tx) => {
              const badge = TX_TYPE_BADGE[tx.tipo];
              const amounts = getTransactionAmounts(tx, divisor);
              const isConfirmingDelete = confirmDeleteTxId === tx.id;

              return (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#1f2735] dark:bg-[#171d29]/50"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={badge.variant} className="px-2 py-0 text-[10px]">
                        {badge.label}
                      </Badge>
                      <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                        {formatDateDisplay(tx.fecha)}
                      </span>
                      {tx.tipo === "SPLIT" ? (
                        <span className="font-mono-num text-[#49505b] dark:text-[#9ca3af]">
                          Factor {tx.split_factor}x
                        </span>
                      ) : (
                        <span className="font-mono-num text-[#49505b] dark:text-[#9ca3af]">
                          {tx.cantidad > 0
                            ? `${tx.cantidad.toLocaleString("es-AR")} × ${formatMoney(tx.precio_unitario, tx.moneda)}`
                            : formatMoney(tx.precio_unitario, tx.moneda)}
                        </span>
                      )}
                    </div>
                    {tx.notas && (
                      <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        {tx.notas}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {tx.tipo !== "SPLIT" && (
                      <div className="text-right">
                        <p className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(
                            tx.tipo === "COMPRA"
                              ? amounts.brutoUsd + amounts.gastosUsd
                              : Math.max(0, amounts.brutoUsd - amounts.gastosUsd),
                            "USD"
                          )}
                        </p>
                        <p className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          TC {tx.fx_rate_tipo} ${tx.fx_rate_snapshot.toLocaleString("es-AR")}
                        </p>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAssetId(null);
                        openOperationModal({ editingTransaction: tx });
                      }}
                      title="Editar operación"
                      className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#f5f4f0] hover:text-[#111318] dark:hover:bg-[#11161f] dark:hover:text-[#f3f4f6]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>

                    {isConfirmingDelete ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteTransaction(tx.id);
                          setConfirmDeleteTxId(null);
                        }}
                        className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-rose-700"
                      >
                        Confirmar
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteTxId(tx.id)}
                        title="Eliminar operación"
                        className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Modal>
  );
}
