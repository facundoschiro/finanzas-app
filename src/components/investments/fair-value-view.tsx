"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FairValueRadarSection } from "@/components/investments/fair-value-radar-section";
import { FairValueRatiosPanel } from "@/components/investments/fair-value-ratios-panel";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/primitives";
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
  QualityLabel,
  QualityPillarStatus,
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

function formatCompactUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e12) return `${sign}U$S ${(abs / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${sign}U$S ${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}U$S ${(abs / 1e6).toFixed(1)}M`;
  return `${sign}${formatMoney(abs, "USD")}`;
}

function formatPct(decimalVal: number, showPlus = false): string {
  const pct = decimalVal * 100;
  const sign = showPlus && pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

function InfoTip({ text }: { text: string }) {
  return (
    <span
      title={text}
      className="inline-flex cursor-help items-center text-[#747b88] transition hover:text-indigo-600 dark:text-[#9ca3af] dark:hover:text-indigo-400"
    >
      <HelpCircle className="h-3.5 w-3.5" />
    </span>
  );
}

function PillarDot({ status }: { status: QualityPillarStatus }) {
  const cls =
    status === "BUENO"
      ? "bg-emerald-500"
      : status === "REGULAR"
        ? "bg-amber-500"
        : "bg-rose-500";
  return <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", cls)} />;
}

function qualityBadgeVariant(
  label: QualityLabel
): "success" | "warning" | "danger" {
  if (label === "ALTA") return "success";
  if (label === "TRAMPA") return "danger";
  return "warning";
}

function qualityBadgeText(label: QualityLabel): string {
  if (label === "ALTA") return "Calidad Alta";
  if (label === "TRAMPA") return "Alerta Trampa de Valor";
  return "Calidad Aceptable";
}

function ValuationThermometer({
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

  // Posiciones relativas (0 = barato abajo, 100 = muy caro arriba)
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

export function FairValueView({ initialTicker }: { initialTicker?: string }) {
  const {
    assets,
    portfolioSummary,
    valuations,
    latestRatesMap,
    saveValuation,
    toggleValuationFavorite,
    deleteValuation,
    showToast,
  } = useInvestments();

  // Opciones rápidas combinando cartera del usuario + catálogo popular (CEDEARs, ETFs, Acciones US)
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
        tickerCedear: a.asset_class === "CEDEAR" || a.asset_class === "ETF" ? a.ticker : null,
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
        tickerCedear: seed.asset_class === "CEDEAR" || seed.asset_class === "ETF" ? seed.ticker : null,
        nombre: seed.nombre,
        ratioCedear: seed.ratio_cedear ?? null,
        profile: prof,
        inPortfolio: false,
      });
    }

    return Array.from(map.values());
  }, [assets]);

  const [tickerInput, setTickerInput] = useState("MELI");
  const [activeTicker, setActiveTicker] = useState("MELI");
  const [showQuickPicker, setShowQuickPicker] = useState(false);

  const [snapshot, setSnapshot] = useState<CompanyFundamentalsSnapshot | null>(
    null
  );
  const [profile, setProfile] = useState<FairValueProfile>("OPERATIVA");
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Inputs por perfil
  const [opInputs, setOpInputs] = useState<OperativeValuationInputs | null>(null);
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

  // Precios live para todas las valuaciones del Radar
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

  // Cargar precios live de las valuaciones guardadas al abrir o sumar nuevas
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

      // Resolver alias de CEDEAR (ej. BRKB -> BRK-B)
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
          // Inicializar todos los perfiles en Auto y pisar el guardado con el precio actual live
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

  // Cargar activo inicial (parámetro URL ?ticker=, última valuación guardada o MELI)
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

  // Resumen unificado del perfil activo (para Termómetro, CEDEAR equiv. y Guardar)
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

          {/* Lista rápida desplegable */}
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
                      {opt.inPortfolio ? "Cartera" : opt.profile === "ETF" ? "ETF" : opt.profile === "BANCO" ? "Banco" : "CEDEAR"}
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

      {/* FICHA PRINCIPAL + TERMÓMETRO ¿ESTÁ BARATA? */}
      {snapshot && activeSummary && (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-1 divide-y divide-[#e2dfd6] lg:grid-cols-12 lg:divide-x lg:divide-y-0 dark:divide-[#1f2735]">
            {/* IZQUIERDA: IDENTIDAD, PRECIO, RANGO 52 SEM Y EQUIVALENCIA CEDEAR */}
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

                  {/* Barra rango 52 semanas */}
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

              {/* Métricas rápidas del mercado */}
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
                    {snapshot.trailingPE ? `${snapshot.trailingPE.toFixed(1)}x` : "—"}
                    {" / "}
                    {snapshot.forwardPE ? `${snapshot.forwardPE.toFixed(1)}x` : "—"}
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

              {/* Equivalencia CEDEAR en $ y U$S (D) */}
              {ratioCedear && activeSummary.valid && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200/70 bg-indigo-50/40 px-3.5 py-2.5 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/25">
                  <span className="font-semibold text-indigo-950 dark:text-indigo-200">
                    Equivalencia CEDEAR ({matchedOption?.tickerCedear ?? snapshot.ticker} · {ratioCedear}:1)
                  </span>
                  <span className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                    Fair Value:{" "}
                    <strong>
                      {formatMoney((activeSummary.fairValue / ratioCedear) * cclRate, "ARS")}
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

            {/* DERECHA: TERMÓMETRO ¿ESTÁ BARATA? */}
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

      {/* CALIDAD DEL NEGOCIO (0-100) EN 4 PREGUNTAS + FILTRO ANTI-TRAMPA */}
      {quality && (
        <Card
          className={cn(
            quality.isValueTrapRisk &&
              "border-rose-300 dark:border-rose-800/80"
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

            {/* Alertas Anti-Trampa + Guardrails del motor */}
            {(quality.redFlags.length > 0 ||
              (activeSummary && activeSummary.warnings.length > 0)) && (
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
                      {(activeSummary?.warnings ?? []).map((w) => (
                        <li key={w}>{w}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* RADIOGRAFÍA DE RATIOS COMPLETOS, PAÍS/TAX, PIOTROSKI Y ALTMAN Z */}
      {snapshot && (
        <FairValueRatiosPanel snapshot={snapshot} profile={profile} />
      )}

      {/* WORKSPACE INTERACTIVO: SUPUESTOS (IZQUIERDA) + ESCENARIOS / MATRIZ 5×5 / FLUJOS (DERECHA) */}
      {snapshot && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* COLUMNA IZQUIERDA: SUPUESTOS EDITABLES */}
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Supuestos ({profile === "OPERATIVA" ? "DCF 2 etapas" : profile === "BANCO" ? "P/B + ROE" : "Múltiplo ETF"})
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
              {/* PERFIL OPERATIVA */}
              {profile === "OPERATIVA" && opInputs && (
                <>
                  {/* Margen normalizado */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label className="flex items-center gap-1.5 font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Margen normalizado (FCF)
                        <InfoTip text="Porcentaje de los ingresos que la empresa convierte en flujo de caja libre en un año normal. Evita distorsiones si hoy está reinvirtiendo fuerte." />
                      </label>
                      <span className="font-mono-num font-bold">
                        {(opInputs.normalizedMargin * 100).toFixed(1)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="45"
                      step="0.5"
                      value={Number((opInputs.normalizedMargin * 100).toFixed(1))}
                      onChange={(e) =>
                        setOpInputs({
                          ...opInputs,
                          normalizedMargin: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-indigo-600"
                    />
                  </div>

                  {/* Crecimiento años 1-5 y 6-10 */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label className="flex items-center gap-1 font-semibold text-[#49505b] dark:text-[#d1d5db]">
                          Crec. años 1–5
                          <InfoTip text="Tasa anual compuesta de crecimiento esperada para los próximos 5 años." />
                        </label>
                        <span className="font-mono-num font-bold">
                          {(opInputs.growthStage1 * 100).toFixed(1)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="-5"
                        max="35"
                        step="0.5"
                        value={Number((opInputs.growthStage1 * 100).toFixed(1))}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            growthStage1: Number(e.target.value) / 100,
                          })
                        }
                        className="w-full accent-indigo-600"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <label className="flex items-center gap-1 font-semibold text-[#49505b] dark:text-[#d1d5db]">
                          Crec. años 6–10
                          <InfoTip text="Crecimiento moderado en la segunda etapa a medida que el negocio madura." />
                        </label>
                        <span className="font-mono-num font-bold">
                          {(opInputs.growthStage2 * 100).toFixed(1)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="25"
                        step="0.5"
                        value={Number((opInputs.growthStage2 * 100).toFixed(1))}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            growthStage2: Number(e.target.value) / 100,
                          })
                        }
                        className="w-full accent-indigo-600"
                      />
                    </div>
                  </div>

                  {/* WACC y Tasa terminal */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        WACC / Descuento (%)
                        <InfoTip text="Tasa de retorno anual mínima que exigís por el riesgo de invertir en esta empresa (ej. 9% en EE.UU. estable, 10,5%-12% en emergentes)." />
                      </label>
                      <input
                        type="number"
                        step="0.15"
                        min="3"
                        max="25"
                        value={Number((opInputs.wacc * 100).toFixed(2))}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            wacc: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Tasa terminal (%)
                        <InfoTip text="Crecimiento perpetuo a partir del año 10. Por prudencia suele ir entre 1,5% y 3% (inflación/PBI largo plazo)." />
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min="0"
                        max="6"
                        value={Number((opInputs.terminalGrowth * 100).toFixed(2))}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            terminalGrowth: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {/* PER salida, Recompra/Dilución, Margen objetivo */}
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        PER año 10
                        <InfoTip text="Múltiplo P/E conservador al año 10 para estimar el CAGR compuesto." />
                      </label>
                      <input
                        type="number"
                        step="1"
                        min="5"
                        max="45"
                        value={opInputs.exitPER}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            exitPER: Math.max(1, Number(e.target.value) || 15),
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Recompra (%)
                        <InfoTip text="Positivo = recompra anual de acciones. Negativo = dilución (emite acciones)." />
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min="-15"
                        max="15"
                        value={Number((opInputs.buybackRate * 100).toFixed(2))}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            buybackRate: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        MoS obj. (%)
                        <InfoTip text="Margen de seguridad mínimo deseado antes de comprar (ej. 20% desarrollados, 30% emergentes)." />
                      </label>
                      <input
                        type="number"
                        step="5"
                        min="0"
                        max="60"
                        value={Math.round(opInputs.targetMoS * 100)}
                        onChange={(e) =>
                          setOpInputs({
                            ...opInputs,
                            targetMoS: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>

                  {/* Toggle Híbrido Fintech (ignorar caja/deuda neta) */}
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#171d29]">
                    <input
                      type="checkbox"
                      checked={Boolean(opInputs.ignoreNetDebt)}
                      onChange={(e) =>
                        setOpInputs({
                          ...opInputs,
                          ignoreNetDebt: e.target.checked,
                        })
                      }
                      className="mt-0.5 h-4 w-4 rounded accent-indigo-600"
                    />
                    <span>
                      <strong className="block font-semibold text-[#111318] dark:text-[#f3f4f6]">
                        Ignorar caja / deuda neta (híbrido Fintech)
                      </strong>
                      <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        Útil en empresas con brazo crediticio (ej. MELI, PYPL)
                        donde la deuda fondea préstamos.
                      </span>
                    </span>
                  </label>

                  {/* Override manual de datos del balance */}
                  <div className="border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
                    <button
                      type="button"
                      onClick={() => setShowBalanceOverride((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                    >
                      {showBalanceOverride ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Editar datos del balance (en millones de U$S)
                    </button>

                    {showBalanceOverride && (
                      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="mb-1 block text-[11px] text-[#747b88]">
                            Ingresos TTM ($M)
                          </label>
                          <input
                            type="number"
                            step="10"
                            value={Math.round(opInputs.revenueTTM / 1e6)}
                            onChange={(e) =>
                              setOpInputs({
                                ...opInputs,
                                revenueTTM:
                                  Math.max(0, Number(e.target.value) || 0) * 1e6,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#747b88]">
                            Acciones diluidas (M)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={Number((opInputs.dilutedShares / 1e6).toFixed(2))}
                            onChange={(e) =>
                              setOpInputs({
                                ...opInputs,
                                dilutedShares:
                                  Math.max(0, Number(e.target.value) || 0) * 1e6,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#747b88]">
                            Caja y equiv. ($M)
                          </label>
                          <input
                            type="number"
                            step="10"
                            value={Math.round(opInputs.cashAndEquivalents / 1e6)}
                            onChange={(e) =>
                              setOpInputs({
                                ...opInputs,
                                cashAndEquivalents:
                                  Math.max(0, Number(e.target.value) || 0) * 1e6,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] text-[#747b88]">
                            Deuda total ($M)
                          </label>
                          <input
                            type="number"
                            step="10"
                            value={Math.round(opInputs.totalDebt / 1e6)}
                            onChange={(e) =>
                              setOpInputs({
                                ...opInputs,
                                totalDebt:
                                  Math.max(0, Number(e.target.value) || 0) * 1e6,
                              })
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* PERFIL BANCO / FINANCIERA */}
              {profile === "BANCO" && bankInputs && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Valor Libros / acc. (U$S)
                        <InfoTip text="Patrimonio neto dividido acciones (Book Value per Share). Base de valoración para bancos." />
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={bankInputs.bookValuePerShare}
                        onChange={(e) =>
                          setBankInputs({
                            ...bankInputs,
                            bookValuePerShare: Math.max(
                              0,
                              Number(e.target.value) || 0
                            ),
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        ROE sostenible (%)
                        <InfoTip text="Rentabilidad promedio sobre el patrimonio neto a lo largo del ciclo económico." />
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={Number((bankInputs.sustainableRoe * 100).toFixed(2))}
                        onChange={(e) =>
                          setBankInputs({
                            ...bankInputs,
                            sustainableRoe: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Costo de capital Ke (%)
                        <InfoTip text="Retorno anual mínimo exigido al capital propio del banco." />
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        value={Number((bankInputs.costOfEquity * 100).toFixed(2))}
                        onChange={(e) =>
                          setBankInputs({
                            ...bankInputs,
                            costOfEquity: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Crecimiento perpetuo (%)
                        <InfoTip text="Crecimiento de largo plazo del patrimonio y utilidades." />
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        value={Number((bankInputs.perpetualGrowth * 100).toFixed(2))}
                        onChange={(e) =>
                          setBankInputs({
                            ...bankInputs,
                            perpetualGrowth: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Dividend yield (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={Number((bankInputs.dividendYield * 100).toFixed(2))}
                        onChange={(e) =>
                          setBankInputs({
                            ...bankInputs,
                            dividendYield: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        MoS objetivo (%)
                      </label>
                      <input
                        type="number"
                        step="5"
                        value={Math.round(bankInputs.targetMoS * 100)}
                        onChange={(e) =>
                          setBankInputs({
                            ...bankInputs,
                            targetMoS: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* PERFIL ETF */}
              {profile === "ETF" && etfInputs && (
                <div className="space-y-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        P/E actual del índice
                        <InfoTip text="Múltiplo precio/ganancias actual de las empresas que componen el ETF." />
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={etfInputs.currentPE}
                        onChange={(e) =>
                          setEtfInputs({
                            ...etfInputs,
                            currentPE: Math.max(0.1, Number(e.target.value) || 20),
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        P/E histórico referencia
                        <InfoTip text="P/E razonable de largo plazo del índice (ej. ~19x S&P 500, ~25x Nasdaq 100)." />
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={etfInputs.referencePE}
                        onChange={(e) =>
                          setEtfInputs({
                            ...etfInputs,
                            referencePE: Math.max(0.1, Number(e.target.value) || 19),
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Dividend yield (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        value={Number((etfInputs.dividendYield * 100).toFixed(2))}
                        onChange={(e) =>
                          setEtfInputs({
                            ...etfInputs,
                            dividendYield: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Crec. ganancias est. (%)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        value={Number(
                          (etfInputs.expectedEarningsGrowth * 100).toFixed(2)
                        )}
                        onChange={(e) =>
                          setEtfInputs({
                            ...etfInputs,
                            expectedEarningsGrowth:
                              (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Expense ratio (%)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={Number((etfInputs.expenseRatio * 100).toFixed(3))}
                        onChange={(e) =>
                          setEtfInputs({
                            ...etfInputs,
                            expenseRatio: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        Inflación USD est. (%)
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        value={Number((etfInputs.inflationUsd * 100).toFixed(2))}
                        onChange={(e) =>
                          setEtfInputs({
                            ...etfInputs,
                            inflationUsd: (Number(e.target.value) || 0) / 100,
                          })
                        }
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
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

                {/* Estado de tesis */}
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

                {/* Convicción + Moat manual */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Convicción
                    </label>
                    <select
                      value={conviction}
                      onChange={(e) =>
                        setConviction(e.target.value as ValuationConviction | "")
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

                {/* Fair Value externo opcional (Morningstar / GuruFocus / RGG) */}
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

          {/* COLUMNA DERECHA: ESCENARIOS + SENSIBILIDAD 5×5 + FLUJOS */}
          <div className="space-y-5 lg:col-span-7">
            {/* RESULTADOS PERFIL OPERATIVA */}
            {profile === "OPERATIVA" && opResult && opResult.valid && opInputs && (
              <>
                {/* 3 ESCENARIOS AUTOMÁTICOS */}
                <Card>
                  <CardHeader className="pb-2">
                    <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                      Escenarios automáticos (DCF 2 etapas + CAGR 10 años)
                    </h3>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {opResult.scenarios.map((sc) => (
                      <div
                        key={sc.label}
                        className={cn(
                          "rounded-xl border p-3 text-xs",
                          sc.label === "Base"
                            ? "border-indigo-300 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/30"
                            : "border-[#e2dfd6] bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#171d29]"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {sc.label}
                          </span>
                          <span className="font-mono-num text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            WACC {(sc.wacc * 100).toFixed(1)}%
                          </span>
                        </div>
                        <p className="font-mono-num mt-1.5 text-base font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                          {formatMoney(sc.fairValuePerShare, "USD")}
                        </p>
                        <p
                          className={cn(
                            "font-mono-num mt-0.5 text-[11px] font-semibold",
                            sc.marginOfSafety >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-600 dark:text-rose-400"
                          )}
                        >
                          MoS {formatPct(sc.marginOfSafety, true)} · CAGR{" "}
                          {formatPct(sc.projectedCAGR)}
                        </p>
                        <p className="font-mono-num mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          g1 {(sc.growthStage1 * 100).toFixed(1)}% · margen{" "}
                          {(sc.normalizedMargin * 100).toFixed(1)}%
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>

                {/* MATRIZ DE SENSIBILIDAD 5×5 */}
                <Card>
                  <CardHeader className="pb-2">
                    <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                      Matriz de sensibilidad 5×5 (WACC vs. Crecimiento años 1–5)
                    </h3>
                    <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                      Verde = Fair Value por encima del precio actual (
                      {formatMoney(opInputs.currentPrice, "USD")}). Celda
                      destacada = escenario Base.
                    </p>
                  </CardHeader>
                  <CardContent>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-center text-[11px]">
                        <thead>
                          <tr>
                            <th className="border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1.5 text-left font-semibold text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]">
                              WACC \ g1
                            </th>
                            {opResult.sensitivity.growthValues.map((g, i) => (
                              <th
                                key={i}
                                className="font-mono-num border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1.5 font-semibold text-[#49505b] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db]"
                              >
                                {(g * 100).toFixed(1)}%
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {opResult.sensitivity.rows.map((row, rIdx) => (
                            <tr key={rIdx}>
                              <td className="font-mono-num border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1.5 text-left font-semibold text-[#49505b] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#d1d5db]">
                                {(
                                  opResult.sensitivity.waccValues[rIdx] * 100
                                ).toFixed(2)}
                                %
                              </td>
                              {row.map((cell, cIdx) => {
                                const mos = cell.marginOfSafety;
                                const bg =
                                  cell.fairValuePerShare === null
                                    ? "bg-[#f5f4f0] text-[#747b88] dark:bg-[#171d29]"
                                    : mos !== null && mos >= opInputs.targetMoS
                                      ? "bg-emerald-50 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
                                      : mos !== null && mos >= 0
                                        ? "bg-emerald-50/40 text-[#111318] dark:bg-emerald-950/20 dark:text-[#f3f4f6]"
                                        : "bg-rose-50/60 text-rose-900 dark:bg-rose-950/35 dark:text-rose-300";
                                return (
                                  <td
                                    key={cIdx}
                                    className={cn(
                                      "font-mono-num border border-[#e2dfd6] px-2 py-1.5 dark:border-[#1f2735]",
                                      bg,
                                      cell.isBase &&
                                        "font-extrabold ring-2 ring-inset ring-indigo-500"
                                    )}
                                  >
                                    {cell.fairValuePerShare !== null
                                      ? formatMoney(cell.fairValuePerShare, "USD")
                                      : "—"}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                {/* GRÁFICO DE FLUJOS PROYECTADOS + PUENTE EV -> EQUITY */}
                <Card>
                  <CardHeader className="pb-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                          Flujos de caja proyectados (10 años)
                        </h3>
                        <p className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          EV {formatCompactUsd(opResult.enterpriseValue)} · Peso
                          Valor Terminal{" "}
                          {(opResult.terminalValueWeight * 100).toFixed(0)}% ·
                          Equity {formatCompactUsd(opResult.equityValue)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowProjectionsTable((v) => !v)}
                        className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {showProjectionsTable ? "Ocultar tabla" : "Ver tabla"}
                      </button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="h-52 w-full">
                      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <BarChart
                          data={opResult.projections.map((p) => ({
                            year: `A${p.year}`,
                            fcfM: Number((p.fcf / 1e6).toFixed(1)),
                            pvM: Number((p.presentValue / 1e6).toFixed(1)),
                          }))}
                          margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="var(--border-subtle)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="year"
                            tick={{ fontSize: 11, fill: "#747b88" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            tickFormatter={(v) => `$${v}M`}
                            tick={{ fontSize: 11, fill: "#747b88" }}
                            axisLine={false}
                            tickLine={false}
                            width={68}
                          />
                          <Tooltip
                            formatter={(val, name) => [
                              `U$S ${Number(val).toLocaleString("es-AR")}M`,
                              name === "fcfM"
                                ? "FCF proyectado"
                                : "Valor presente",
                            ]}
                            contentStyle={{
                              borderRadius: "12px",
                              border: "1px solid var(--border-subtle)",
                              backgroundColor: "var(--bg-surface)",
                              color: "var(--text-primary)",
                              fontSize: "12px",
                            }}
                          />
                          <Bar
                            dataKey="fcfM"
                            fill="#4f46e5"
                            fillOpacity={0.3}
                            radius={[4, 4, 0, 0]}
                          />
                          <Bar
                            dataKey="pvM"
                            fill="#10b981"
                            fillOpacity={0.85}
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    {showProjectionsTable && (
                      <div className="overflow-x-auto rounded-xl border border-[#e2dfd6] dark:border-[#1f2735]">
                        <table className="w-full border-collapse text-right text-xs">
                          <thead>
                            <tr className="border-b border-[#e2dfd6] bg-[#faf9f6] text-[11px] text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29]">
                              <th className="px-3 py-2 text-left">Año</th>
                              <th className="px-3 py-2">Ingresos</th>
                              <th className="px-3 py-2">FCF proyectado</th>
                              <th className="px-3 py-2">Valor presente</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#e2dfd6] font-mono-num dark:divide-[#1f2735]">
                            {opResult.projections.map((p) => (
                              <tr key={p.year}>
                                <td className="px-3 py-1.5 text-left font-semibold">
                                  Año {p.year}
                                </td>
                                <td className="px-3 py-1.5">
                                  {formatCompactUsd(p.revenue)}
                                </td>
                                <td className="px-3 py-1.5">
                                  {formatCompactUsd(p.fcf)}
                                </td>
                                <td className="px-3 py-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                                  {formatCompactUsd(p.presentValue)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}

            {/* RESULTADOS PERFIL BANCO */}
            {profile === "BANCO" && bankResult && bankResult.valid && (
              <Card>
                <CardHeader className="pb-2">
                  <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    Valuación de Bancos (P/B Justificado por ROE)
                  </h3>
                  <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                    P/B actual{" "}
                    <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                      {bankResult.currentPB.toFixed(2)}x
                    </strong>{" "}
                    vs. P/B justificado{" "}
                    <strong className="font-mono-num text-indigo-700 dark:text-indigo-400">
                      {bankResult.justifiedPB.toFixed(2)}x
                    </strong>{" "}
                    · Retorno estimado{" "}
                    <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                      {formatPct(bankResult.expectedAnnualReturn)} anual
                    </strong>
                  </p>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {bankResult.scenarios.map((sc) => (
                    <div
                      key={sc.label}
                      className={cn(
                        "rounded-xl border p-3 text-xs",
                        sc.label === "Base"
                          ? "border-indigo-300 bg-indigo-50/50 dark:border-indigo-800 dark:bg-indigo-950/30"
                          : "border-[#e2dfd6] bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#171d29]"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold">{sc.label}</span>
                        <span className="font-mono-num text-[11px] text-[#747b88]">
                          P/B {sc.justifiedPB.toFixed(2)}x
                        </span>
                      </div>
                      <p className="font-mono-num mt-1.5 text-base font-extrabold">
                        {formatMoney(sc.fairValuePerShare, "USD")}
                      </p>
                      <p
                        className={cn(
                          "font-mono-num mt-0.5 text-[11px] font-semibold",
                          sc.marginOfSafety >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        )}
                      >
                        MoS {formatPct(sc.marginOfSafety, true)}
                      </p>
                      <p className="font-mono-num mt-1 text-[10px] text-[#747b88]">
                        ROE {(sc.roe * 100).toFixed(1)}% · Ke{" "}
                        {(sc.costOfEquity * 100).toFixed(1)}%
                      </p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* RESULTADOS PERFIL ETF */}
            {profile === "ETF" && etfResult && etfResult.valid && (
              <Card>
                <CardHeader className="pb-2">
                  <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    Análisis del ETF (Rendimiento esperado y costo acumulado)
                  </h3>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
                    <span className="block text-[11px] text-[#747b88]">
                      Earnings Yield (1/PE)
                    </span>
                    <span className="font-mono-num mt-1 block text-base font-extrabold">
                      {formatPct(etfResult.earningsYield)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
                    <span className="block text-[11px] text-[#747b88]">
                      Retorno nominal est.
                    </span>
                    <span className="font-mono-num mt-1 block text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                      {formatPct(etfResult.expectedNominalReturn)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
                    <span className="block text-[11px] text-[#747b88]">
                      Retorno real (sobre infl.)
                    </span>
                    <span className="font-mono-num mt-1 block text-base font-extrabold">
                      {formatPct(etfResult.expectedRealReturn)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 text-xs dark:border-[#1f2735] dark:bg-[#171d29]">
                    <span className="block text-[11px] text-[#747b88]">
                      Impacto comisiones 20a
                    </span>
                    <span className="font-mono-num mt-1 block text-base font-extrabold">
                      -{(etfResult.feeDrag20Y * 100).toFixed(1)}%
                    </span>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* RADAR LIVE DE VALUACIONES GUARDADAS (ESTILO RGG PLUS) */}
      <FairValueRadarSection
        valuations={valuations}
        livePrices={livePrices}
        pricesLoading={radarPricesLoading}
        lastPricesUpdatedAt={lastRadarPricesAt}
        ownedTickers={ownedTickers}
        cclRate={cclRate}
        activeTicker={activeTicker}
        onSelectValuation={(val) => void fetchFundamentals(val.ticker, false, val)}
        onToggleFavorite={toggleValuationFavorite}
        onDeleteValuation={deleteValuation}
        onRefreshPrices={() => void refreshRadarPrices(true)}
      />
    </div>
  );
}
