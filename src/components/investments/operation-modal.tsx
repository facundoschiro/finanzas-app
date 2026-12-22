"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calculator,
  Check,
  Loader2,
  Plus,
  Search,
  Sparkles,
} from "lucide-react";
import { Badge, DateInput, Modal } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import {
  ASSET_CLASS_META,
  ASSET_CLASS_ORDER,
  calculateEstimatedBrokerFee,
  POPULAR_ASSETS_CATALOG,
} from "@/lib/investments/catalog";
import { previewTransactionImpact } from "@/lib/investments/portfolio-engine";
import { cn, formatMoney, getTodayIso } from "@/lib/utils";
import type { Currency } from "@/types/finance";
import type {
  CatalogAssetSeed,
  InvestmentAsset,
  InvestmentAssetClass,
  InvestmentFxType,
  InvestmentTransactionType,
  MarketQuote,
  ValuationProfile,
} from "@/types/investments";

const QUOTE_SOURCE_LABELS: Record<string, string> = {
  DATA912: "data912",
  YAHOO: "Yahoo",
  BINANCE: "Binance",
  COINGECKO: "CoinGecko",
  ARGENTINA_DATOS: "CAFCI",
  SYNTHETIC: "Sintético",
  MANUAL: "Manual",
};

function pickSuggestedPriceForCurrency(
  quote: MarketQuote | null,
  moneda: Currency,
  fxRate: number
): number | null {
  if (!quote || quote.price <= 0) return null;
  if (moneda === quote.currency) {
    return quote.price;
  }
  if (moneda === "USD") {
    if (quote.priceUsd && quote.priceUsd > 0) return quote.priceUsd;
    return fxRate > 0 ? Number((quote.price / fxRate).toFixed(4)) : null;
  }
  return fxRate > 0 ? Number((quote.price * fxRate).toFixed(2)) : null;
}

const TX_TYPE_TABS: Array<{ id: InvestmentTransactionType; label: string }> = [
  { id: "COMPRA", label: "Compra" },
  { id: "VENTA", label: "Venta" },
  { id: "DIVIDENDO", label: "Dividendo" },
  { id: "SPLIT", label: "Split" },
];

type SelectedAssetChoice =
  | { kind: "existing"; asset: InvestmentAsset }
  | { kind: "catalog"; seed: CatalogAssetSeed }
  | { kind: "custom" };

function parseNum(input: string): number {
  const normalized = input.replace(",", ".").trim();
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
}

