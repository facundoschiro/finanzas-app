"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  CheckCircle2,
  Coins,
  Loader2,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import { calculateCedearArbitrage } from "@/lib/investments/arbitrage-engine";
import type {
  ArbitrageScanRow,
  MepBondMonitorRow,
} from "@/lib/investments/arbitrage-scanner";
import {
  ASSET_CLASS_META,
  calculateEstimatedBrokerFee,
  POPULAR_ASSETS_CATALOG,
} from "@/lib/investments/catalog";
import { cn, formatMoney } from "@/lib/utils";
import type {
  ArbitrageFundingSource,
  ArbitrageInputMode,
  ArbitrageSide,
  InvestmentAsset,
  MarketQuote,
} from "@/types/investments";

type ArbitrageAssetClass = "CEDEAR" | "ETF" | "BONO" | "ON";

interface ArbitrageInstrumentOption {
  key: string;
  ticker: string;
  tickerUsd: string;
  tickerUsa: string | null;
  nombre: string;
  assetClass: ArbitrageAssetClass;
  ratioCedear: number | null;
  quoteUnitDivisor: number;
  inPortfolio: boolean;
}

const ARBITRAGE_CLASSES: ArbitrageAssetClass[] = [
  "CEDEAR",
  "ETF",
  "BONO",
  "ON",
];

function parseNum(raw: string): number {
  const n = Number(raw.replace(",", ".").trim());
  return Number.isFinite(n) ? n : 0;
}

function findOptionByTicker(
  options: ArbitrageInstrumentOption[],
  ticker: string | undefined
): ArbitrageInstrumentOption | undefined {
  const target = ticker?.trim().toUpperCase();
  if (!target) return undefined;
  return options.find(
    (opt) =>
      opt.key.toUpperCase() === target ||
      opt.ticker.toUpperCase() === target ||
      (opt.tickerUsa && opt.tickerUsa.toUpperCase() === target)
  );
}

