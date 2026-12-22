"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import { FairValueRadarSection } from "@/components/investments/fair-value-radar-section";
import { FairValueRatiosPanel } from "@/components/investments/fair-value-ratios-panel";
import {
  BankInputsFields,
  BankResultsCard,
  EtfInputsFields,
  EtfResultsCard,
} from "@/components/investments/fair-value/bank-etf-panels";
import {
  OperativeInputsFields,
  OperativeResultsColumn,
} from "@/components/investments/fair-value/operative-dcf-panel";
import { QualityMoatPanel } from "@/components/investments/fair-value/quality-moat-panel";
import {
  InfoTip,
  ValuationThermometer,
  formatCompactUsd,
} from "@/components/investments/fair-value/valuation-thermometer";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import { POPULAR_ASSETS_CATALOG } from "@/lib/investments/catalog";
import {
  calculateBankValuation,
  calculateEtfValuation,
  calculateOperativeValuation,
  calculatePiotroskiFScore,
  calculateQualityMoatScore,
  deriveAutoBankInputs,
  deriveAutoEtfInputs,
  deriveAutoOperativeInputs,
  getCountryDividendTaxInfo,
} from "@/lib/investments/valuation-engine";
import { cn, formatMoney } from "@/lib/utils";
import type {
  BankValuationInputs,
  CompanyFundamentalsSnapshot,
  EtfValuationInputs,
  FairValueProfile,
  LiveTickerPrice,
  OperativeValuationInputs,
  SavedValuation,
  ValuationConviction,
  ValuationMoat,
  ValuationThesisState,
} from "@/types/investments";

interface QuickTickerOption {
  tickerUsa: string;
  tickerCedear: string | null;
  nombre: string;
  ratioCedear: number | null;
  profile: FairValueProfile;
  inPortfolio: boolean;
}