export function OperationModal() {
  const {
    assets,
    transactions,
    quotes,
    settings,
    latestRatesMap,
    cedearRatiosMap,
    operationModalOpen,
    operationPreset,
    closeOperationModal,
    createTransaction,
    updateTransaction,
  } = useInvestments();

  const editingTx = operationPreset?.editingTransaction ?? null;

  const [tipo, setTipo] = useState<InvestmentTransactionType>("COMPRA");
  const [searchQuery, setSearchQuery] = useState("");
  const [choice, setChoice] = useState<SelectedAssetChoice | null>(null);

  // Campos para activo personalizado
  const [customTicker, setCustomTicker] = useState("");
  const [customNombre, setCustomNombre] = useState("");
  const [customClass, setCustomClass] =
    useState<InvestmentAssetClass>("CEDEAR");
  const [customValuationProfile, setCustomValuationProfile] =
    useState<ValuationProfile>("OPERATIVA");
  const [customCurrency, setCustomCurrency] = useState<Currency>("ARS");
  const [customRatio, setCustomRatio] = useState("");
  const [customDivisor, setCustomDivisor] = useState("1");
  const [customTickerUsd, setCustomTickerUsd] = useState("");
  const [customTickerUsa, setCustomTickerUsa] = useState("");
  const [customFciSlug, setCustomFciSlug] = useState("");

  // Campos de operación
  const [fecha, setFecha] = useState(getTodayIso());
  const [cantidad, setCantidad] = useState("");
  const [precio, setPrecio] = useState("");
  const [priceManualTouched, setPriceManualTouched] = useState(false);
  const [activeQuote, setActiveQuote] = useState<MarketQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [moneda, setMoneda] = useState<Currency>("ARS");
  const [fxTipo, setFxTipo] = useState<InvestmentFxType>("MEP");
  const [fxRate, setFxRate] = useState("");
  const [fxManualTouched, setFxManualTouched] = useState(false);
  const [fxLoading, setFxLoading] = useState(false);
  const [comision, setComision] = useState("0");
  const [impuestos, setImpuestos] = useState("0");
  const [feesAutoEnabled, setFeesAutoEnabled] = useState(true);
  const [splitFactor, setSplitFactor] = useState("2");
  const [broker, setBroker] = useState("IOL");
  const [notas, setNotas] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inicializar estado cuando abre el modal
  useEffect(() => {
    if (!operationModalOpen) return;
    setErrorMsg(null);
    setSubmitting(false);

    if (editingTx) {
      const existingAsset = assets.find((a) => a.id === editingTx.asset_id);
      setTipo(editingTx.tipo);
      setChoice(
        existingAsset ? { kind: "existing", asset: existingAsset } : null
      );
      setSearchQuery(existingAsset ? existingAsset.ticker : "");
      setFecha(editingTx.fecha);
      setCantidad(editingTx.cantidad > 0 ? String(editingTx.cantidad) : "");
      setPrecio(
        editingTx.precio_unitario > 0 ? String(editingTx.precio_unitario) : ""
      );
      setPriceManualTouched(true);
      setActiveQuote(null);
      setMoneda(editingTx.moneda);
      setFxTipo(editingTx.fx_rate_tipo);
      setFxRate(String(editingTx.fx_rate_snapshot));
      setFxManualTouched(true);
      setComision(String(editingTx.comision));
      setImpuestos(String(editingTx.impuestos));
      setFeesAutoEnabled(false);
      setSplitFactor(
        editingTx.split_factor ? String(editingTx.split_factor) : "2"
      );
      setBroker(editingTx.broker ?? "IOL");
      setNotas(editingTx.notas ?? "");
      return;
    }

    const presetTipo = operationPreset?.tipo ?? "COMPRA";
    setTipo(presetTipo);
    setFecha(
      operationPreset?.fecha && /^\d{4}-\d{2}-\d{2}$/.test(operationPreset.fecha)
        ? operationPreset.fecha
        : getTodayIso()
    );
    setCantidad(
      typeof operationPreset?.cantidad === "number" && operationPreset.cantidad > 0
        ? String(operationPreset.cantidad)
        : ""
    );
    const hasPresetPrecio =
      typeof operationPreset?.precio_unitario === "number" &&
      operationPreset.precio_unitario > 0;
    setPrecio(hasPresetPrecio ? String(operationPreset.precio_unitario) : "");
    setPriceManualTouched(hasPresetPrecio);
    setActiveQuote(null);
    setComision("0");
    setImpuestos("0");
    setFeesAutoEnabled(presetTipo === "COMPRA" || presetTipo === "VENTA");
    setSplitFactor("2");
    setBroker("IOL");
    setNotas(operationPreset?.notas ?? "");
    setFxManualTouched(false);

    if (operationPreset?.assetId) {
      const target = assets.find((a) => a.id === operationPreset.assetId);
      if (target) {
        setChoice({ kind: "existing", asset: target });
        setSearchQuery(target.ticker);
        const meta = ASSET_CLASS_META[target.asset_class];
        const defaultFxTipo =
          target.asset_class === "CRIPTO"
            ? "CRIPTO"
            : target.asset_class === "CEDEAR" || target.asset_class === "ETF"
              ? settings.dolar_referencia
              : meta.defaultFxType;
        setMoneda(operationPreset?.moneda ?? target.moneda_cotizacion);
        setFxTipo(defaultFxTipo);
        const rateKey =
          defaultFxTipo === "USD_DIRECTO" || defaultFxTipo === "MANUAL"
            ? settings.dolar_referencia
            : defaultFxTipo;
        setFxRate(String(latestRatesMap[rateKey] || latestRatesMap.CCL));
        return;
      }
    }

    if (operationPreset?.catalogTicker) {
      const needle = operationPreset.catalogTicker.trim().toUpperCase();
      const needleNoDash = needle.replace(/[-.]/g, "");
      const existing = assets.find((a) => {
        const t = a.ticker.toUpperCase();
        const u = a.ticker_usa?.toUpperCase() ?? "";
        return (
          t === needle ||
          u === needle ||
          (u.length > 0 && u.replace(/[-.]/g, "") === needleNoDash)
        );
      });
      if (existing) {
        setChoice({ kind: "existing", asset: existing });
        setSearchQuery(existing.ticker);
        const meta = ASSET_CLASS_META[existing.asset_class];
        const defaultFxTipo =
          existing.asset_class === "CRIPTO"
            ? "CRIPTO"
            : existing.asset_class === "CEDEAR" || existing.asset_class === "ETF"
              ? settings.dolar_referencia
              : meta.defaultFxType;
        setMoneda(operationPreset?.moneda ?? existing.moneda_cotizacion);
        setFxTipo(defaultFxTipo);
        const rateKey =
          defaultFxTipo === "USD_DIRECTO" || defaultFxTipo === "MANUAL"
            ? settings.dolar_referencia
            : defaultFxTipo;
        setFxRate(String(latestRatesMap[rateKey] || latestRatesMap.CCL));
        return;
      }

      const seed = POPULAR_ASSETS_CATALOG.find((s) => {
        const t = s.ticker.toUpperCase();
        const u = s.ticker_usa?.toUpperCase() ?? "";
        return (
          t === needle ||
          u === needle ||
          (u.length > 0 && u.replace(/[-.]/g, "") === needleNoDash)
        );
      });
      if (seed) {
        setChoice({ kind: "catalog", seed });
        setSearchQuery(seed.ticker);
        const meta = ASSET_CLASS_META[seed.asset_class];
        const defaultFxTipo =
          seed.asset_class === "CRIPTO"
            ? "CRIPTO"
            : seed.asset_class === "CEDEAR" || seed.asset_class === "ETF"
              ? settings.dolar_referencia
              : meta.defaultFxType;
        setMoneda(
          operationPreset?.moneda ?? seed.moneda_cotizacion ?? meta.defaultCurrency
        );
        setFxTipo(defaultFxTipo);
        const rateKey =
          defaultFxTipo === "USD_DIRECTO" || defaultFxTipo === "MANUAL"
            ? settings.dolar_referencia
            : defaultFxTipo;
        setFxRate(String(latestRatesMap[rateKey] || latestRatesMap.CCL));
        return;
      }
    }

    const presetClass = operationPreset?.assetClass;
    setChoice(null);
    setSearchQuery("");
    if (presetClass) {
      const meta = ASSET_CLASS_META[presetClass];
      setCustomClass(presetClass);
      setCustomDivisor(String(meta.defaultQuoteUnitDivisor));
      setCustomCurrency(meta.defaultCurrency);
      setCustomValuationProfile(meta.defaultValuationProfile);
      setMoneda(operationPreset?.moneda ?? meta.defaultCurrency);
      const nextFxTipo =
        presetClass === "CEDEAR" || presetClass === "ETF"
          ? settings.dolar_referencia
          : meta.defaultFxType;
      setFxTipo(nextFxTipo);
      const rateKey =
        nextFxTipo === "USD_DIRECTO" || nextFxTipo === "MANUAL"
          ? settings.dolar_referencia
          : nextFxTipo;
      setFxRate(String(latestRatesMap[rateKey] || latestRatesMap.CCL));
    } else {
      setMoneda(operationPreset?.moneda ?? "ARS");
      setFxTipo(settings.dolar_referencia);
      setFxRate(String(latestRatesMap[settings.dolar_referencia]));
    }
  }, [
    operationModalOpen,
    editingTx,
    operationPreset,
    assets,
    settings.dolar_referencia,
    latestRatesMap,
  ]);

  const activeAssetMeta = useMemo(() => {
    if (choice?.kind === "existing") {
      return {
        ticker: choice.asset.ticker,
        nombre: choice.asset.nombre,
        assetClass: choice.asset.asset_class,
        divisor: choice.asset.quote_unit_divisor || 1,
        existingId: choice.asset.id,
      };
    }
    if (choice?.kind === "catalog") {
      return {
        ticker: choice.seed.ticker,
        nombre: choice.seed.nombre,
        assetClass: choice.seed.asset_class,
        divisor:
          choice.seed.quote_unit_divisor ??
          ASSET_CLASS_META[choice.seed.asset_class].defaultQuoteUnitDivisor,
        existingId:
          assets.find((a) => a.ticker === choice.seed.ticker)?.id ?? null,
      };
    }
    if (choice?.kind === "custom") {
      return {
        ticker: customTicker.trim().toUpperCase() || "ACTIVO",
        nombre: customNombre.trim(),
        assetClass: customClass,
        divisor: Math.max(1, parseNum(customDivisor) || 1),
        existingId: null,
      };
    }
    return null;
  }, [choice, assets, customTicker, customNombre, customClass, customDivisor]);

  // Buscar TC histórico automáticamente cuando cambia la fecha o tipo de dólar
  useEffect(() => {
    if (!operationModalOpen || editingTx || fxManualTouched) return;
    if (fxTipo === "MANUAL") return;

    const queryType =
      fxTipo === "USD_DIRECTO" ? settings.dolar_referencia : fxTipo;
    const today = getTodayIso();
    if (fecha >= today) {
      setFxRate(String(latestRatesMap[queryType] || latestRatesMap.CCL));
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setFxLoading(true);
      try {
        const res = await fetch(
          `/api/investments/historical-fx?date=${encodeURIComponent(
            fecha
          )}&type=${encodeURIComponent(queryType)}`
        );
        if (!res.ok) return;
        const json = (await res.json()) as { rate?: number };
        if (!cancelled && json.rate && json.rate > 0) {
          setFxRate(String(Number(json.rate.toFixed(2))));
        }
      } catch {
        // Silencioso: conserva tasa actual
      } finally {
        if (!cancelled) setFxLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    operationModalOpen,
    editingTx,
    fecha,
    fxTipo,
    fxManualTouched,
    latestRatesMap,
    settings.dolar_referencia,
  ]);

  // Consultar cotización actual del activo elegido para autocompletar precio unitario
  useEffect(() => {
    if (!operationModalOpen || editingTx) {
      setQuoteLoading(false);
      return;
    }
    if (tipo !== "COMPRA" && tipo !== "VENTA") {
      setActiveQuote(null);
      setQuoteLoading(false);
      return;
    }
    if (!choice || choice.kind === "custom") {
      setActiveQuote(null);
      setQuoteLoading(false);
      return;
    }

    if (choice.kind === "existing") {
      const cachedQuote = quotes[choice.asset.id];
      if (cachedQuote && cachedQuote.price > 0) {
        setActiveQuote(cachedQuote);
        setQuoteLoading(false);
        return;
      }
    }

    const probeAsset: InvestmentAsset =
      choice.kind === "existing"
        ? choice.asset
        : {
            id: "__probe__",
            user_id: "",
            ticker: choice.seed.ticker,
            ticker_usd: choice.seed.ticker_usd ?? null,
            ticker_usa: choice.seed.ticker_usa ?? null,
            fci_slug: choice.seed.fci_slug ?? null,
            nombre: choice.seed.nombre,
            asset_class: choice.seed.asset_class,
            valuation_profile: choice.seed.valuation_profile,
            moneda_cotizacion: choice.seed.moneda_cotizacion,
            ratio_cedear:
              cedearRatiosMap[choice.seed.ticker.toUpperCase()] ??
              choice.seed.ratio_cedear ??
              null,
            quote_unit_divisor:
              choice.seed.quote_unit_divisor ??
              ASSET_CLASS_META[choice.seed.asset_class].defaultQuoteUnitDivisor,
            sector: choice.seed.sector ?? null,
            en_watchlist: false,
            precio_manual_ars: null,
            precio_manual_usd: null,
          };

    let cancelled = false;
    setQuoteLoading(true);
    (async () => {
      try {
        const res = await fetch("/api/investments/quotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ assets: [probeAsset], forceRefresh: false }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          quotes?: Record<string, MarketQuote>;
        };
        const resolved = json.quotes?.[probeAsset.id] ?? null;
        if (!cancelled) {
          setActiveQuote(resolved);
        }
      } catch {
        // Silencioso: el usuario puede cargar el precio manualmente
      } finally {
        if (!cancelled) setQuoteLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [operationModalOpen, editingTx, tipo, choice, quotes]);

  // Aplicar precio sugerido en vivo mientras el usuario no lo haya editado manualmente
  useEffect(() => {
    if (!operationModalOpen || editingTx || priceManualTouched) return;
    if (tipo !== "COMPRA" && tipo !== "VENTA") return;
    if (!activeQuote) return;

    const safeFx = Math.max(0.01, parseNum(fxRate) || latestRatesMap.CCL || 1);
    const suggested = pickSuggestedPriceForCurrency(activeQuote, moneda, safeFx);
    if (suggested !== null && suggested > 0) {
      setPrecio(String(suggested));
    }
  }, [
    operationModalOpen,
    editingTx,
    priceManualTouched,
    tipo,
    activeQuote,
    moneda,
    fxRate,
    latestRatesMap.CCL,
  ]);

  // Autocalcular comisiones cuando está activado el modo auto
  useEffect(() => {
    if (!feesAutoEnabled) return;
    if (tipo !== "COMPRA" && tipo !== "VENTA") {
      setComision("0");
      setImpuestos("0");
      return;
    }

    const qty = parseNum(cantidad);
    const price = parseNum(precio);
    const divisor = activeAssetMeta?.divisor ?? 1;
    const bruto = qty * (price / divisor);
    if (bruto <= 0) {
      setComision("0");
      setImpuestos("0");
      return;
    }

    const calc = calculateEstimatedBrokerFee(
      bruto,
      settings,
      activeAssetMeta?.assetClass
    );
    setComision(String(Number((calc.comision + calc.derechos).toFixed(2))));
    setImpuestos(String(Number(calc.iva.toFixed(2))));
  }, [
    feesAutoEnabled,
    tipo,
    cantidad,
    precio,
    activeAssetMeta?.divisor,
    activeAssetMeta?.assetClass,
    settings,
  ]);

  const applyCatalogChoice = (seed: CatalogAssetSeed) => {
    const alreadyExists = assets.find((a) => a.ticker === seed.ticker);
    if (alreadyExists) {
      setChoice({ kind: "existing", asset: alreadyExists });
    } else {
      setChoice({ kind: "catalog", seed });
    }
    setSearchQuery(seed.ticker);
    setPrecio("");
    setPriceManualTouched(false);
    setActiveQuote(null);

    const meta = ASSET_CLASS_META[seed.asset_class];
    const nextFxTipo =
      seed.asset_class === "CEDEAR" || seed.asset_class === "ETF"
        ? settings.dolar_referencia
        : meta.defaultFxType;
    setMoneda(seed.moneda_cotizacion);
    setFxTipo(nextFxTipo);
    setFxManualTouched(false);
  };

  const applyExistingChoice = (asset: InvestmentAsset) => {
    setChoice({ kind: "existing", asset });
    setSearchQuery(asset.ticker);
    setPrecio("");
    setPriceManualTouched(false);
    setActiveQuote(null);
    const meta = ASSET_CLASS_META[asset.asset_class];
    const nextFxTipo =
      asset.asset_class === "CEDEAR" || asset.asset_class === "ETF"
        ? settings.dolar_referencia
        : meta.defaultFxType;
    setMoneda(asset.moneda_cotizacion);
    setFxTipo(nextFxTipo);
    setFxManualTouched(false);
  };

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const classFilter =
      !q && operationPreset?.assetClass ? operationPreset.assetClass : null;

    const userMatches = assets.filter((a) => {
      if (classFilter && a.asset_class !== classFilter) return false;
      if (!q) return true;
      return (
        a.ticker.toLowerCase().includes(q) ||
        a.nombre.toLowerCase().includes(q)
      );
    });

    const userTickers = new Set(assets.map((a) => a.ticker));
    const catalogMatches = POPULAR_ASSETS_CATALOG.filter((seed) => {
      if (userTickers.has(seed.ticker)) return false;
      if (classFilter && seed.asset_class !== classFilter) return false;
      if (!q) return true;
      return (
        seed.ticker.toLowerCase().includes(q) ||
        seed.nombre.toLowerCase().includes(q) ||
        (seed.fci_slug?.toLowerCase().includes(q) ?? false)
      );
    });

    return {
      userMatches: userMatches.slice(0, 6),
      catalogMatches: catalogMatches.slice(0, 8),
    };
  }, [assets, searchQuery, operationPreset?.assetClass]);

  const preview = useMemo(() => {
    if (!activeAssetMeta) return null;
    const existingTxs = activeAssetMeta.existingId
      ? transactions.filter((t) => t.asset_id === activeAssetMeta.existingId)
      : [];

    const safeFx = Math.max(0.01, parseNum(fxRate) || latestRatesMap.CCL || 1);
    return previewTransactionImpact({
      quoteUnitDivisor: activeAssetMeta.divisor,
      existingTransactions: existingTxs,
      editingTxId: editingTx?.id ?? null,
      draftTx: {
        tipo,
        fecha,
        cantidad: tipo === "SPLIT" ? 0 : Math.max(0, parseNum(cantidad)),
        precio_unitario: tipo === "SPLIT" ? 0 : Math.max(0, parseNum(precio)),
        moneda,
        comision: Math.max(0, parseNum(comision)),
        impuestos: Math.max(0, parseNum(impuestos)),
        fx_rate_snapshot: safeFx,
        fx_rate_tipo: fxTipo,
        split_factor:
          tipo === "SPLIT" ? Math.max(0, parseNum(splitFactor)) : null,
        broker: broker.trim() || null,
        notas: notas.trim() || null,
      },
    });
  }, [
    activeAssetMeta,
    transactions,
    editingTx?.id,
    tipo,
    fecha,
    cantidad,
    precio,
    moneda,
    comision,
    impuestos,
    fxRate,
    latestRatesMap.CCL,
    fxTipo,
    splitFactor,
    broker,
    notas,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!choice) {
      setErrorMsg("Seleccioná un activo o creá uno personalizado.");
      return;
    }

    const qtyNum = parseNum(cantidad);
    const priceNum = parseNum(precio);
    const fxNum = parseNum(fxRate);
    const comisionNum = Math.max(0, parseNum(comision));
    const impuestosNum = Math.max(0, parseNum(impuestos));
    const splitNum = parseNum(splitFactor);

    if (!fecha) {
      setErrorMsg("Ingresá una fecha válida en formato dd/mm/aaaa.");
      return;
    }
    if (fxNum <= 0) {
      setErrorMsg("El tipo de cambio debe ser mayor a 0.");
      return;
    }
    if ((tipo === "COMPRA" || tipo === "VENTA") && (qtyNum <= 0 || priceNum <= 0)) {
      setErrorMsg("Ingresá cantidad y precio mayores a 0.");
      return;
    }
    if (tipo === "DIVIDENDO" && priceNum <= 0) {
      setErrorMsg("Ingresá el monto del dividendo mayor a 0.");
      return;
    }
    if (tipo === "SPLIT" && splitNum <= 0) {
      setErrorMsg("Ingresá un factor de split válido (ej. 2 o 0.5).");
      return;
    }

    if (
      tipo === "VENTA" &&
      preview &&
      qtyNum > preview.currentCantidad + 1e-6
    ) {
      setErrorMsg(
        `Tenés ${preview.currentCantidad.toLocaleString("es-AR")} en tenencia; no podés vender ${qtyNum.toLocaleString("es-AR")}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      if (editingTx) {
        const ok = await updateTransaction(editingTx.id, {
          asset_id:
            choice.kind === "existing" ? choice.asset.id : editingTx.asset_id,
          tipo,
          fecha,
          cantidad: tipo === "SPLIT" ? 0 : qtyNum,
          precio_unitario: tipo === "SPLIT" ? 0 : priceNum,
          moneda,
          comision: comisionNum,
          impuestos: impuestosNum,
          fx_rate_snapshot: fxNum,
          fx_rate_tipo: fxTipo,
          split_factor: tipo === "SPLIT" ? splitNum : null,
          broker: broker.trim() || null,
          notas: notas.trim() || null,
        });
        if (ok) closeOperationModal();
        return;
      }

      let assetId: string | undefined;
      let newAssetPayload:
        | {
            ticker: string;
            ticker_usd?: string | null;
            ticker_usa?: string | null;
            fci_slug?: string | null;
            nombre: string;
            asset_class: InvestmentAssetClass;
            valuation_profile: ValuationProfile;
            moneda_cotizacion: Currency;
            ratio_cedear?: number | null;
            quote_unit_divisor: number;
            sector?: string | null;
          }
        | undefined;

      if (choice.kind === "existing") {
        assetId = choice.asset.id;
      } else if (choice.kind === "catalog") {
        newAssetPayload = {
          ticker: choice.seed.ticker,
          ticker_usd: choice.seed.ticker_usd ?? null,
          ticker_usa: choice.seed.ticker_usa ?? null,
          fci_slug: choice.seed.fci_slug ?? null,
          nombre: choice.seed.nombre,
          asset_class: choice.seed.asset_class,
          valuation_profile: choice.seed.valuation_profile,
          moneda_cotizacion: choice.seed.moneda_cotizacion,
          ratio_cedear:
            cedearRatiosMap[choice.seed.ticker.toUpperCase()] ??
            choice.seed.ratio_cedear ??
            null,
          quote_unit_divisor:
            choice.seed.quote_unit_divisor ??
            ASSET_CLASS_META[choice.seed.asset_class].defaultQuoteUnitDivisor,
          sector: choice.seed.sector ?? null,
        };
      } else {
        if (!customTicker.trim() || !customNombre.trim()) {
          setErrorMsg("Completá ticker y nombre del nuevo activo.");
          setSubmitting(false);
          return;
        }
        newAssetPayload = {
          ticker: customTicker.trim().toUpperCase(),
          ticker_usd: customTickerUsd.trim().toUpperCase() || null,
          ticker_usa: customTickerUsa.trim().toUpperCase() || null,
          fci_slug: customFciSlug.trim() || null,
          nombre: customNombre.trim(),
          asset_class: customClass,
          valuation_profile: customValuationProfile,
          moneda_cotizacion: customCurrency,
          ratio_cedear: parseNum(customRatio) > 0 ? parseNum(customRatio) : null,
          quote_unit_divisor: Math.max(1, parseNum(customDivisor) || 1),
          sector: null,
        };
      }

      const ok = await createTransaction({
        asset_id: assetId,
        new_asset: newAssetPayload,
        tipo,
        fecha,
        cantidad: tipo === "SPLIT" ? 0 : qtyNum,
        precio_unitario: tipo === "SPLIT" ? 0 : priceNum,
        moneda,
        comision: comisionNum,
        impuestos: impuestosNum,
        fx_rate_snapshot: fxNum,
        fx_rate_tipo: fxTipo,
        split_factor: tipo === "SPLIT" ? splitNum : null,
        broker: broker.trim() || null,
        notas: notas.trim() || null,
      });

      if (ok) closeOperationModal();
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm text-[#111318] outline-none transition focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-indigo-400";

  return (
    <Modal
      open={operationModalOpen}
      onClose={closeOperationModal}
      title={editingTx ? "Editar operación" : "Nueva operación"}
      subtitle="Registrá compras, ventas (PPP), dividendos o splits con cálculo automático de PPC."
      maxWidthClass="sm:max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Selector de tipo de operación */}
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/75 p-1 dark:border-[#1f2735] dark:bg-[#171d29]">
          {TX_TYPE_TABS.map((t) => {
            const active = tipo === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTipo(t.id);
                  if (!editingTx) {
                    setFeesAutoEnabled(t.id === "COMPRA" || t.id === "VENTA");
                    if (t.id === "DIVIDENDO" && !priceManualTouched) {
                      setPrecio("");
                    }
                  }
                }}
                className={cn(
                  "rounded-lg py-1.5 text-xs font-semibold transition",
                  active
                    ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                    : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                )}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Selector de activo */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Activo
            </label>
            {choice && !editingTx && (
              <button
                type="button"
                onClick={() => {
                  setChoice(null);
                  setSearchQuery("");
                  setPrecio("");
                  setPriceManualTouched(false);
                  setActiveQuote(null);
                }}
                className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Cambiar activo
              </button>
            )}
          </div>

          {choice && choice.kind !== "custom" ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3.5 py-2.5 dark:border-indigo-900/60 dark:bg-indigo-950/30">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {activeAssetMeta?.ticker}
                  </span>
                  {activeAssetMeta && (
                    <Badge
                      className={cn(
                        "px-2 py-0 text-[10px]",
                        ASSET_CLASS_META[activeAssetMeta.assetClass].badgeClass
                      )}
                    >
                      {ASSET_CLASS_META[activeAssetMeta.assetClass].shortLabel}
                    </Badge>
                  )}
                  {activeAssetMeta && activeAssetMeta.divisor > 1 && (
                    <span className="text-[11px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                      c/{activeAssetMeta.divisor} VN
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-[#49505b] dark:text-[#9ca3af]">
                  {activeAssetMeta?.nombre}
                </p>
              </div>
              <Check className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
            </div>
          ) : choice?.kind === "custom" ? (
            <div className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#2a3446] dark:bg-[#171d29]/60">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Nuevo activo personalizado
                </span>
                <button
                  type="button"
                  onClick={() => setChoice(null)}
                  className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                >
                  Volver al buscador
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Ticker / Código
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: AAPL, AL30, FIMA"
                    value={customTicker}
                    onChange={(e) => setCustomTicker(e.target.value.toUpperCase())}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Clase de activo
                  </label>
                  <select
                    value={customClass}
                    onChange={(e) => {
                      const cls = e.target.value as InvestmentAssetClass;
                      const meta = ASSET_CLASS_META[cls];
                      setCustomClass(cls);
                      setCustomDivisor(String(meta.defaultQuoteUnitDivisor));
                      setCustomCurrency(meta.defaultCurrency);
                      setCustomValuationProfile(meta.defaultValuationProfile);
                      setMoneda(meta.defaultCurrency);
                    }}
                    className={inputClass}
                  >
                    {ASSET_CLASS_ORDER.map((cls) => (
                      <option key={cls} value={cls}>
                        {ASSET_CLASS_META[cls].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                  Nombre completo
                </label>
                <input
                  type="text"
                  placeholder="Ej: Apple Inc. o Fondo Balanz Ahorro"
                  value={customNombre}
                  onChange={(e) => setCustomNombre(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Moneda cotización
                  </label>
                  <select
                    value={customCurrency}
                    onChange={(e) =>
                      setCustomCurrency(e.target.value as Currency)
                    }
                    className={inputClass}
                  >
                    <option value="ARS">ARS ($)</option>
                    <option value="USD">USD (U$S)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Cotiza cada (VN)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={customDivisor}
                    onChange={(e) => setCustomDivisor(e.target.value)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
                {(customClass === "CEDEAR" || customClass === "ETF") && (
                  <div className="col-span-2 sm:col-span-1">
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                      Ratio CEDEAR
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      placeholder="Ej: 20"
                      value={customRatio}
                      onChange={(e) => setCustomRatio(e.target.value)}
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                )}
              </div>
              {customClass === "FCI" ? (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Nombre exacto CAFCI (opcional, para precio automático)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Fima Premium - Clase A"
                    value={customFciSlug}
                    onChange={(e) => setCustomFciSlug(e.target.value)}
                    className={inputClass}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                      Especie D (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: AAPLD"
                      value={customTickerUsd}
                      onChange={(e) =>
                        setCustomTickerUsd(e.target.value.toUpperCase())
                      }
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                      Ticker USA (opcional)
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: AAPL"
                      value={customTickerUsa}
                      onChange={(e) =>
                        setCustomTickerUsa(e.target.value.toUpperCase())
                      }
                      className={`${inputClass} font-mono-num`}
                    />
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#747b88]" />
                <input
                  type="text"
                  placeholder="Buscá por ticker o nombre (AAPL, AL30, YMCHO, BTC, FIMA...)"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`${inputClass} pl-9`}
                />
              </div>

              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-1.5 dark:border-[#2a3446] dark:bg-[#171d29]/60">
                {filteredSuggestions.userMatches.map((asset) => {
                  const meta = ASSET_CLASS_META[asset.asset_class];
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => applyExistingChoice(asset)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-white dark:hover:bg-[#11161f]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {asset.ticker}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0 text-[10px] font-semibold",
                              meta.badgeClass
                            )}
                          >
                            {meta.shortLabel}
                          </span>
                          <span className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
                            En cartera
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {asset.nombre}
                        </p>
                      </div>
                      {asset.ratio_cedear ? (
                        <span className="font-mono-num shrink-0 text-[10px] text-[#747b88]">
                          {asset.ratio_cedear}:1
                        </span>
                      ) : asset.quote_unit_divisor > 1 ? (
                        <span className="font-mono-num shrink-0 text-[10px] text-[#747b88]">
                          c/{asset.quote_unit_divisor} VN
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                {filteredSuggestions.catalogMatches.map((seed) => {
                  const meta = ASSET_CLASS_META[seed.asset_class];
                  const seedRatio =
                    cedearRatiosMap[seed.ticker.toUpperCase()] ??
                    seed.ratio_cedear ??
                    null;
                  return (
                    <button
                      key={seed.ticker}
                      type="button"
                      onClick={() => applyCatalogChoice(seed)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-white dark:hover:bg-[#11161f]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {seed.ticker}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0 text-[10px] font-semibold",
                              meta.badgeClass
                            )}
                          >
                            {meta.shortLabel}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {seed.nombre}
                        </p>
                      </div>
                      {seedRatio ? (
                        <span className="font-mono-num shrink-0 text-[10px] text-[#747b88]">
                          {seedRatio}:1
                        </span>
                      ) : (seed.quote_unit_divisor ?? 1) > 1 ? (
                        <span className="font-mono-num shrink-0 text-[10px] text-[#747b88]">
                          c/{seed.quote_unit_divisor} VN
                        </span>
                      ) : null}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setCustomTicker(searchQuery.trim().toUpperCase());
                    setChoice({ kind: "custom" });
                  }}
                  className="flex w-full items-center gap-2 rounded-lg border border-dashed border-[#d4d0c5] px-2.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-white dark:border-[#2a3446] dark:text-indigo-400 dark:hover:bg-[#11161f]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Crear activo personalizado{" "}
                  {searchQuery.trim()
                    ? `("${searchQuery.trim().toUpperCase()}")`
                    : ""}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Fecha + Moneda */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Fecha
            </label>
            <DateInput
              value={fecha}
              onChange={(iso) => {
                setFecha(iso);
                setFxManualTouched(false);
              }}
              ariaLabel="Fecha de la operación"
              required
              className={`${inputClass} font-mono-num`}
            />
          </div>

          {tipo !== "SPLIT" ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Moneda de la operación
              </label>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/60 p-1 dark:border-[#2a3446] dark:bg-[#171d29]">
                {(["ARS", "USD"] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setMoneda(cur)}
                    className={cn(
                      "rounded-lg py-1.5 text-xs font-semibold transition",
                      moneda === cur
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#49505b] dark:text-[#9ca3af]"
                    )}
                  >
                    {cur === "ARS" ? "$ Pesos" : "U$S Dólares"}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Factor de split
              </label>
              <input
                type="number"
                min="0.0001"
                step="any"
                placeholder="Ej: 2 (para 2:1)"
                value={splitFactor}
                onChange={(e) => setSplitFactor(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>
          )}
        </div>

        {/* Cantidad y Precio */}
        {tipo !== "SPLIT" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                {tipo === "DIVIDENDO"
                  ? "Cantidad de títulos (0 = monto total abajo)"
                  : activeAssetMeta && activeAssetMeta.divisor > 1
                    ? "Cantidad (Valor Nominal)"
                    : "Cantidad"}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                placeholder={tipo === "DIVIDENDO" ? "0" : "Ej: 10"}
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  {tipo === "DIVIDENDO"
                    ? parseNum(cantidad) > 0
                      ? `Dividendo por unidad (${moneda === "USD" ? "U$S" : "$"})`
                      : `Monto bruto cobrado (${moneda === "USD" ? "U$S" : "$"})`
                    : activeAssetMeta && activeAssetMeta.divisor > 1
                      ? `Precio cada ${activeAssetMeta.divisor} VN (${moneda === "USD" ? "U$S" : "$"})`
                      : `Precio unitario (${moneda === "USD" ? "U$S" : "$"})`}
                </label>

                {(tipo === "COMPRA" || tipo === "VENTA") && !editingTx && (
                  <span className="shrink-0 text-[10px]">
                    {quoteLoading ? (
                      <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                        <Loader2 className="h-3 w-3 animate-spin" /> Cotización
                      </span>
                    ) : activeQuote ? (
                      priceManualTouched ? (
                        <button
                          type="button"
                          onClick={() => {
                            const safeFx = Math.max(
                              0.01,
                              parseNum(fxRate) || latestRatesMap.CCL || 1
                            );
                            const suggested = pickSuggestedPriceForCurrency(
                              activeQuote,
                              moneda,
                              safeFx
                            );
                            if (suggested !== null && suggested > 0) {
                              setPrecio(String(suggested));
                            }
                            setPriceManualTouched(false);
                          }}
                          className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          Usar hoy
                        </button>
                      ) : (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">
                          Hoy ·{" "}
                          {QUOTE_SOURCE_LABELS[activeQuote.source] ??
                            activeQuote.source}
                        </span>
                      )
                    ) : null}
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0"
                step="any"
                placeholder="0.00"
                value={precio}
                onChange={(e) => {
                  setPrecio(e.target.value);
                  setPriceManualTouched(true);
                }}
                className={`${inputClass} font-mono-num`}
              />
              {(tipo === "COMPRA" || tipo === "VENTA") &&
                !editingTx &&
                activeQuote && (
                  <p className="mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                    {fecha < getTodayIso()
                      ? "Referencia de hoy — ajustá al precio de tu boleto."
                      : activeQuote.bid &&
                          activeQuote.ask &&
                          moneda === activeQuote.currency
                        ? `Puntas: ${formatMoney(activeQuote.bid, activeQuote.currency)} / ${formatMoney(activeQuote.ask, activeQuote.currency)}`
                        : null}
                  </p>
                )}
            </div>
          </div>
        )}

        {tipo === "SPLIT" && (
          <p className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2 text-xs text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
            Un split <strong>2:1</strong> (factor <code>2</code>) duplica tu
            cantidad de títulos y divide tu PPC a la mitad, sin modificar el
            capital total invertido. Para un reverse split 1:2 usá{" "}
            <code>0.5</code>.
          </p>
        )}

        {/* Tipo de cambio histórico */}
        {tipo !== "SPLIT" && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Dólar de referencia histórico
              </label>
              <select
                value={fxTipo}
                onChange={(e) => {
                  const next = e.target.value as InvestmentFxType;
                  setFxTipo(next);
                  setFxManualTouched(false);
                }}
                className={inputClass}
              >
                <option value="MEP">Dólar MEP (recomendado Argentina)</option>
                <option value="CCL">Dólar CCL</option>
                <option value="CRIPTO">Dólar Cripto</option>
                <option value="OFICIAL">Dólar Oficial</option>
                <option value="USD_DIRECTO">USD Directo (valuar al CCL/MEP)</option>
                <option value="MANUAL">Manual</option>
              </select>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Cotización TC ({moneda === "USD" ? "para ARS" : "para U$S"})
                </label>
                {fxLoading && (
                  <span className="flex items-center gap-1 text-[10px] text-indigo-600 dark:text-indigo-400">
                    <Loader2 className="h-3 w-3 animate-spin" /> Histórico
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0.01"
                step="any"
                value={fxRate}
                onChange={(e) => {
                  setFxRate(e.target.value);
                  setFxManualTouched(true);
                }}
                className={`${inputClass} font-mono-num`}
              />
            </div>
          </div>
        )}

        {/* Comisiones e Impuestos */}
        {tipo !== "SPLIT" && (
          <div className="space-y-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#2a3446] dark:bg-[#171d29]/50">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                {tipo === "DIVIDENDO"
                  ? "Retenciones / Comisiones"
                  : "Comisión + Derechos + IVA"}
              </span>
              {(tipo === "COMPRA" || tipo === "VENTA") && (
                <button
                  type="button"
                  onClick={() => setFeesAutoEnabled((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition",
                    feesAutoEnabled
                      ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300"
                      : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                  )}
                >
                  <Calculator className="h-3 w-3" />
                  {feesAutoEnabled ? "Tarifa auto activa" : "Calcular tarifa"}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  Comisión y derechos ({moneda === "USD" ? "U$S" : "$"})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={comision}
                  onChange={(e) => {
                    setComision(e.target.value);
                    setFeesAutoEnabled(false);
                  }}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  {tipo === "DIVIDENDO"
                    ? `Impuesto / Retención (${moneda === "USD" ? "U$S" : "$"})`
                    : `IVA / Impuestos (${moneda === "USD" ? "U$S" : "$"})`}
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={impuestos}
                  onChange={(e) => {
                    setImpuestos(e.target.value);
                    setFeesAutoEnabled(false);
                  }}
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>
          </div>
        )}

        {/* Broker y Notas */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Broker / Wallet
            </label>
            <input
              type="text"
              placeholder="IOL, Balanz, Binance..."
              value={broker}
              onChange={(e) => setBroker(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Nota breve (opcional)
            </label>
            <input
              type="text"
              placeholder="Ej: Compra escalonada o boleto #1234"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        {/* Vista previa en vivo del impacto en PPC */}
        {preview && activeAssetMeta && (
          <div className="rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] px-3.5 py-2.5 text-xs dark:border-[#2a3446] dark:bg-[#171d29]">
            <div className="flex items-center justify-between gap-2 font-semibold text-[#111318] dark:text-[#f3f4f6]">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                {tipo === "SPLIT"
                  ? "Impacto del Split"
                  : tipo === "DIVIDENDO"
                    ? "Dividendo neto"
                    : "Resumen e impacto en PPC"}
              </span>
              {tipo !== "SPLIT" && (
                <span className="font-mono-num">
                  {formatMoney(preview.totalNetoUsd, "USD")} ·{" "}
                  {formatMoney(preview.totalNetoArs, "ARS")}
                </span>
              )}
            </div>

            {tipo === "COMPRA" && (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#49505b] dark:text-[#9ca3af]">
                <span>
                  Tenencia:{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {preview.currentCantidad.toLocaleString("es-AR")} →{" "}
                    {preview.nextCantidad.toLocaleString("es-AR")}
                  </strong>
                </span>
                <span>
                  PPC (U$S):{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {preview.currentCantidad > 0
                      ? formatMoney(preview.currentPpcCotizacionUsd, "USD")
                      : "Nuevo"}{" "}
                    → {formatMoney(preview.nextPpcCotizacionUsd, "USD")}
                  </strong>
                </span>
              </div>
            )}

            {tipo === "VENTA" && preview.estimatedRealizedPnlUsd !== null && (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#49505b] dark:text-[#9ca3af]">
                <span>
                  Tenencia restante:{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {preview.nextCantidad.toLocaleString("es-AR")}
                  </strong>
                </span>
                <span>
                  Resultado PPP:{" "}
                  <strong
                    className={cn(
                      "font-mono-num",
                      preview.estimatedRealizedPnlUsd >= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-700 dark:text-rose-400"
                    )}
                  >
                    {preview.estimatedRealizedPnlUsd >= 0 ? "+" : ""}
                    {formatMoney(preview.estimatedRealizedPnlUsd, "USD")}
                  </strong>
                </span>
              </div>
            )}

            {tipo === "SPLIT" && (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#49505b] dark:text-[#9ca3af]">
                <span>
                  Cantidad:{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {preview.currentCantidad.toLocaleString("es-AR")} →{" "}
                    {preview.nextCantidad.toLocaleString("es-AR")}
                  </strong>
                </span>
                <span>
                  PPC (U$S):{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(preview.currentPpcCotizacionUsd, "USD")} →{" "}
                    {formatMoney(preview.nextPpcCotizacionUsd, "USD")}
                  </strong>
                </span>
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-300">
            {errorMsg}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={closeOperationModal}
            className="rounded-xl border border-[#e2dfd6] bg-white px-4 py-2 text-xs font-semibold text-[#49505b] transition hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-indigo-500 dark:text-white dark:hover:bg-indigo-400"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {editingTx ? "Guardar cambios" : "Guardar operación"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