export function ArbitrageView({ initialTicker }: { initialTicker?: string }) {
  const { assets, settings, latestRatesMap, cedearRatiosMap } = useInvestments();

  const defaultFeePct = useMemo(
    () => calculateEstimatedBrokerFee(100, settings).effectiveRatePct,
    [settings]
  );

  // Construir lista de instrumentos con par ARS + especie D (cartera + catálogo)
  const instrumentOptions = useMemo<ArbitrageInstrumentOption[]>(() => {
    const map = new Map<string, ArbitrageInstrumentOption>();

    for (const a of assets) {
      if (!ARBITRAGE_CLASSES.includes(a.asset_class as ArbitrageAssetClass)) {
        continue;
      }
      const cls = a.asset_class as ArbitrageAssetClass;
      const tickerUsd =
        a.ticker_usd ||
        (cls === "ON" && a.ticker.endsWith("O")
          ? `${a.ticker.slice(0, -1)}D`
          : `${a.ticker}D`);
      map.set(a.ticker, {
        key: a.ticker,
        ticker: a.ticker,
        tickerUsd,
        tickerUsa: a.ticker_usa,
        nombre: a.nombre,
        assetClass: cls,
        ratioCedear: a.ratio_cedear,
        quoteUnitDivisor: a.quote_unit_divisor || 1,
        inPortfolio: true,
      });
    }

    for (const seed of POPULAR_ASSETS_CATALOG) {
      if (!ARBITRAGE_CLASSES.includes(seed.asset_class as ArbitrageAssetClass)) {
        continue;
      }
      if (!seed.ticker_usd || map.has(seed.ticker)) continue;
      const cls = seed.asset_class as ArbitrageAssetClass;
      map.set(seed.ticker, {
        key: seed.ticker,
        ticker: seed.ticker,
        tickerUsd: seed.ticker_usd,
        tickerUsa: seed.ticker_usa ?? null,
        nombre: seed.nombre,
        assetClass: cls,
        ratioCedear:
          cedearRatiosMap[seed.ticker.toUpperCase()] ??
          seed.ratio_cedear ??
          null,
        quoteUnitDivisor:
          seed.quote_unit_divisor ??
          ASSET_CLASS_META[cls].defaultQuoteUnitDivisor,
        inPortfolio: false,
      });
    }

    return Array.from(map.values());
  }, [assets, cedearRatiosMap]);

  const [classFilter, setClassFilter] = useState<ArbitrageAssetClass | "ALL">(
    "ALL"
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string>(() => {
    const matched = findOptionByTicker(instrumentOptions, initialTicker);
    return matched?.key ?? instrumentOptions[0]?.key ?? "AAPL";
  });

  useEffect(() => {
    const matched = findOptionByTicker(instrumentOptions, initialTicker);
    if (matched) {
      setSelectedKey(matched.key);
    }
  }, [initialTicker, instrumentOptions]);
  const [side, setSide] = useState<ArbitrageSide>("COMPRA");
  const [inputMode, setInputMode] = useState<ArbitrageInputMode>("MONTO_USD");
  const [amountStr, setAmountStr] = useState("1000");
  const [fundingSource, setFundingSource] =
    useState<ArbitrageFundingSource>("AMBAS");

  // Pestañas v4: Calculadora Individual | Escáner Multi-Ticker | Monitor Bonos MEP
  const [activeTab, setActiveTab] = useState<
    "CALCULADORA" | "SCANNER" | "BONOS_MEP"
  >("CALCULADORA");
  const [scanRows, setScanRows] = useState<ArbitrageScanRow[]>([]);
  const [mepBondRows, setMepBondRows] = useState<MepBondMonitorRow[]>([]);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanAt, setScanAt] = useState<string | null>(null);
  const [scanFilter, setScanFilter] = useState<
    "ALL" | "PORTFOLIO" | "CEDEAR" | "BONO" | "ON"
  >("ALL");
  const [maxSpread3Pct, setMaxSpread3Pct] = useState(false);

  const runMarketScan = useCallback(
    async (forceRefresh = false) => {
      setScanLoading(true);
      try {
        const res = await fetch("/api/investments/arbitrage-scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            forceRefresh,
            settings,
            userAssets: assets,
            ratesMap: latestRatesMap,
            referenceAmountUsd: 1000,
          }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          rows?: ArbitrageScanRow[];
          mepBonds?: MepBondMonitorRow[];
          scannedAt?: string;
        };
        if (json.ok) {
          setScanRows(json.rows ?? []);
          setMepBondRows(json.mepBonds ?? []);
          setScanAt(json.scannedAt ?? new Date().toISOString());
        }
      } finally {
        setScanLoading(false);
      }
    },
    [settings, assets, latestRatesMap]
  );

  useEffect(() => {
    if (
      (activeTab === "SCANNER" || activeTab === "BONOS_MEP") &&
      scanRows.length === 0 &&
      !scanLoading
    ) {
      void runMarketScan(false);
    }
  }, [activeTab, scanRows.length, scanLoading, runMarketScan]);

  const filteredScanRows = useMemo(() => {
    return scanRows
      .filter((r) => {
        if (scanFilter === "PORTFOLIO" && !r.inPortfolio) return false;
        if (
          (scanFilter === "CEDEAR" ||
            scanFilter === "BONO" ||
            scanFilter === "ON") &&
          r.assetClass !== scanFilter
        ) {
          return false;
        }
        if (maxSpread3Pct && r.maxSpreadPct !== null && r.maxSpreadPct > 3) {
          return false;
        }
        return true;
      })
      .slice(0, 60);
  }, [scanRows, scanFilter, maxSpread3Pct]);

  // Parámetros editables de mercado
  const [priceArsStr, setPriceArsStr] = useState("");
  const [priceUsdStr, setPriceUsdStr] = useState("");
  const [mepStr, setMepStr] = useState(String(latestRatesMap.MEP));
  const [cclStr, setCclStr] = useState(String(latestRatesMap.CCL));
  const [feePctStr, setFeePctStr] = useState(String(defaultFeePct));
  const [usaPriceUsd, setUsaPriceUsd] = useState<number | null>(null);
  const [liveQuote, setLiveQuote] = useState<MarketQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPickerList, setShowPickerList] = useState(false);

  const selectedInstrument = useMemo(
    () =>
      instrumentOptions.find((i) => i.key === selectedKey) ??
      instrumentOptions[0],
    [instrumentOptions, selectedKey]
  );

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return instrumentOptions.filter((opt) => {
      if (classFilter !== "ALL" && opt.assetClass !== classFilter) return false;
      if (!q) return true;
      return (
        opt.ticker.toLowerCase().includes(q) ||
        opt.tickerUsd.toLowerCase().includes(q) ||
        opt.nombre.toLowerCase().includes(q)
      );
    });
  }, [instrumentOptions, classFilter, searchQuery]);

  const applyQuoteToInputs = useCallback(
    (quote: MarketQuote | null, nextSide: ArbitrageSide) => {
      if (!quote) return;
      const arsPrice =
        nextSide === "COMPRA"
          ? quote.ask && quote.ask > 0
            ? quote.ask
            : quote.price
          : quote.bid && quote.bid > 0
            ? quote.bid
            : quote.price;
      const usdPrice =
        nextSide === "COMPRA"
          ? quote.askUsd && quote.askUsd > 0
            ? quote.askUsd
            : quote.priceUsd
          : quote.bidUsd && quote.bidUsd > 0
            ? quote.bidUsd
            : quote.priceUsd;

      if (arsPrice && arsPrice > 0) setPriceArsStr(String(arsPrice));
      if (usdPrice && usdPrice > 0) {
        setPriceUsdStr(String(usdPrice));
      } else {
        setPriceUsdStr("");
      }
    },
    []
  );

  const fetchSnapshot = useCallback(
    async (inst: ArbitrageInstrumentOption, forceRefresh = false) => {
      setLoading(true);
      try {
        const probe: InvestmentAsset = {
          id: "__arb__",
          user_id: "",
          ticker: inst.ticker,
          ticker_usd: inst.tickerUsd,
          ticker_usa: inst.tickerUsa,
          fci_slug: null,
          nombre: inst.nombre,
          asset_class: inst.assetClass,
          valuation_profile:
            ASSET_CLASS_META[inst.assetClass].defaultValuationProfile,
          moneda_cotizacion: "ARS",
          ratio_cedear: inst.ratioCedear,
          quote_unit_divisor: inst.quoteUnitDivisor,
          sector: null,
          en_watchlist: false,
          precio_manual_ars: null,
          precio_manual_usd: null,
        };

        const res = await fetch("/api/investments/arbitrage-quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ asset: probe, forceRefresh }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          quote?: MarketQuote | null;
          usaPriceUsd?: number | null;
          ratesMap?: { MEP?: number; CCL?: number };
        };
        const q = json.quote ?? null;
        setLiveQuote(q);
        setUsaPriceUsd(json.usaPriceUsd ?? null);
        if (json.ratesMap?.MEP) setMepStr(String(json.ratesMap.MEP));
        if (json.ratesMap?.CCL) setCclStr(String(json.ratesMap.CCL));
        applyQuoteToInputs(q, side);
      } finally {
        setLoading(false);
      }
    },
    [applyQuoteToInputs, side]
  );

  useEffect(() => {
    if (!selectedInstrument) return;
    void fetchSnapshot(selectedInstrument, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInstrument?.key]);

  useEffect(() => {
    setFeePctStr(String(defaultFeePct));
  }, [defaultFeePct]);

  const handleSideChange = (nextSide: ArbitrageSide) => {
    setSide(nextSide);
    if (liveQuote) {
      applyQuoteToInputs(liveQuote, nextSide);
    }
  };

  const result = useMemo(() => {
    if (!selectedInstrument) return null;
    return calculateCedearArbitrage({
      ticker: selectedInstrument.ticker,
      tickerUsd: selectedInstrument.tickerUsd,
      assetClass: selectedInstrument.assetClass,
      side,
      quoteUnitDivisor: selectedInstrument.quoteUnitDivisor,
      ratioCedear: selectedInstrument.ratioCedear,
      priceArs: parseNum(priceArsStr),
      priceUsd: parseNum(priceUsdStr),
      bidArs: liveQuote?.bid ?? null,
      askArs: liveQuote?.ask ?? null,
      bidUsd: liveQuote?.bidUsd ?? null,
      askUsd: liveQuote?.askUsd ?? null,
      volumeArs: liveQuote?.volume ?? null,
      volumeUsd: liveQuote?.volumeUsd ?? null,
      mepRate: parseNum(mepStr),
      cclRate: parseNum(cclStr),
      usaPriceUsd,
      feePct: parseNum(feePctStr),
      includeMepConversionFee: fundingSource !== "AMBAS",
      fundingSource,
      inputMode,
      amount: parseNum(amountStr),
    });
  }, [
    selectedInstrument,
    side,
    priceArsStr,
    priceUsdStr,
    liveQuote,
    mepStr,
    cclStr,
    usaPriceUsd,
    feePctStr,
    fundingSource,
    inputMode,
    amountStr,
  ]);

  if (!selectedInstrument) return null;

  const meta = ASSET_CLASS_META[selectedInstrument.assetClass];
  const divisor = selectedInstrument.quoteUnitDivisor;
  const actionVerb = side === "COMPRA" ? "comprar" : "vender";

  const verdictTitle = !result?.valid
    ? "Completá precios en pesos y especie D para comparar"
    : result.winner === "EMPATE"
      ? "Prácticamente empate entre pesos y especie D"
      : result.requiresCurrencyConversion
        ? side === "COMPRA"
          ? result.winner === "ARS"
            ? `Conviene vender MEP a pesos y comprar ${selectedInstrument.ticker}`
            : `Conviene comprar MEP y operar especie D (${selectedInstrument.tickerUsd})`
          : result.winner === "ARS"
            ? `Conviene vender en pesos (${selectedInstrument.ticker}) y comprar MEP`
            : `Conviene vender en especie D (${selectedInstrument.tickerUsd}) y pasar a pesos`
        : result.winner === "ARS"
          ? `Conviene ${actionVerb} ${fundingSource === "SOLO_ARS" ? "directo " : ""}en pesos (${selectedInstrument.ticker})`
          : `Conviene ${actionVerb} ${fundingSource === "SOLO_USD" ? "directo " : ""}en especie D (${selectedInstrument.tickerUsd})`;

  const inputClass =
    "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm text-[#111318] outline-none transition focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]";

  return (
    <div className="space-y-5">
      {/* BARRA DE PESTAÑAS DE ARBITRAJE */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e2dfd6] bg-white p-2.5 dark:border-[#1f2735] dark:bg-[#11161f]">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              {
                id: "CALCULADORA",
                label: "Calculadora Individual",
                icon: ArrowLeftRight,
              },
              {
                id: "SCANNER",
                label: "Escáner Multi-Ticker",
                icon: BarChart3,
              },
              {
                id: "BONOS_MEP",
                label: "Monitor Bonos MEP",
                icon: Coins,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition",
                  activeTab === tab.id
                    ? "bg-[#111318] text-white dark:bg-indigo-500"
                    : "text-[#5e6573] hover:bg-[#f5f4f0] dark:text-[#9ca3af] dark:hover:bg-[#171d29]"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {(activeTab === "SCANNER" || activeTab === "BONOS_MEP") && (
          <button
            type="button"
            disabled={scanLoading}
            onClick={() => void runMarketScan(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#111318] hover:bg-[#eceae3] disabled:opacity-60 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", scanLoading && "animate-spin")} />
            Escanear mercado
          </button>
        )}
      </div>

      {activeTab === "SCANNER" && (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Escáner Multi-Ticker ARS vs. Especie D ({filteredScanRows.length})
              </h3>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Ranking por ahorro neto estimado (base USD 1.000). Hacé clic en una fila para abrirla en la Calculadora.
                {scanAt ? ` · Act. ${new Date(scanAt).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  { id: "ALL", label: "Todos" },
                  { id: "PORTFOLIO", label: "En Cartera" },
                  { id: "CEDEAR", label: "CEDEARs" },
                  { id: "BONO", label: "Bonos" },
                  { id: "ON", label: "ONs" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setScanFilter(f.id)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 font-semibold",
                    scanFilter === f.id
                      ? "border-[#111318] bg-[#111318] text-white dark:border-indigo-500 dark:bg-indigo-500"
                      : "border-[#e2dfd6] bg-white text-[#5e6573] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
                  )}
                >
                  {f.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setMaxSpread3Pct((v) => !v)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 font-semibold",
                  maxSpread3Pct
                    ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                    : "border-[#e2dfd6] bg-white text-[#5e6573] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
                )}
              >
                Spread ≤ 3%
              </button>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto p-0">
            {scanLoading && scanRows.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-[#747b88]">
                <Loader2 className="h-4 w-4 animate-spin" /> Escaneando paneles ARS / D en vivo...
              </div>
            ) : (
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                  <tr>
                    <th className="px-4 py-2.5">Instrumento</th>
                    <th className="px-3 py-2.5 text-right">Precio ARS</th>
                    <th className="px-3 py-2.5 text-right">Precio D (USD)</th>
                    <th className="px-3 py-2.5 text-right">TC Implícito</th>
                    <th className="px-3 py-2.5 text-center">Conviene Compra</th>
                    <th className="px-3 py-2.5 text-center">Conviene Venta</th>
                    <th className="px-4 py-2.5 text-right">Spread Máx.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                  {filteredScanRows.map((r) => (
                    <tr
                      key={r.ticker}
                      onClick={() => {
                        const match = findOptionByTicker(instrumentOptions, r.ticker);
                        if (match) setSelectedKey(match.key);
                        setPriceArsStr(String(r.priceArs));
                        setPriceUsdStr(String(r.priceUsd));
                        setActiveTab("CALCULADORA");
                      }}
                      className="cursor-pointer transition hover:bg-[#faf9f6] dark:hover:bg-[#171d29]/60"
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {r.ticker} / {r.tickerUsd}
                          </span>
                          <Badge variant="indigo" className="text-[10px]">
                            {r.assetClass}
                          </Badge>
                          {r.inPortfolio && (
                            <Badge variant="success" className="text-[10px]">
                              En cartera
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(r.priceArs, "ARS")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(r.priceUsd, "USD")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-semibold">
                        ${r.impliedFx.toLocaleString("es-AR")}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Badge
                          variant={r.buySavingsPct >= 0.8 ? "success" : "info"}
                          className="font-mono-num text-[10px]"
                        >
                          {r.buyWinner} (+{r.buySavingsPct.toFixed(2)}%)
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <Badge
                          variant={r.sellSavingsPct >= 0.8 ? "success" : "info"}
                          className="font-mono-num text-[10px]"
                        >
                          {r.sellWinner} (+{r.sellSavingsPct.toFixed(2)}%)
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-num text-[#747b88]">
                        {r.maxSpreadPct !== null ? `${r.maxSpreadPct.toFixed(2)}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}

      {activeTab === "BONOS_MEP" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(() => {
              const bestBuy = mepBondRows.find((b) => b.isBestForBuyingMep);
              const bestSell = mepBondRows.find((b) => b.isBestForSellingMep);
              return (
                <>
                  <Card>
                    <CardContent className="p-4">
                      <span className="text-[11px] font-medium text-[#747b88]">
                        Más barato para COMPRAR MEP (neto comisiones)
                      </span>
                      <p className="mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-400">
                        {bestBuy
                          ? `${bestBuy.ticker} · $${bestBuy.effectiveBuyMepFx.toLocaleString("es-AR")}`
                          : "Cargando..."}
                      </p>
                      <p className="text-[11px] text-[#747b88]">
                        Usando Ask ARS / Bid Especie D en tiempo real.
                      </p>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="p-4">
                      <span className="text-[11px] font-medium text-[#747b88]">
                        Mejor pagado para VENDER MEP (neto comisiones)
                      </span>
                      <p className="mt-1 text-xl font-extrabold text-indigo-600 dark:text-indigo-400">
                        {bestSell
                          ? `${bestSell.ticker} · $${bestSell.effectiveSellMepFx.toLocaleString("es-AR")}`
                          : "Cargando..."}
                      </p>
                      <p className="text-[11px] text-[#747b88]">
                        Usando Bid ARS / Ask Especie D en tiempo real.
                      </p>
                    </CardContent>
                  </Card>
                </>
              );
            })()}
          </div>

          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                  <tr>
                    <th className="px-4 py-2.5">Bono</th>
                    <th className="px-3 py-2.5 text-right">Último ARS / D</th>
                    <th className="px-3 py-2.5 text-right">MEP Implícito (Mid)</th>
                    <th className="px-3 py-2.5 text-right">MEP Compra (Neto)</th>
                    <th className="px-3 py-2.5 text-right">MEP Venta (Neto)</th>
                    <th className="px-4 py-2.5 text-right">Spread D</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                  {mepBondRows.map((b) => (
                    <tr key={b.ticker}>
                      <td className="px-4 py-2.5">
                        <span className="font-bold">{b.ticker}</span>
                        <span className="block text-[10px] text-[#747b88]">
                          {b.nombre}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        ${b.priceArs.toLocaleString("es-AR")} / U$S {b.priceUsd.toFixed(2)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        ${b.midMepFx.toLocaleString("es-AR")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-bold">
                        <span className={b.isBestForBuyingMep ? "text-emerald-700 dark:text-emerald-400" : ""}>
                          ${b.effectiveBuyMepFx.toLocaleString("es-AR")}
                        </span>
                        {b.isBestForBuyingMep && (
                          <Badge variant="success" className="ml-1.5 text-[10px]">
                            Mejor
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-bold">
                        <span className={b.isBestForSellingMep ? "text-indigo-600 dark:text-indigo-400" : ""}>
                          ${b.effectiveSellMepFx.toLocaleString("es-AR")}
                        </span>
                        {b.isBestForSellingMep && (
                          <Badge variant="indigo" className="ml-1.5 text-[10px]">
                            Mejor
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono-num text-[#747b88]">
                        {b.spreadUsdPct !== null ? `${b.spreadUsdPct.toFixed(2)}%` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === "CALCULADORA" && (
      <div className="space-y-5">
      {/* SELECTOR DE INSTRUMENTO Y OPERACIÓN */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Instrumento activo */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowPickerList((v) => !v)}
                className="flex items-center gap-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3.5 py-2 text-left transition hover:border-indigo-400 dark:border-[#2a3446] dark:bg-[#171d29]"
              >
                <ArrowLeftRight className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {selectedInstrument.ticker} / {selectedInstrument.tickerUsd}
                    </span>
                    <Badge className={cn("px-2 py-0 text-[10px]", meta.badgeClass)}>
                      {meta.shortLabel}
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    {selectedInstrument.nombre} · Tocá para cambiar
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => fetchSnapshot(selectedInstrument, true)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] transition hover:text-[#111318] disabled:opacity-50 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                />
                Refrescar puntas
              </button>
            </div>

            {/* Comprar / Vender */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/75 p-1 sm:w-56 dark:border-[#2a3446] dark:bg-[#171d29]">
              {(
                [
                  { id: "COMPRA" as const, label: "Quiero comprar" },
                  { id: "VENTA" as const, label: "Quiero vender" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSideChange(tab.id)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                    side === tab.id
                      ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                      : "text-[#49505b] dark:text-[#9ca3af]"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Lista desplegable de instrumentos */}
          {showPickerList && (
            <div className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#2a3446] dark:bg-[#171d29]/60">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-wrap gap-1">
                  {(["ALL", ...ARBITRAGE_CLASSES] as const).map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => setClassFilter(cls)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition",
                        classFilter === cls
                          ? "border-[#111318] bg-[#111318] text-white dark:border-[#eceae3] dark:bg-[#eceae3] dark:text-[#0a0d12]"
                          : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                      )}
                    >
                      {cls === "ALL" ? "Todos" : ASSET_CLASS_META[cls].pluralLabel}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-56">
                  <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#747b88]" />
                  <input
                    type="text"
                    placeholder="Buscar AAPL, AL30, YM34O..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full rounded-lg border border-[#e2dfd6] bg-white py-1 pr-2.5 pl-8 text-xs outline-none dark:border-[#2a3446] dark:bg-[#11161f]"
                  />
                </div>
              </div>

              <div className="grid max-h-52 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
                {filteredOptions.map((opt) => {
                  const optMeta = ASSET_CLASS_META[opt.assetClass];
                  const active = opt.key === selectedInstrument.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setSelectedKey(opt.key);
                        setShowPickerList(false);
                      }}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition",
                        active
                          ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40"
                          : "border-[#e2dfd6] bg-white hover:border-indigo-300 dark:border-[#2a3446] dark:bg-[#11161f]"
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {opt.ticker}/{opt.tickerUsd}
                          </span>
                          <span
                            className={cn(
                              "rounded-full border px-1.5 py-0 text-[9px] font-semibold",
                              optMeta.badgeClass
                            )}
                          >
                            {optMeta.shortLabel}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {opt.nombre}
                        </p>
                      </div>
                      {opt.inPortfolio && (
                        <span className="shrink-0 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                          Cartera
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Monto / Cantidad + Comisión MEP */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
            <div className="md:col-span-5">
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Modo de cálculo
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/60 p-1 dark:border-[#2a3446] dark:bg-[#171d29]">
                {(
                  [
                    { id: "MONTO_USD" as const, label: "Monto U$S" },
                    { id: "MONTO_ARS" as const, label: "Monto $" },
                    {
                      id: "CANTIDAD" as const,
                      label: divisor > 1 ? "Nominales" : "Cantidad",
                    },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setInputMode(m.id)}
                    className={cn(
                      "rounded-lg py-1.5 text-xs font-semibold transition",
                      inputMode === m.id
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#49505b] dark:text-[#9ca3af]"
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="md:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                {inputMode === "MONTO_USD"
                  ? "Monto a operar (U$S)"
                  : inputMode === "MONTO_ARS"
                    ? "Monto a operar ($)"
                    : divisor > 1
                      ? "Cantidad (VN)"
                      : "Cantidad de títulos"}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>

            <div className="md:col-span-4">
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                {side === "COMPRA"
                  ? "¿Con qué moneda contás?"
                  : "¿En qué moneda querés quedarte?"}
              </label>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/60 p-1 dark:border-[#2a3446] dark:bg-[#171d29]">
                {(side === "COMPRA"
                  ? ([
                      { id: "AMBAS" as const, label: "$ y U$S" },
                      { id: "SOLO_ARS" as const, label: "Solo $" },
                      { id: "SOLO_USD" as const, label: "Solo U$S" },
                    ] as const)
                  : ([
                      { id: "AMBAS" as const, label: "Me da igual" },
                      { id: "SOLO_ARS" as const, label: "Quiero $" },
                      { id: "SOLO_USD" as const, label: "Quiero U$S" },
                    ] as const)
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFundingSource(opt.id)}
                    className={cn(
                      "rounded-lg py-1.5 text-[11px] font-semibold transition",
                      fundingSource === opt.id
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#49505b] dark:text-[#9ca3af]"
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {fundingSource !== "AMBAS" && result && (
                <p className="mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Considera costo de convertir vía MEP (2 puntas:{" "}
                  <span className="font-mono-num font-semibold">
                    {result.mepConversionFeePct.toFixed(2)}%
                  </span>
                  ).
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* VEREDICTO PRINCIPAL */}
      {result && (
        <Card
          className={cn(
            "overflow-hidden",
            result.valid &&
              result.winner !== "EMPATE" &&
              "border-emerald-300/80 dark:border-emerald-800/70"
          )}
        >
          <div className="grid grid-cols-1 divide-y divide-[#e2dfd6] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#1f2735]">
            <div className="space-y-2 p-5 lg:col-span-8">
              <div className="flex flex-wrap items-center gap-2">
                {loading ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Consultando
                    puntas en vivo...
                  </span>
                ) : result.valid ? (
                  <Badge
                    variant={
                      result.winner === "EMPATE" ? "default" : "success"
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {result.winner === "EMPATE"
                      ? "Diferencia menor a 0,10%"
                      : `Ahorro estimado: ${result.savingsPct.toFixed(2)}%`}
                  </Badge>
                ) : (
                  <Badge variant="warning">Faltan puntas para comparar</Badge>
                )}

                {result.valid && (
                  <span className="font-mono-num text-xs text-[#747b88] dark:text-[#9ca3af]">
                    TC implícito ${result.impliedFx.toLocaleString("es-AR")} vs.
                    MEP ${parseNum(mepStr).toLocaleString("es-AR")} (
                    {result.mepBreakevenDiffPct >= 0 ? "+" : ""}
                    {result.mepBreakevenDiffPct.toFixed(2)}%)
                  </span>
                )}
              </div>

              <h3 className="text-xl font-extrabold tracking-tight text-[#111318] sm:text-2xl dark:text-[#f3f4f6]">
                {verdictTitle}
              </h3>

              {result.valid && result.quantity > 0 && (
                <p className="text-sm text-[#49505b] dark:text-[#9ca3af]">
                  Para{" "}
                  <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    {result.quantity.toLocaleString("es-AR")}{" "}
                    {divisor > 1 ? "VN" : "unidades"}
                  </strong>
                  , la diferencia a favor es de{" "}
                  <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                    {formatMoney(result.savingsUsd, "USD")}
                  </strong>{" "}
                  <span className="font-mono-num text-xs">
                    (≈ {formatMoney(result.savingsArs, "ARS")})
                  </span>
                  .
                </p>
              )}

              {result.theoreticalArsPrice !== null &&
                result.theoreticalUsdPrice !== null &&
                usaPriceUsd &&
                selectedInstrument.ratioCedear && (
                  <div className="mt-2 grid grid-cols-1 gap-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs sm:grid-cols-3 dark:border-[#1f2735] dark:bg-[#171d29]/60">
                    <div>
                      <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Acción EEUU (
                        {selectedInstrument.tickerUsa ??
                          selectedInstrument.ticker}
                        ) · Ratio {selectedInstrument.ratioCedear}:1
                      </span>
                      <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(usaPriceUsd, "USD")}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Debería cotizar en $
                      </span>
                      <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(result.theoreticalArsPrice, "ARS")}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Debería cotizar en U$S (D)
                      </span>
                      <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(result.theoreticalUsdPrice, "USD")}
                      </span>
                    </div>
                  </div>
                )}
            </div>

            <div className="flex flex-col justify-center gap-2 bg-[#faf9f6]/60 p-5 text-xs lg:col-span-4 dark:bg-[#171d29]/40">
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Dólar MEP referencia
                </span>
                <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  ${parseNum(mepStr).toLocaleString("es-AR")}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Dólar CCL referencia
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  ${parseNum(cclStr).toLocaleString("es-AR")}
                </span>
              </div>
              {result.cclMepRatio !== null && (
                <div className="flex items-center justify-between">
                  <span className="text-[#747b88] dark:text-[#9ca3af]">
                    Canje CCL / MEP
                  </span>
                  <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {result.cclMepRatio.toLocaleString("es-AR", {
                      minimumFractionDigits: 3,
                      maximumFractionDigits: 3,
                    })}{" "}
                    ({((result.cclMepRatio - 1) * 100 >= 0 ? "+" : "")}
                    {((result.cclMepRatio - 1) * 100).toFixed(2)}%)
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Comisión total por punta
                </span>
                <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {parseNum(feePctStr).toFixed(2)}%
                </span>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* ALERTAS DE LIQUIDEZ / SPREAD */}
      {result && result.liquidityWarnings.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-bold">Aviso de liquidez y puntas</p>
              <ul className="list-disc space-y-0.5 pl-4">
                {result.liquidityWarnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* COMPARACIÓN LADO A LADO */}
      {result && result.valid && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {/* RUTA PESOS */}
          <Card
            className={cn(
              result.winner === "ARS" &&
                "border-emerald-400 ring-1 ring-emerald-400/30 dark:border-emerald-700"
            )}
          >
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <h4 className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Operar en $ · {selectedInstrument.ticker}
                </h4>
                <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  {side === "COMPRA"
                    ? "Punta vendedora (ask) en pesos"
                    : "Punta compradora (bid) en pesos"}
                </p>
              </div>
              {result.winner === "ARS" && (
                <Badge variant="success">Más conveniente</Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Precio neto {divisor > 1 ? `(c/${divisor} VN)` : "(con gastos)"}
                </span>
                <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(result.netArsPerQuote, "ARS")}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Equivalente en U$S al MEP
                </span>
                <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(result.arsRouteUsdPerQuote, "USD")}
                </span>
              </div>
              {result.impliedUsaFromArs !== null && (
                <div className="flex items-center justify-between">
                  <span className="text-[#747b88] dark:text-[#9ca3af]">
                    Equivale a acción en EEUU
                  </span>
                  <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(result.impliedUsaFromArs, "USD")}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Total de tu operación
                </span>
                <div className="text-right">
                  <span className="font-mono-num block font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(result.totalArsRouteUsd, "USD")}
                  </span>
                  <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    {formatMoney(result.totalArsRouteArs, "ARS")}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-[#e2dfd6] pt-2 text-[11px] text-[#747b88] dark:border-[#1f2735] dark:text-[#9ca3af]">
                <span>
                  Spread:{" "}
                  {result.spreadArsPct !== null
                    ? `${result.spreadArsPct.toFixed(2)}%`
                    : "—"}
                </span>
                <span>
                  Volumen:{" "}
                  {liveQuote?.volume !== null && liveQuote?.volume !== undefined
                    ? liveQuote.volume.toLocaleString("es-AR")
                    : "—"}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* RUTA ESPECIE D */}
          <Card
            className={cn(
              result.winner === "USD" &&
                "border-emerald-400 ring-1 ring-emerald-400/30 dark:border-emerald-700"
            )}
          >
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <h4 className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Operar especie D · {selectedInstrument.tickerUsd}
                </h4>
                <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  {side === "COMPRA"
                    ? "Punta vendedora (ask) en U$S"
                    : "Punta compradora (bid) en U$S"}
                </p>
              </div>
              {result.winner === "USD" && (
                <Badge variant="success">Más conveniente</Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Precio neto {divisor > 1 ? `(c/${divisor} VN)` : "(con gastos)"}
                </span>
                <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(result.netUsdPerQuote, "USD")}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Costo efectivo en U$S
                </span>
                <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {formatMoney(result.usdRouteUsdPerQuote, "USD")}
                </span>
              </div>
              {result.impliedUsaFromUsd !== null && (
                <div className="flex items-center justify-between">
                  <span className="text-[#747b88] dark:text-[#9ca3af]">
                    Equivale a acción en EEUU
                  </span>
                  <span className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(result.impliedUsaFromUsd, "USD")}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[#747b88] dark:text-[#9ca3af]">
                  Total de tu operación
                </span>
                <div className="text-right">
                  <span className="font-mono-num block font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(result.totalUsdRouteUsd, "USD")}
                  </span>
                  <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    ≈ {formatMoney(result.totalUsdRouteArs, "ARS")}
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-[#e2dfd6] pt-2 text-[11px] text-[#747b88] dark:border-[#1f2735] dark:text-[#9ca3af]">
                <span>
                  Spread:{" "}
                  {result.spreadUsdPct !== null
                    ? `${result.spreadUsdPct.toFixed(2)}%`
                    : "—"}
                </span>
                <span>
                  Volumen:{" "}
                  {liveQuote?.volumeUsd !== null &&
                  liveQuote?.volumeUsd !== undefined
                    ? liveQuote.volumeUsd.toLocaleString("es-AR")
                    : "—"}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* AJUSTE MANUAL DE PUNTAS Y PARÁMETROS */}
      <Card>
        <CardHeader className="flex flex-row items-center gap-2 pb-2">
          <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <div>
            <h4 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              Puntas y comisiones (editables en tiempo real)
            </h4>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Si en tu broker ves una punta distinta, pisá cualquier número para
              recalcular al instante.
            </p>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
              Precio {selectedInstrument.ticker} ($)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={priceArsStr}
              onChange={(e) => setPriceArsStr(e.target.value)}
              className={`${inputClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
              Precio {selectedInstrument.tickerUsd} (U$S)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={priceUsdStr}
              onChange={(e) => setPriceUsdStr(e.target.value)}
              className={`${inputClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
              Dólar MEP ($)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={mepStr}
              onChange={(e) => setMepStr(e.target.value)}
              className={`${inputClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
              Dólar CCL ($)
            </label>
            <input
              type="number"
              min="0"
              step="any"
              value={cclStr}
              onChange={(e) => setCclStr(e.target.value)}
              className={`${inputClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
              Gastos totales (%)
            </label>
            <input
              type="number"
              min="0"
              max="20"
              step="0.01"
              value={feePctStr}
              onChange={(e) => setFeePctStr(e.target.value)}
              className={`${inputClass} font-mono-num`}
            />
          </div>
        </CardContent>
      </Card>
      </div>
      )}
    </div>
  );
}