export function FairValueView({ initialTicker }: { initialTicker?: string }) {
  const {
    assets,
    portfolioSummary,
    valuations,
    latestRatesMap,
    cedearRatiosMap,
    saveValuation,
    toggleValuationFavorite,
    deleteValuation,
    showToast,
  } = useInvestments();

  const quickOptions = useMemo<QuickTickerOption[]>(() => {
    const map = new Map<string, QuickTickerOption>();

    for (const a of assets) {
      if (
        a.asset_class !== "CEDEAR" &&
        a.asset_class !== "ETF" &&
        a.asset_class !== "ACCION_US"
      ) {
        continue;
      }
      const tickerUsa = (a.ticker_usa || a.ticker).trim().toUpperCase();
      const prof: FairValueProfile =
        a.valuation_profile === "BANCO" || a.valuation_profile === "ETF"
          ? a.valuation_profile
          : "OPERATIVA";
      map.set(tickerUsa, {
        tickerUsa,
        tickerCedear:
          a.asset_class === "CEDEAR" || a.asset_class === "ETF" ? a.ticker : null,
        nombre: a.nombre,
        ratioCedear: a.ratio_cedear,
        profile: prof,
        inPortfolio: true,
      });
    }

    for (const seed of POPULAR_ASSETS_CATALOG) {
      if (
        seed.asset_class !== "CEDEAR" &&
        seed.asset_class !== "ETF" &&
        seed.asset_class !== "ACCION_US"
      ) {
        continue;
      }
      const tickerUsa = (seed.ticker_usa || seed.ticker).trim().toUpperCase();
      if (map.has(tickerUsa)) continue;
      const prof: FairValueProfile =
        seed.valuation_profile === "BANCO" || seed.valuation_profile === "ETF"
          ? seed.valuation_profile
          : "OPERATIVA";
      map.set(tickerUsa, {
        tickerUsa,
        tickerCedear:
          seed.asset_class === "CEDEAR" || seed.asset_class === "ETF"
            ? seed.ticker
            : null,
        nombre: seed.nombre,
        ratioCedear:
          cedearRatiosMap[seed.ticker.toUpperCase()] ??
          seed.ratio_cedear ??
          null,
        profile: prof,
        inPortfolio: false,
      });
    }

    return Array.from(map.values());
  }, [assets, cedearRatiosMap]);

  const [tickerInput, setTickerInput] = useState("MELI");
  const [activeTicker, setActiveTicker] = useState("MELI");
  const [showQuickPicker, setShowQuickPicker] = useState(false);

  const [snapshot, setSnapshot] = useState<CompanyFundamentalsSnapshot | null>(
    null
  );
  const [profile, setProfile] = useState<FairValueProfile>("OPERATIVA");
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [opInputs, setOpInputs] = useState<OperativeValuationInputs | null>(
    null
  );
  const [bankInputs, setBankInputs] = useState<BankValuationInputs | null>(null);
  const [etfInputs, setEtfInputs] = useState<EtfValuationInputs | null>(null);

  const [showBalanceOverride, setShowBalanceOverride] = useState(false);
  const [showProjectionsTable, setShowProjectionsTable] = useState(false);
  const [valuationNote, setValuationNote] = useState("");
  const [thesisState, setThesisState] = useState<ValuationThesisState>("RADAR");
  const [conviction, setConviction] = useState<ValuationConviction | "">("");
  const [moatManual, setMoatManual] = useState<ValuationMoat | "">("");
  const [externalRefSource, setExternalRefSource] = useState("Morningstar");
  const [externalRefUsdInput, setExternalRefUsdInput] = useState("");
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);

  const [livePrices, setLivePrices] = useState<Record<string, LiveTickerPrice>>(
    {}
  );
  const [radarPricesLoading, setRadarPricesLoading] = useState(false);
  const [lastRadarPricesAt, setLastRadarPricesAt] = useState<string | null>(
    null
  );

  const ownedTickers = useMemo(() => {
    const set = new Set<string>();
    for (const pos of portfolioSummary.positions) {
      if (pos.cantidad <= 0) continue;
      set.add(pos.asset.ticker.toUpperCase());
      if (pos.asset.ticker_usa) set.add(pos.asset.ticker_usa.toUpperCase());
    }
    return set;
  }, [portfolioSummary.positions]);

  const applySavedRadarMeta = useCallback((val?: SavedValuation | null) => {
    setValuationNote(val?.notas ?? "");
    setThesisState(val?.estado_tesis ?? "RADAR");
    setConviction(val?.conviccion ?? "");
    setMoatManual(val?.moat_manual ?? "");
    setExternalRefSource(val?.referencia_fuente ?? "Morningstar");
    setExternalRefUsdInput(
      val?.fair_value_referencia_usd !== null &&
        val?.fair_value_referencia_usd !== undefined
        ? String(val.fair_value_referencia_usd)
        : ""
    );
    setIsFavorite(Boolean(val?.es_favorito));
  }, []);

  const refreshRadarPrices = useCallback(
    async (forceRefresh = false, customTickers?: string[]) => {
      const tickers =
        customTickers ??
        Array.from(new Set(valuations.map((v) => v.ticker.toUpperCase())));
      if (tickers.length === 0) return;
      setRadarPricesLoading(true);
      try {
        const res = await fetch("/api/investments/valuation-prices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tickers, forceRefresh }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          ok?: boolean;
          prices?: Record<string, LiveTickerPrice>;
          fetchedAt?: string;
        };
        if (json.prices) {
          setLivePrices((prev) => ({ ...prev, ...json.prices }));
          setLastRadarPricesAt(json.fetchedAt ?? new Date().toISOString());
          if (forceRefresh) {
            showToast("Precios live del radar actualizados.");
          }
        }
      } catch {
        if (forceRefresh) {
          showToast("No pudimos actualizar los precios live del radar.", "error");
        }
      } finally {
        setRadarPricesLoading(false);
      }
    },
    [valuations, showToast]
  );

  const valuationTickersKey = useMemo(
    () =>
      Array.from(new Set(valuations.map((v) => v.ticker.toUpperCase())))
        .sort()
        .join(","),
    [valuations]
  );
  useEffect(() => {
    if (!valuationTickersKey) return;
    const tickers = valuationTickersKey.split(",").filter(Boolean);
    void refreshRadarPrices(false, tickers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valuationTickersKey]);

  const matchedOption = useMemo(
    () =>
      quickOptions.find(
        (o) =>
          o.tickerUsa === activeTicker.toUpperCase() ||
          o.tickerCedear === activeTicker.toUpperCase()
      ) ?? null,
    [quickOptions, activeTicker]
  );

  const applySnapshotDefaults = useCallback(
    (snap: CompanyFundamentalsSnapshot, forcedProfile?: FairValueProfile) => {
      const nextProfile = forcedProfile ?? snap.detectedProfile;
      setProfile(nextProfile);
      setOpInputs(deriveAutoOperativeInputs(snap));
      setBankInputs(deriveAutoBankInputs(snap));
      setEtfInputs(deriveAutoEtfInputs(snap));
    },
    []
  );

  const fetchFundamentals = useCallback(
    async (
      rawTicker: string,
      forceRefresh = false,
      savedToRestore?: SavedValuation | null
    ) => {
      const clean = rawTicker.trim().toUpperCase();
      if (!clean) return;

      const known = quickOptions.find(
        (o) => o.tickerUsa === clean || o.tickerCedear === clean
      );
      const tickerUsa = known?.tickerUsa ?? clean;

      setActiveTicker(tickerUsa);
      setTickerInput(tickerUsa);
      setLoading(true);
      setFetchError(null);

      try {
        const res = await fetch("/api/investments/fundamentals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tickerUsa, forceRefresh }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          snapshot?: CompanyFundamentalsSnapshot;
          error?: string;
        };

        if (!res.ok || !json.snapshot) {
          setFetchError(
            json.error ?? `No pudimos cargar los balances de ${tickerUsa}.`
          );
          return;
        }

        const snap = json.snapshot;
        setSnapshot(snap);
        setLivePrices((prev) => ({
          ...prev,
          [snap.ticker.toUpperCase()]: {
            price: snap.currentPrice,
            changePct: snap.dayChangePct,
            updatedAt: snap.fetchedAt,
          },
        }));

        if (savedToRestore && savedToRestore.inputs_json) {
          const savedProfile = savedToRestore.valuation_profile;
          setProfile(savedProfile);
          applySavedRadarMeta(savedToRestore);
          const autoOp = deriveAutoOperativeInputs(snap);
          const autoBank = deriveAutoBankInputs(snap);
          const autoEtf = deriveAutoEtfInputs(snap);
          const rawSaved = savedToRestore.inputs_json as Record<string, unknown>;

          if (savedProfile === "OPERATIVA") {
            setOpInputs({
              ...autoOp,
              ...(rawSaved as Partial<OperativeValuationInputs>),
              currentPrice: snap.currentPrice,
            });
            setBankInputs(autoBank);
            setEtfInputs(autoEtf);
          } else if (savedProfile === "BANCO") {
            setOpInputs(autoOp);
            setBankInputs({
              ...autoBank,
              ...(rawSaved as Partial<BankValuationInputs>),
              currentPrice: snap.currentPrice,
            });
            setEtfInputs(autoEtf);
          } else {
            setOpInputs(autoOp);
            setBankInputs(autoBank);
            setEtfInputs({
              ...autoEtf,
              ...(rawSaved as Partial<EtfValuationInputs>),
              currentPrice: snap.currentPrice,
            });
          }
        } else {
          const existingSaved = valuations.find((v) => v.ticker === tickerUsa);
          applySavedRadarMeta(existingSaved ?? null);
          applySnapshotDefaults(snap, known?.profile);
        }
      } catch {
        setFetchError("Error de red consultando los balances del activo.");
      } finally {
        setLoading(false);
      }
    },
    [applySavedRadarMeta, applySnapshotDefaults, quickOptions, valuations]
  );

  useEffect(() => {
    const requested = initialTicker?.trim().toUpperCase();
    if (requested) {
      const savedMatch = valuations.find(
        (v) => v.ticker.toUpperCase() === requested
      );
      void fetchFundamentals(requested, false, savedMatch);
      return;
    }

    const initial = valuations[0];
    if (initial) {
      void fetchFundamentals(initial.ticker, false, initial);
    } else {
      void fetchFundamentals("MELI", false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTicker]);

  const opResult = useMemo(
    () => (opInputs ? calculateOperativeValuation(opInputs) : null),
    [opInputs]
  );
  const bankResult = useMemo(
    () => (bankInputs ? calculateBankValuation(bankInputs) : null),
    [bankInputs]
  );
  const etfResult = useMemo(
    () => (etfInputs ? calculateEtfValuation(etfInputs) : null),
    [etfInputs]
  );

  const quality = useMemo(
    () => (snapshot ? calculateQualityMoatScore(snapshot, profile) : null),
    [snapshot, profile]
  );

  const piotroski = useMemo(
    () => (snapshot ? calculatePiotroskiFScore(snapshot, profile) : null),
    [snapshot, profile]
  );

  const countryTax = useMemo(
    () => getCountryDividendTaxInfo(snapshot?.country),
    [snapshot?.country]
  );

  const parsedExternalRefUsd = useMemo(() => {
    const trimmed = externalRefUsdInput.trim().replace(",", ".");
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }, [externalRefUsdInput]);

  const activeSummary = useMemo(() => {
    if (profile === "OPERATIVA" && opResult && opInputs) {
      return {
        valid: opResult.valid,
        error: opResult.error,
        currentPrice: opInputs.currentPrice,
        fairValue: opResult.fairValuePerShare,
        overvaluedThreshold: opResult.overvaluedThreshold,
        fairValueCons: opResult.scenarios[0]?.fairValuePerShare ?? null,
        fairValueOpt: opResult.scenarios[2]?.fairValuePerShare ?? null,
        marginOfSafety: opResult.marginOfSafety,
        upsidePotential: opResult.upsidePotential,
        meetsTargetMoS: opResult.meetsTargetMoS,
        targetMoS: opInputs.targetMoS,
        projectedCAGR: opResult.projectedCAGR,
        projectedPriceYear10: opResult.projectedPriceYear10,
        warnings: opResult.warnings,
      };
    }
    if (profile === "BANCO" && bankResult && bankInputs) {
      return {
        valid: bankResult.valid,
        error: bankResult.error,
        currentPrice: bankInputs.currentPrice,
        fairValue: bankResult.fairValuePerShare,
        overvaluedThreshold: bankResult.overvaluedThreshold,
        fairValueCons: bankResult.scenarios[0]?.fairValuePerShare ?? null,
        fairValueOpt: bankResult.scenarios[2]?.fairValuePerShare ?? null,
        marginOfSafety: bankResult.marginOfSafety,
        upsidePotential: bankResult.upsidePotential,
        meetsTargetMoS: bankResult.meetsTargetMoS,
        targetMoS: bankInputs.targetMoS,
        projectedCAGR: bankResult.expectedAnnualReturn,
        projectedPriceYear10: null,
        warnings: bankResult.warnings,
      };
    }
    if (profile === "ETF" && etfResult && etfInputs) {
      return {
        valid: etfResult.valid,
        error: etfResult.error,
        currentPrice: etfInputs.currentPrice,
        fairValue: etfResult.fairValuePerShare,
        overvaluedThreshold: etfResult.overvaluedThreshold,
        fairValueCons: null,
        fairValueOpt: null,
        marginOfSafety: etfResult.marginOfSafety,
        upsidePotential: etfResult.upsidePotential,
        meetsTargetMoS: etfResult.meetsTargetMoS,
        targetMoS: etfInputs.targetMoS,
        projectedCAGR: etfResult.expectedNominalReturn,
        projectedPriceYear10: null,
        warnings: etfResult.warnings,
      };
    }
    return null;
  }, [profile, opResult, opInputs, bankResult, bankInputs, etfResult, etfInputs]);

  const handleSaveValuation = async () => {
    if (!snapshot || !activeSummary || !activeSummary.valid || !quality) {
      showToast("Necesitás una valuación válida para guardar.", "error");
      return;
    }
    setSaving(true);
    try {
      const activeInputs =
        profile === "OPERATIVA"
          ? opInputs
          : profile === "BANCO"
            ? bankInputs
            : etfInputs;

      await saveValuation({
        ticker: snapshot.ticker,
        ticker_cedear: matchedOption?.tickerCedear ?? null,
        nombre: snapshot.companyName,
        valuation_profile: profile,
        ratio_cedear: matchedOption?.ratioCedear ?? null,
        sector: snapshot.sector,
        pais: snapshot.country ?? null,
        moneda_analisis: snapshot.tradingCurrency,
        precio_actual_usd: activeSummary.currentPrice,
        fair_value_usd: activeSummary.fairValue,
        fair_value_conservador_usd: activeSummary.fairValueCons,
        fair_value_optimista_usd: activeSummary.fairValueOpt,
        fair_value_referencia_usd: parsedExternalRefUsd,
        referencia_fuente: parsedExternalRefUsd
          ? externalRefSource.trim() || "Externa"
          : null,
        estado_tesis: thesisState,
        conviccion: conviction || null,
        moat_manual: moatManual || null,
        es_favorito: isFavorite,
        margen_seguridad_pct: Number(
          (activeSummary.marginOfSafety * 100).toFixed(2)
        ),
        upside_pct: Number((activeSummary.upsidePotential * 100).toFixed(2)),
        cagr_proyectado_pct:
          activeSummary.projectedCAGR !== null
            ? Number((activeSummary.projectedCAGR * 100).toFixed(2))
            : null,
        quality_score: quality.score,
        quality_label: quality.label,
        inputs_json: (activeInputs ?? {}) as unknown as Record<string, unknown>,
        fundamentals_snapshot_json: {
          country: snapshot.country ?? null,
          revenueTTM: snapshot.revenueTTM,
          trailingPE: snapshot.trailingPE,
          beta: snapshot.beta,
          trailingEps: snapshot.trailingEps,
          roe: snapshot.roe,
          roic: snapshot.roic,
          dividendYield: snapshot.dividendYield,
          payoutRatio: snapshot.payoutRatio,
          targetMeanPriceWallStreet: snapshot.targetMeanPriceWallStreet,
          piotroskiScore: piotroski?.score ?? null,
          piotroskiEvaluated: piotroski?.evaluatedCount ?? null,
          fetchedAt: snapshot.fetchedAt,
        },
        notas: valuationNote.trim() || null,
      });
    } finally {
      setSaving(false);
    }
  };

  const cclRate = latestRatesMap.CCL || 1200;
  const mepRate = latestRatesMap.MEP || 1180;
  const cclMepRatio = mepRate > 0 ? cclRate / mepRate : 1;
  const ratioCedear = matchedOption?.ratioCedear ?? null;

  const inputClass =
    "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-1.5 font-mono-num text-xs text-[#111318] outline-none transition focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]";

  return (
    <div className="space-y-5">
      {/* BARRA DE BÚSQUEDA + SELECTOR DE PERFIL */}
      <Card>
        <CardContent className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void fetchFundamentals(tickerInput, false);
              }}
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#747b88]" />
                <input
                  type="text"
                  value={tickerInput}
                  onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
                  placeholder="Ticker Wall Street (ej. MELI, AAPL, JPM, SPY)"
                  className="w-full rounded-xl border border-[#e2dfd6] bg-[#faf9f6] py-2 pr-3 pl-9 font-mono-num text-xs font-semibold text-[#111318] uppercase outline-none transition focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                {loading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                Analizar
              </button>

              <button
                type="button"
                onClick={() => setShowQuickPicker((v) => !v)}
                className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] transition hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
              >
                {showQuickPicker ? "Ocultar lista" : "Elegir CEDEAR / ETF"}
              </button>

              {snapshot && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void fetchFundamentals(activeTicker, true)}
                  title="Refrescar balances y cotización desde Yahoo / SEC"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] transition hover:text-[#111318] disabled:opacity-50 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                  Refrescar
                </button>
              )}
            </form>

            {/* Selector de perfil de valuación */}
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/70 p-1 sm:w-72 dark:border-[#2a3446] dark:bg-[#171d29]">
              {(
                [
                  { id: "OPERATIVA" as const, label: "Operativa" },
                  { id: "BANCO" as const, label: "Banco / Fin." },
                  { id: "ETF" as const, label: "ETF" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProfile(tab.id)}
                  className={cn(
                    "rounded-lg py-1.5 text-xs font-semibold transition",
                    profile === tab.id
                      ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                      : "text-[#49505b] dark:text-[#9ca3af]"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {showQuickPicker && (
            <div className="grid max-h-52 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 sm:grid-cols-3 lg:grid-cols-5 dark:border-[#2a3446] dark:bg-[#171d29]/60">
              {quickOptions.map((opt) => (
                <button
                  key={opt.tickerUsa}
                  type="button"
                  onClick={() => {
                    setShowQuickPicker(false);
                    void fetchFundamentals(opt.tickerUsa, false);
                  }}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-left text-xs transition",
                    opt.tickerUsa === activeTicker
                      ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40"
                      : "border-[#e2dfd6] bg-white hover:border-indigo-300 dark:border-[#2a3446] dark:bg-[#11161f]"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                      {opt.tickerUsa}
                    </span>
                    <span className="text-[10px] font-medium text-[#747b88] dark:text-[#9ca3af]">
                      {opt.inPortfolio
                        ? "Cartera"
                        : opt.profile === "ETF"
                          ? "ETF"
                          : opt.profile === "BANCO"
                            ? "Banco"
                            : "CEDEAR"}
                    </span>
                  </div>
                  <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    {opt.nombre}
                  </p>
                </button>
              ))}
            </div>
          )}

          {fetchError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{fetchError}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* LOADING SKELETON INICIAL */}
      {loading && !snapshot && (
        <Card>
          <CardContent className="flex items-center justify-center gap-2.5 py-16 text-sm text-[#747b88]">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            Consultando balances reales de {activeTicker} (Yahoo Finance + SEC
            EDGAR)...
          </CardContent>
        </Card>
      )}

      {/* FICHA PRINCIPAL + TERMÓMETRO */}
      {snapshot && activeSummary && (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-1 divide-y divide-[#e2dfd6] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#1f2735]">
            <div className="flex flex-col justify-between gap-4 p-5 sm:p-6 lg:col-span-7">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-extrabold tracking-tight text-[#111318] sm:text-2xl dark:text-[#f3f4f6]">
                    {snapshot.companyName}
                  </h2>
                  <Badge variant="default" className="font-mono-num">
                    {snapshot.ticker}
                  </Badge>
                  {snapshot.exchange && (
                    <Badge variant="default">{snapshot.exchange}</Badge>
                  )}
                  {snapshot.sector && (
                    <Badge variant="info">{snapshot.sector}</Badge>
                  )}
                  {countryTax && (
                    <span
                      title={countryTax.note}
                      className={cn(
                        "inline-flex items-center rounded-full px-2 py-0.5 font-mono-num text-[11px] font-semibold",
                        countryTax.noUsWithholding
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-[#eceae3] text-[#49505b] dark:bg-[#1f2735] dark:text-[#d1d5db]"
                      )}
                    >
                      {countryTax.code}
                      {countryTax.withholdingPct !== null
                        ? ` · ${countryTax.withholdingPct}% div.`
                        : ""}
                    </span>
                  )}
                  {ratioCedear && (
                    <Badge variant="default" className="font-mono-num">
                      Ratio {ratioCedear}:1
                    </Badge>
                  )}
                </div>

                {/* Precio + Rango 52 semanas */}
                <div className="flex flex-wrap items-end justify-between gap-4 pt-1">
                  <div>
                    <div className="flex items-baseline gap-2.5">
                      <span className="font-mono-num text-3xl font-extrabold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(activeSummary.currentPrice, "USD")}
                      </span>
                      {snapshot.dayChangePct !== null && (
                        <span
                          className={cn(
                            "font-mono-num text-xs font-bold",
                            snapshot.dayChangePct >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          {snapshot.dayChangePct >= 0 ? "+" : ""}
                          {snapshot.dayChangePct.toFixed(2)}% hoy
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Fuentes: {snapshot.sources.join(" + ")}
                      {snapshot.fxConverted
                        ? ` · Balance en ${snapshot.reportCurrency} convertido a ${snapshot.tradingCurrency}`
                        : ""}
                    </p>
                  </div>

                  {snapshot.fiftyTwoWeekLow &&
                    snapshot.fiftyTwoWeekHigh &&
                    snapshot.fiftyTwoWeekHigh > snapshot.fiftyTwoWeekLow && (
                      <div className="min-w-[180px] space-y-1">
                        <div className="flex items-center justify-between font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          <span>
                            {formatMoney(snapshot.fiftyTwoWeekLow, "USD")}
                          </span>
                          <span className="font-sans text-[10px]">
                            rango 52 sem.
                          </span>
                          <span>
                            {formatMoney(snapshot.fiftyTwoWeekHigh, "USD")}
                          </span>
                        </div>
                        <div className="relative h-1.5 w-full rounded-full bg-[#e2dfd6] dark:bg-[#2a3446]">
                          <div
                            style={{
                              left: `${Math.max(
                                0,
                                Math.min(
                                  100,
                                  ((activeSummary.currentPrice -
                                    snapshot.fiftyTwoWeekLow) /
                                    (snapshot.fiftyTwoWeekHigh -
                                      snapshot.fiftyTwoWeekLow)) *
                                    100
                                )
                              )}%`,
                            }}
                            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-indigo-600 shadow dark:border-[#11161f] dark:bg-indigo-400"
                          />
                        </div>
                      </div>
                    )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    Ingresos TTM
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatCompactUsd(snapshot.revenueTTM)}
                  </span>
                </div>
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    P/E actual / Fwd
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {snapshot.trailingPE
                      ? `${snapshot.trailingPE.toFixed(1)}x`
                      : "—"}
                    {" / "}
                    {snapshot.forwardPE
                      ? `${snapshot.forwardPE.toFixed(1)}x`
                      : "—"}
                  </span>
                </div>
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    EPS (BPA) / Beta
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {snapshot.trailingEps !== null
                      ? formatMoney(snapshot.trailingEps, "USD")
                      : "—"}
                    {" · "}
                    {snapshot.beta !== null ? snapshot.beta.toFixed(2) : "—"}
                  </span>
                </div>
                <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <span className="block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    Consenso Wall St.
                  </span>
                  <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {snapshot.targetMeanPriceWallStreet
                      ? formatMoney(snapshot.targetMeanPriceWallStreet, "USD")
                      : "—"}
                  </span>
                </div>
              </div>

              {ratioCedear && activeSummary.valid && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/70 bg-indigo-50/40 px-3.5 py-2.5 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/25">
                  <span className="font-semibold text-indigo-950 dark:text-indigo-200">
                    Equivalencia CEDEAR (
                    {matchedOption?.tickerCedear ?? snapshot.ticker} ·{" "}
                    {ratioCedear}:1)
                  </span>
                  <span className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    Fair Value:{" "}
                    <strong>
                      {formatMoney(
                        (activeSummary.fairValue / ratioCedear) * cclRate,
                        "ARS"
                      )}
                    </strong>{" "}
                    ·{" "}
                    <strong>
                      {formatMoney(
                        (activeSummary.fairValue / ratioCedear) * cclMepRatio,
                        "USD"
                      )}
                    </strong>{" "}
                    <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      (CCL ${cclRate.toLocaleString("es-AR")})
                    </span>
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-5">
              {activeSummary.valid ? (
                <ValuationThermometer
                  currentPrice={activeSummary.currentPrice}
                  fairValue={activeSummary.fairValue}
                  overvaluedThreshold={activeSummary.overvaluedThreshold}
                  marginOfSafety={activeSummary.marginOfSafety}
                  upsidePotential={activeSummary.upsidePotential}
                  meetsTargetMoS={activeSummary.meetsTargetMoS}
                  targetMoS={activeSummary.targetMoS}
                  projectedCAGR={activeSummary.projectedCAGR}
                  projectedPriceYear10={activeSummary.projectedPriceYear10}
                  externalRefUsd={parsedExternalRefUsd}
                  externalRefSource={externalRefSource}
                />
              ) : (
                <div className="flex h-full flex-col justify-center gap-2 bg-[#faf9f6]/75 p-5 text-xs dark:bg-[#171d29]/50">
                  <Badge variant="danger" className="w-fit">
                    Supuestos inválidos
                  </Badge>
                  <p className="font-semibold text-rose-700 dark:text-rose-400">
                    {activeSummary.error ??
                      "Completá los datos del balance o ajustá los supuestos para calcular el Fair Value."}
                  </p>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {quality && (
        <QualityMoatPanel
          quality={quality}
          warnings={activeSummary?.warnings ?? []}
        />
      )}

      {snapshot && (
        <FairValueRatiosPanel snapshot={snapshot} profile={profile} />
      )}

      {/* WORKSPACE INTERACTIVO */}
      {snapshot && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Supuestos (
                  {profile === "OPERATIVA"
                    ? "DCF 2 etapas"
                    : profile === "BANCO"
                      ? "P/B + ROE"
                      : "Múltiplo ETF"}
                  )
                </h3>
              </div>
              <button
                type="button"
                onClick={() => applySnapshotDefaults(snapshot, profile)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1 text-[11px] font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
              >
                <RotateCcw className="h-3 w-3" />
                Modo Auto
              </button>
            </CardHeader>

            <CardContent className="space-y-4">
              {profile === "OPERATIVA" && opInputs && (
                <OperativeInputsFields
                  opInputs={opInputs}
                  setOpInputs={setOpInputs}
                  showBalanceOverride={showBalanceOverride}
                  setShowBalanceOverride={setShowBalanceOverride}
                  inputClass={inputClass}
                />
              )}

              {profile === "BANCO" && bankInputs && (
                <BankInputsFields
                  bankInputs={bankInputs}
                  setBankInputs={setBankInputs}
                  inputClass={inputClass}
                />
              )}

              {profile === "ETF" && etfInputs && (
                <EtfInputsFields
                  etfInputs={etfInputs}
                  setEtfInputs={setEtfInputs}
                  inputClass={inputClass}
                />
              )}

              {/* TESIS, REFERENCIA EXTERNA Y GUARDADO */}
              <div className="space-y-3 border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    Clasificación y referencia externa
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsFavorite((v) => !v)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition",
                      isFavorite
                        ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                        : "border-[#e2dfd6] bg-[#faf9f6] text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]"
                    )}
                  >
                    <Star
                      className={cn(
                        "h-3 w-3",
                        isFavorite && "fill-amber-400 text-amber-500"
                      )}
                    />
                    {isFavorite ? "Favorito" : "Marcar ★"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/60 p-1 text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]">
                  {(
                    [
                      { id: "COMPRAR", label: "Comprar" },
                      { id: "RADAR", label: "Radar" },
                      { id: "DESCARTADA", label: "Pasar" },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setThesisState(st.id)}
                      className={cn(
                        "rounded-lg py-1 font-semibold transition",
                        thesisState === st.id
                          ? st.id === "COMPRAR"
                            ? "bg-emerald-600 text-white"
                            : st.id === "RADAR"
                              ? "bg-amber-500 text-white"
                              : "bg-[#49505b] text-white"
                          : "text-[#49505b] dark:text-[#9ca3af]"
                      )}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Convicción
                    </label>
                    <select
                      value={conviction}
                      onChange={(e) =>
                        setConviction(
                          e.target.value as ValuationConviction | ""
                        )
                      }
                      className={inputClass}
                    >
                      <option value="">Sin definir</option>
                      <option value="ALTA">Alta</option>
                      <option value="MEDIA">Media</option>
                      <option value="BAJA">Baja</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Moat (ventaja)
                    </label>
                    <select
                      value={moatManual}
                      onChange={(e) =>
                        setMoatManual(e.target.value as ValuationMoat | "")
                      }
                      className={inputClass}
                    >
                      <option value="">Sin definir</option>
                      <option value="AMPLIO">Amplio</option>
                      <option value="ESTRECHO">Estrecho</option>
                      <option value="NINGUNO">Ninguno</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Fuente externa
                      <InfoTip text="Opcional: anotá el Fair Value que viste en Morningstar, GuruFocus o RGG para compararlo en vivo contra tu modelo." />
                    </label>
                    <select
                      value={externalRefSource}
                      onChange={(e) => setExternalRefSource(e.target.value)}
                      className={inputClass}
                    >
                      <option value="Morningstar">Morningstar</option>
                      <option value="GuruFocus">GuruFocus</option>
                      <option value="RGG">RGG</option>
                      <option value="Otra">Otra referencia</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      FV Referencia (U$S)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={externalRefUsdInput}
                      onChange={(e) => setExternalRefUsdInput(e.target.value)}
                      placeholder="Opcional"
                      className={inputClass}
                    />
                  </div>
                </div>

                <label className="block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Nota breve de tu tesis (opcional)
                </label>
                <textarea
                  rows={2}
                  value={valuationNote}
                  onChange={(e) => setValuationNote(e.target.value)}
                  placeholder="Ej: Margen temporalmente bajo por inversión logística; vigilar próximo trimestre."
                  className="w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] outline-none focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                />
                <button
                  type="button"
                  disabled={saving || !activeSummary?.valid}
                  onClick={() => void handleSaveValuation()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-40 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Guardar valuación de {snapshot.ticker}
                </button>
              </div>
            </CardContent>
          </Card>

          <div className="space-y-5 lg:col-span-7">
            {profile === "OPERATIVA" &&
              opResult &&
              opResult.valid &&
              opInputs && (
                <OperativeResultsColumn
                  opResult={opResult}
                  opInputs={opInputs}
                  showProjectionsTable={showProjectionsTable}
                  setShowProjectionsTable={setShowProjectionsTable}
                />
              )}

            {profile === "BANCO" && bankResult && bankResult.valid && (
              <BankResultsCard bankResult={bankResult} />
            )}

            {profile === "ETF" && etfResult && etfResult.valid && (
              <EtfResultsCard etfResult={etfResult} />
            )}
          </div>
        </div>
      )}

      <FairValueRadarSection
        valuations={valuations}
        livePrices={livePrices}
        pricesLoading={radarPricesLoading}
        lastPricesUpdatedAt={lastRadarPricesAt}
        ownedTickers={ownedTickers}
        cclRate={cclRate}
        activeTicker={activeTicker}
        onSelectValuation={(val) =>
          void fetchFundamentals(val.ticker, false, val)
        }
        onToggleFavorite={toggleValuationFavorite}
        onDeleteValuation={deleteValuation}
        onRefreshPrices={() => void refreshRadarPrices(true)}
      />
    </div>
  );
}
