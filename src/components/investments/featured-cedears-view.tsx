"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  Briefcase,
  Check,
  Clock,
  Columns2,
  Eye,
  LayoutGrid,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Table2,
  Target,
  TrendingUp,
  X,
} from "lucide-react";
import { Badge, Card } from "@/components/ui/primitives";
import { useInvestments } from "@/context/investments-context";
import {
  FEATURED_CEDEARS_BY_TICKER,
  FEATURED_CEDEARS_RGG,
  FEATURED_USA_TICKERS,
} from "@/lib/investments/destacados-data";
import { evaluateFeaturedValuationLive } from "@/lib/investments/destacados-engine";
import { getCountryDividendTaxInfo } from "@/lib/investments/valuation-engine";
import { cn } from "@/lib/utils";
import type {
  FeaturedLiveEvaluation,
  LiveEntryZoneStatus,
  LiveTickerPrice,
  RggConvictionLevel,
  RggMoatRating,
} from "@/types/investments";
import { FeaturedCompareModal } from "./featured-compare-modal";
import { FeaturedDetailModal } from "./featured-detail-modal";
import {
  CONVICTION_META,
  ENTRY_STATUS_META,
  MOAT_META,
  WEIGHT_STATUS_META,
  buildOperatePresetForFeatured,
  computeTrancheProgressSegments,
  formatEntryActionText,
  formatFeaturedArs,
  formatFeaturedUsd,
  formatSignedPct,
  getMoSColorClass,
  getPillButtonClass,
} from "./featured-ui-helpers";

const WATCHLIST_STORAGE_KEY = "finanzas_rgg_destacados_watchlist_v1";

type PulseFilterKey =
  | "NONE"
  | "ZONA_COMPRA"
  | "PROXIMAS"
  | "CALIDAD_MAX"
  | "CON_CUPO";

type SortKey =
  | "cercania"
  | "mos_desc"
  | "rtp_desc"
  | "calidad"
  | "reciente"
  | "ticker";

interface FeaturedCedearsViewProps {
  initialCompareTickers?: string[];
  initialDetailTicker?: string;
}

export function FeaturedCedearsView({
  initialCompareTickers = [],
  initialDetailTicker,
}: FeaturedCedearsViewProps) {
  const {
    assets,
    portfolioSummary,
    latestRatesMap,
    openOperationModal,
    showToast,
  } = useInvestments();

  const [livePrices, setLivePrices] = useState<Record<string, LiveTickerPrice>>(
    {}
  );
  const [pricesLoading, setPricesLoading] = useState(false);
  const [lastFetchedAt, setLastFetchedAt] = useState<string | null>(null);

  // Filtros y vista
  const [pulseFilter, setPulseFilter] = useState<PulseFilterKey>("NONE");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<LiveEntryZoneStatus | "ALL">(
    "ALL"
  );
  const [moatFilter, setMoatFilter] = useState<RggMoatRating | "ALL">("ALL");
  const [convictionFilter, setConvictionFilter] = useState<
    RggConvictionLevel | "ALL"
  >("ALL");
  const [sectorFilter, setSectorFilter] = useState<string>("ALL");
  const [onlyWatchlist, setOnlyWatchlist] = useState(false);
  const [onlyUpdated, setOnlyUpdated] = useState(false);
  const [onlyInPortfolio, setOnlyInPortfolio] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("cercania");
  const [desktopMode, setDesktopMode] = useState<"table" | "cards">("table");

  // Estado interactivo de usuario
  const [watchlistTickers, setWatchlistTickers] = useState<string[]>([]);
  const [compareTickers, setCompareTickers] = useState<string[]>(
    initialCompareTickers
  );
  const [detailTicker, setDetailTicker] = useState<string | null>(
    initialDetailTicker ?? null
  );
  const [compareModalOpen, setCompareModalOpen] = useState(false);

  // Cargar "En mi mira" de localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const clean = parsed
          .filter((x): x is string => typeof x === "string")
          .map((t) => t.toUpperCase())
          .filter((t) => Boolean(FEATURED_CEDEARS_BY_TICKER[t]));
        setWatchlistTickers(clean);
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }, []);

  const fetchLivePrices = useCallback(
    async (forceRefresh = false) => {
      setPricesLoading(true);
      try {
        const res = await fetch("/api/investments/valuation-prices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tickers: FEATURED_USA_TICKERS,
            forceRefresh,
          }),
        });
        if (!res.ok) {
          throw new Error("HTTP error");
        }
        const json = (await res.json()) as {
          ok?: boolean;
          prices?: Record<string, LiveTickerPrice>;
          fetchedAt?: string;
        };
        if (json.prices) {
          setLivePrices(json.prices);
          setLastFetchedAt(json.fetchedAt ?? new Date().toISOString());
          if (forceRefresh) {
            showToast("Cotizaciones en vivo de Destacados actualizadas.");
          }
        }
      } catch {
        if (forceRefresh) {
          showToast(
            "No se pudieron actualizar todas las cotizaciones en vivo.",
            "error"
          );
        }
      } finally {
        setPricesLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    void fetchLivePrices(false);
  }, [fetchLivePrices]);

  // Sincronizar ?compare= silenciosamente en URL sin recargar ruta
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const url = new URL(window.location.href);
      if (compareTickers.length > 0) {
        url.searchParams.set("compare", compareTickers.join(","));
      } else {
        url.searchParams.delete("compare");
      }
      window.history.replaceState(null, "", url.toString());
    } catch {
      // Sin efecto en entornos restringidos
    }
  }, [compareTickers]);

  const cclRate = latestRatesMap.CCL || latestRatesMap.MEP || 0;

  const evaluations = useMemo<FeaturedLiveEvaluation[]>(() => {
    return FEATURED_CEDEARS_RGG.map((item) =>
      evaluateFeaturedValuationLive({
        item,
        liveQuote: livePrices[item.tickerUsa] ?? null,
        portfolioSummary,
        cclRate,
      })
    );
  }, [livePrices, portfolioSummary, cclRate]);

  const evaluationsMap = useMemo(
    () =>
      Object.fromEntries(
        evaluations.map((ev) => [ev.item.tickerUsa.toUpperCase(), ev])
      ),
    [evaluations]
  );

  const liveCount = useMemo(
    () => evaluations.filter((e) => e.isLivePrice).length,
    [evaluations]
  );

  const allSectors = useMemo(() => {
    return Array.from(
      new Set(FEATURED_CEDEARS_RGG.map((item) => item.sector))
    ).sort((a, b) => a.localeCompare(b, "es"));
  }, []);

  // Contadores de las 4 tarjetas pulso
  const pulseCounts = useMemo(() => {
    let buyZone = 0;
    let upcoming = 0;
    let maxQuality = 0;
    let withRoom = 0;

    for (const ev of evaluations) {
      if (ev.entryStatus === "EN_ZONA_COMPRA") buyZone++;
      if (ev.entryStatus === "INMINENTE" || ev.entryStatus === "ZONA_REVISION") {
        upcoming++;
      }
      if (
        ev.item.moat === "WIDE" &&
        (ev.item.conviccion === "HIGH" || ev.item.conviccion === "STANDARD")
      ) {
        maxQuality++;
      }
      if (
        ev.portfolioFit.weightStatus === "SIN_POSICION" ||
        ev.portfolioFit.weightStatus === "BAJO_PESO"
      ) {
        withRoom++;
      }
    }

    return { buyZone, upcoming, maxQuality, withRoom };
  }, [evaluations]);

  const toggleWatchlist = useCallback((tickerUsa: string) => {
    const key = tickerUsa.toUpperCase();
    setWatchlistTickers((prev) => {
      const exists = prev.includes(key);
      const next = exists ? prev.filter((t) => t !== key) : [...prev, key];
      try {
        window.localStorage.setItem(
          WATCHLIST_STORAGE_KEY,
          JSON.stringify(next)
        );
      } catch {
        // Ignorar fallo de storage
      }
      return next;
    });
  }, []);

  const toggleCompare = useCallback(
    (tickerUsa: string) => {
      const key = tickerUsa.toUpperCase();
      setCompareTickers((prev) => {
        if (prev.includes(key)) {
          return prev.filter((t) => t !== key);
        }
        if (prev.length >= 4) {
          showToast(
            "Máximo 4 empresas en el comparador. Quitá una para sumar otra.",
            "error"
          );
          return prev;
        }
        return [...prev, key];
      });
    },
    [showToast]
  );

  const handleOperate = useCallback(
    (evaluation: FeaturedLiveEvaluation) => {
      const preset = buildOperatePresetForFeatured(evaluation.item, assets);
      openOperationModal(preset);
    },
    [assets, openOperationModal]
  );

  const hasActiveFilters =
    pulseFilter !== "NONE" ||
    searchQuery.trim().length > 0 ||
    statusFilter !== "ALL" ||
    moatFilter !== "ALL" ||
    convictionFilter !== "ALL" ||
    sectorFilter !== "ALL" ||
    onlyWatchlist ||
    onlyUpdated ||
    onlyInPortfolio;

  const clearAllFilters = useCallback(() => {
    setPulseFilter("NONE");
    setSearchQuery("");
    setStatusFilter("ALL");
    setMoatFilter("ALL");
    setConvictionFilter("ALL");
    setSectorFilter("ALL");
    setOnlyWatchlist(false);
    setOnlyUpdated(false);
    setOnlyInPortfolio(false);
  }, []);

  const filteredEvaluations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = evaluations.filter((ev) => {
      const { item, entryStatus, portfolioFit } = ev;

      if (pulseFilter === "ZONA_COMPRA" && entryStatus !== "EN_ZONA_COMPRA") {
        return false;
      }
      if (
        pulseFilter === "PROXIMAS" &&
        entryStatus !== "INMINENTE" &&
        entryStatus !== "ZONA_REVISION"
      ) {
        return false;
      }
      if (
        pulseFilter === "CALIDAD_MAX" &&
        !(
          item.moat === "WIDE" &&
          (item.conviccion === "HIGH" || item.conviccion === "STANDARD")
        )
      ) {
        return false;
      }
      if (
        pulseFilter === "CON_CUPO" &&
        portfolioFit.weightStatus !== "SIN_POSICION" &&
        portfolioFit.weightStatus !== "BAJO_PESO"
      ) {
        return false;
      }

      if (statusFilter !== "ALL" && entryStatus !== statusFilter) return false;
      if (moatFilter !== "ALL" && item.moat !== moatFilter) return false;
      if (convictionFilter !== "ALL" && item.conviccion !== convictionFilter) {
        return false;
      }
      if (sectorFilter !== "ALL" && item.sector !== sectorFilter) return false;
      if (onlyWatchlist && !watchlistTickers.includes(item.tickerUsa)) {
        return false;
      }
      if (onlyUpdated && !item.tieneActualizacion) return false;
      if (onlyInPortfolio && !portfolioFit.inPortfolio) return false;

      if (q) {
        const haystack = [
          item.tickerUsa,
          item.tickerCedear ?? "",
          item.nombre,
          item.sector,
          item.industria,
          item.pais,
          item.sintesisTesis,
          ...item.puntosFuertesBull,
          ...item.riesgosClaveBear,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === "cercania") {
        const pa = ENTRY_STATUS_META[a.entryStatus].priority;
        const pb = ENTRY_STATUS_META[b.entryStatus].priority;
        if (pa !== pb) return pa - pb;
        if (a.entryStatus === "EN_ZONA_COMPRA") {
          return b.liveMoSRggPct - a.liveMoSRggPct;
        }
        return b.distanceToEntryPct - a.distanceToEntryPct;
      }
      if (sortBy === "mos_desc") {
        return b.liveMoSRggPct - a.liveMoSRggPct;
      }
      if (sortBy === "rtp_desc") {
        return (
          (b.estimatedLiveRtp10yPct ?? b.item.rtp10yPrecioObjetivoPct ?? -999) -
          (a.estimatedLiveRtp10yPct ?? a.item.rtp10yPrecioObjetivoPct ?? -999)
        );
      }
      if (sortBy === "calidad") {
        const convDiff =
          CONVICTION_META[b.item.conviccion].rank -
          CONVICTION_META[a.item.conviccion].rank;
        if (convDiff !== 0) return convDiff;
        const moatDiff =
          MOAT_META[b.item.moat].rank - MOAT_META[a.item.moat].rank;
        if (moatDiff !== 0) return moatDiff;
        return b.liveMoSRggPct - a.liveMoSRggPct;
      }
      if (sortBy === "reciente") {
        return b.item.fechaInforme.localeCompare(a.item.fechaInforme);
      }
      return a.item.tickerUsa.localeCompare(b.item.tickerUsa);
    });

    return sorted;
  }, [
    evaluations,
    searchQuery,
    pulseFilter,
    statusFilter,
    moatFilter,
    convictionFilter,
    sectorFilter,
    onlyWatchlist,
    watchlistTickers,
    onlyUpdated,
    onlyInPortfolio,
    sortBy,
  ]);

  const compareEvaluations = useMemo(
    () =>
      compareTickers
        .map((t) => evaluationsMap[t])
        .filter((ev): ev is FeaturedLiveEvaluation => Boolean(ev)),
    [compareTickers, evaluationsMap]
  );

  const detailEvaluation = detailTicker
    ? (evaluationsMap[detailTicker] ?? null)
    : null;

  const formattedUpdatedTime = useMemo(() => {
    if (!lastFetchedAt) return null;
    try {
      return new Intl.DateTimeFormat("es-AR", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(lastFetchedAt));
    } catch {
      return null;
    }
  }, [lastFetchedAt]);

  return (
    <div className={cn("space-y-5", compareTickers.length > 0 && "pb-24 md:pb-20")}>
      {/* Banner superior + actualización en vivo */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#e2dfd6] bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#1f2735] dark:bg-[#11161f]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              <Award className="h-3.5 w-3.5" />
              Informes RGG 2026 · 49 Empresas
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-0.5 text-[11px] font-medium text-[#5e6573] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]">
              CCL Ref.:{" "}
              <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                {cclRate > 0 ? formatFeaturedArs(cclRate) : "—"}
              </strong>
            </span>
          </div>
          <h2 className="text-base font-semibold tracking-tight text-[#111318] sm:text-lg dark:text-[#f3f4f6]">
            Screener Fundamental de CEDEARs Destacados
          </h2>
          <p className="text-xs text-[#5e6573] dark:text-[#9ca3af]">
            Valoraciones de Julián Ruggiero (Asesoría RGG) cruzadas con precios en vivo,
            tramos de entrada y encaje real en tu cartera.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-1.5 text-[11px] dark:border-[#242e40] dark:bg-[#171d29]">
            <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
              {liveCount}/{FEATURED_CEDEARS_RGG.length} en vivo
            </span>
            {formattedUpdatedTime && (
              <span className="ml-1.5 text-[#747b88] dark:text-[#9ca3af]">
                · {formattedUpdatedTime} hs
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void fetchLivePrices(true)}
            disabled={pricesLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition hover:bg-[#f4f2ec] disabled:opacity-60 dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:hover:bg-[#1e2636]"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", pricesLoading && "animate-spin")}
            />
            Actualizar precios
          </button>
        </div>
      </div>

      {/* 4 Tarjetas Pulso Interactivas */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
        <PulseKpiCard
          title="En zona de compra"
          subtitle="Activaron al menos T1 hoy"
          count={pulseCounts.buyZone}
          active={pulseFilter === "ZONA_COMPRA"}
          onClick={() =>
            setPulseFilter((prev) =>
              prev === "ZONA_COMPRA" ? "NONE" : "ZONA_COMPRA"
            )
          }
          accentClass="border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/80 dark:bg-emerald-950/35"
          icon={<Target className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
        />

        <PulseKpiCard
          title="Próximas / Revisión"
          subtitle="A ≤8% de T1 o en zona"
          count={pulseCounts.upcoming}
          active={pulseFilter === "PROXIMAS"}
          onClick={() =>
            setPulseFilter((prev) =>
              prev === "PROXIMAS" ? "NONE" : "PROXIMAS"
            )
          }
          accentClass="border-amber-300 bg-amber-50/70 dark:border-amber-800/80 dark:bg-amber-950/35"
          icon={<Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />}
        />

        <PulseKpiCard
          title="Calidad máxima"
          subtitle="Wide Moat · Alta o Std"
          count={pulseCounts.maxQuality}
          active={pulseFilter === "CALIDAD_MAX"}
          onClick={() =>
            setPulseFilter((prev) =>
              prev === "CALIDAD_MAX" ? "NONE" : "CALIDAD_MAX"
            )
          }
          accentClass="border-indigo-300 bg-indigo-50/70 dark:border-indigo-800/80 dark:bg-indigo-950/35"
          icon={<Award className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />}
        />

        <PulseKpiCard
          title="Con cupo en cartera"
          subtitle="Sin posición o bajo peso"
          count={pulseCounts.withRoom}
          active={pulseFilter === "CON_CUPO"}
          onClick={() =>
            setPulseFilter((prev) =>
              prev === "CON_CUPO" ? "NONE" : "CON_CUPO"
            )
          }
          accentClass="border-sky-300 bg-sky-50/70 dark:border-sky-800/80 dark:bg-sky-950/35"
          icon={<Briefcase className="h-4 w-4 text-sky-600 dark:text-sky-400" />}
        />
      </div>

      {/* Barra de búsqueda, filtros y orden */}
      <Card>
        <div className="space-y-3 p-3.5 sm:p-4">
          <div className="flex flex-col gap-2.5 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747b88] dark:text-[#6b7280]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar por ticker, empresa, sector o palabras de la tesis (ej. IA, dividendos, petróleo)..."
                className="w-full rounded-xl border border-[#e2dfd6] bg-[#faf9f6] py-2 pl-9 pr-8 text-xs text-[#111318] outline-none transition focus:border-indigo-500 focus:bg-white dark:border-[#1f2735] dark:bg-[#0d1118] dark:text-[#f3f4f6] dark:focus:border-indigo-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="Ordenar por"
                className="rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-2 text-xs font-semibold text-[#111318] outline-none dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <option value="cercania">Ordenar: Cercanía a entrada</option>
                <option value="mos_desc">Ordenar: Mayor MoS hoy</option>
                <option value="rtp_desc">Ordenar: Mayor RTP 10a est.</option>
                <option value="calidad">Ordenar: Convicción y Moat</option>
                <option value="reciente">Ordenar: Informe más reciente</option>
                <option value="ticker">Ordenar: Ticker (A–Z)</option>
              </select>

              <div className="hidden items-center rounded-xl border border-[#e2dfd6] bg-[#f4f2ec] p-0.5 md:flex dark:border-[#1f2735] dark:bg-[#171d29]">
                <button
                  type="button"
                  onClick={() => setDesktopMode("table")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
                    desktopMode === "table"
                      ? "bg-white text-[#111318] shadow-xs dark:bg-[#232c3e] dark:text-[#f3f4f6]"
                      : "text-[#5e6573] dark:text-[#9ca3af]"
                  )}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Tabla
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopMode("cards")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
                    desktopMode === "cards"
                      ? "bg-white text-[#111318] shadow-xs dark:bg-[#232c3e] dark:text-[#f3f4f6]"
                      : "text-[#5e6573] dark:text-[#9ca3af]"
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Tarjetas
                </button>
              </div>
            </div>
          </div>

          {/* Selects y toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as LiveEntryZoneStatus | "ALL")
              }
              aria-label="Filtrar por estado hoy"
              className="rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111318] outline-none dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="ALL">Estado: Todos</option>
              <option value="EN_ZONA_COMPRA">En zona de compra</option>
              <option value="INMINENTE">Próximas (≤8%)</option>
              <option value="ZONA_REVISION">Zona de revisión</option>
              <option value="EN_ESPERA">En espera</option>
            </select>

            <select
              value={moatFilter}
              onChange={(e) =>
                setMoatFilter(e.target.value as RggMoatRating | "ALL")
              }
              aria-label="Filtrar por Moat"
              className="rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111318] outline-none dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="ALL">Moat: Todos</option>
              <option value="WIDE">Wide Moat</option>
              <option value="NARROW">Narrow Moat</option>
              <option value="NONE">Sin Moat</option>
            </select>

            <select
              value={convictionFilter}
              onChange={(e) =>
                setConvictionFilter(
                  e.target.value as RggConvictionLevel | "ALL"
                )
              }
              aria-label="Filtrar por Convicción"
              className="rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111318] outline-none dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="ALL">Convicción: Todas</option>
              <option value="HIGH">Alta (Buffett)</option>
              <option value="STANDARD">Standard (Combinada)</option>
              <option value="LOW">Baja (Graham)</option>
            </select>

            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              aria-label="Filtrar por sector"
              className="max-w-[200px] rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#111318] outline-none dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="ALL">Sector: Todos (11)</option>
              {allSectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setOnlyWatchlist((p) => !p)}
              className={getPillButtonClass(onlyWatchlist)}
            >
              <Star
                className={cn(
                  "h-3.5 w-3.5",
                  onlyWatchlist && "fill-current text-amber-500"
                )}
              />
              En mi mira ({watchlistTickers.length})
            </button>

            <button
              type="button"
              onClick={() => setOnlyUpdated((p) => !p)}
              className={getPillButtonClass(onlyUpdated)}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Con actualización
            </button>

            <button
              type="button"
              onClick={() => setOnlyInPortfolio((p) => !p)}
              className={getPillButtonClass(onlyInPortfolio)}
            >
              <Briefcase className="h-3.5 w-3.5" />
              En mi cartera
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
              >
                <X className="h-3.5 w-3.5" />
                Limpiar ({filteredEvaluations.length}/49)
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Resultados vacíos */}
      {filteredEvaluations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#dcd8ce] bg-white px-4 py-12 text-center dark:border-[#1f2735] dark:bg-[#11161f]">
          <p className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
            Ningún CEDEAR destacado coincide con los filtros activos.
          </p>
          <p className="mt-1 text-xs text-[#747b88] dark:text-[#9ca3af]">
            Probá quitando alguno de los filtros o limpiando el buscador.
          </p>
          <button
            type="button"
            onClick={clearAllFilters}
            className="mt-3 rounded-xl bg-[#111318] px-4 py-2 text-xs font-semibold text-white dark:bg-indigo-600"
          >
            Restablecer filtros
          </button>
        </div>
      ) : (
        <>
          {/* Vista Mobile (< md) y Desktop Tarjetas */}
          <div
            className={cn(
              "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3",
              desktopMode === "table" && "md:hidden"
            )}
          >
            {filteredEvaluations.map((ev) => {
              const { item, portfolioFit } = ev;
              const entryMeta = ENTRY_STATUS_META[ev.entryStatus];
              const moatMeta = MOAT_META[item.moat];
              const convMeta = CONVICTION_META[item.conviccion];
              const wsMeta = WEIGHT_STATUS_META[portfolioFit.weightStatus];
              const isStarred = watchlistTickers.includes(item.tickerUsa);
              const isCompared = compareTickers.includes(item.tickerUsa);
              const segments = computeTrancheProgressSegments(ev);

              return (
                <Card
                  key={item.tickerUsa}
                  className={cn(
                    "flex flex-col justify-between transition",
                    isCompared &&
                      "ring-2 ring-indigo-500/80 dark:ring-indigo-400/80"
                  )}
                >
                  <div className="space-y-3 p-4">
                    {/* Header card */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono-num text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {item.tickerUsa}
                          </span>
                          {item.tickerCedear ? (
                            <Badge className="border-indigo-200 bg-indigo-50 px-1.5 py-0 text-[10px] text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {item.tickerCedear} {item.ratioCedear}:1
                            </Badge>
                          ) : (
                            <Badge className="border-amber-200 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                              USA
                            </Badge>
                          )}
                          {item.tieneActualizacion && (
                            <Badge className="border-indigo-200 bg-indigo-50/80 px-1.5 py-0 text-[10px] text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300">
                              Act.
                            </Badge>
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-1 text-xs font-semibold text-[#111318] dark:text-[#e5e7eb]">
                          {item.nombre}
                        </p>
                        <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {item.sector} · {item.etiquetaFecha}
                        </p>
                      </div>

                      <Badge className={cn("shrink-0 text-[10px]", entryMeta.badgeClass)}>
                        {entryMeta.shortLabel}
                      </Badge>
                    </div>

                    {/* Bloque Precio Hoy vs Objetivo & FV */}
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#eceae3] bg-[#faf9f6] p-2.5 dark:border-[#222b3c] dark:bg-[#171d29]">
                      <div>
                        <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          Precio hoy {ev.isLivePrice ? "(en vivo)" : "(ref.)"}
                        </p>
                        <div className="mt-0.5 flex items-baseline gap-1.5 font-mono-num">
                          <span className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {formatFeaturedUsd(ev.effectivePriceUsd)}
                          </span>
                          {ev.dayChangePct !== null && (
                            <span
                              className={cn(
                                "text-[10px] font-semibold",
                                ev.dayChangePct >= 0
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              )}
                            >
                              {formatSignedPct(ev.dayChangePct, 1)}
                            </span>
                          )}
                        </div>
                        {ev.cedearPriceArs !== null && (
                          <p className="font-mono-num text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                            {formatFeaturedArs(ev.cedearPriceArs)}
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                          FV Base · Obj. T1
                        </p>
                        <p className="mt-0.5 font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {formatFeaturedUsd(item.fairValueBaseUsd)}
                        </p>
                        <p className="font-mono-num text-[10px] text-[#5e6573] dark:text-[#9ca3af]">
                          T1: {formatFeaturedUsd(item.precioObjetivoEntradaUsd)}
                        </p>
                      </div>
                    </div>

                    {/* Barra visual de 5 tramos T1..T5 */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[10px]">
                        <span className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
                          {formatEntryActionText(ev)}
                        </span>
                        <span className="font-mono-num text-[#747b88] dark:text-[#9ca3af]">
                          Paso -{item.intervaloTramosPct}%
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {segments.map((seg) => (
                          <div key={seg.index} className="space-y-0.5">
                            <div
                              className={cn(
                                "h-1.5 rounded-full transition",
                                seg.reached
                                  ? "bg-emerald-500"
                                  : ev.entryStatus === "INMINENTE" && seg.index === 1
                                    ? "bg-amber-400"
                                    : ev.entryStatus === "ZONA_REVISION" &&
                                        seg.index === 1
                                      ? "bg-sky-400"
                                      : "bg-[#e5e2d8] dark:bg-[#232c3e]"
                              )}
                            />
                            <p className="text-center font-mono-num text-[9px] text-[#747b88] dark:text-[#9ca3af]">
                              T{seg.index}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Métricas clave */}
                    <div className="grid grid-cols-3 gap-1.5 text-center font-mono-num">
                      <div className="rounded-lg bg-[#f6f5f0] px-2 py-1.5 dark:bg-[#161c27]">
                        <p className="font-sans text-[9px] text-[#747b88] dark:text-[#9ca3af]">
                          MoS Hoy
                        </p>
                        <p
                          className={cn(
                            "text-xs font-bold",
                            getMoSColorClass(ev.liveMoSRggPct)
                          )}
                        >
                          {formatSignedPct(ev.liveMoSRggPct, 1)}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#f6f5f0] px-2 py-1.5 dark:bg-[#161c27]">
                        <p className="font-sans text-[9px] text-[#747b88] dark:text-[#9ca3af]">
                          RTP 10a est.
                        </p>
                        <p
                          className={cn(
                            "text-xs font-bold",
                            ev.estimatedLiveRtp10yPct !== null &&
                              ev.estimatedLiveRtp10yPct >= 10
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-[#111318] dark:text-[#f3f4f6]"
                          )}
                        >
                          {ev.estimatedLiveRtp10yPct !== null
                            ? `${ev.estimatedLiveRtp10yPct.toFixed(1).replace(".", ",")}%`
                            : "—"}
                        </p>
                      </div>
                      <div className="rounded-lg bg-[#f6f5f0] px-2 py-1.5 dark:bg-[#161c27]">
                        <p className="font-sans text-[9px] text-[#747b88] dark:text-[#9ca3af]">
                          Doble Check
                        </p>
                        <p className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                          {item.dobleCheckPrecioInforme}/{item.dobleCheckTotal}
                        </p>
                      </div>
                    </div>

                    {/* Badges calidad + cartera */}
                    <div className="flex flex-wrap items-center gap-1">
                      <Badge className={cn("text-[10px]", moatMeta.badgeClass)}>
                        {moatMeta.shortLabel}
                      </Badge>
                      <Badge className={cn("text-[10px]", convMeta.badgeClass)}>
                        Conv. {convMeta.shortLabel}
                      </Badge>
                      <Badge className={cn("text-[10px]", wsMeta.badgeClass)}>
                        {portfolioFit.inPortfolio
                          ? `Cartera ${portfolioFit.currentWeightPct.toFixed(1).replace(".", ",")}%`
                          : wsMeta.label}
                      </Badge>
                    </div>
                  </div>

                  {/* Acciones footer card */}
                  <div className="flex items-center justify-between gap-2 border-t border-[#eceae3] bg-[#faf9f6] px-3.5 py-2.5 dark:border-[#1f2735] dark:bg-[#0d1118]">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleWatchlist(item.tickerUsa)}
                        title="Guardar en mi mira"
                        className={cn(
                          "rounded-lg border p-1.5 transition",
                          isStarred
                            ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-400"
                            : "border-[#e2dfd6] bg-white text-[#747b88] hover:text-[#111318] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
                        )}
                      >
                        <Star
                          className={cn("h-3.5 w-3.5", isStarred && "fill-current")}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleCompare(item.tickerUsa)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition",
                          isCompared
                            ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500/80 dark:bg-indigo-950/50 dark:text-indigo-300"
                            : "border-[#e2dfd6] bg-white text-[#49505b] hover:bg-[#f4f2ec] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#d1d5db]"
                        )}
                      >
                        {isCompared && <Check className="h-3 w-3" />}
                        Comparar
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDetailTicker(item.tickerUsa)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#111318] px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Ver ficha
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Vista Tabla Screener Alta Densidad Desktop (md+) */}
          {desktopMode === "table" && (
            <div className="hidden md:block">
              <Card>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#e2dfd6] bg-[#f7f6f2] text-[10px] font-bold uppercase tracking-wider text-[#5e6573] dark:border-[#1f2735] dark:bg-[#0d1118] dark:text-[#9ca3af]">
                        <th className="px-3.5 py-3">Empresa / Informe</th>
                        <th className="px-3 py-3 text-right">Precio Hoy</th>
                        <th className="px-3 py-3">Estado / Tramo</th>
                        <th className="px-3 py-3 text-right">FV Base vs. M*</th>
                        <th className="px-3 py-3 text-right">MoS Hoy</th>
                        <th className="px-3 py-3 text-right">RTP 10a est.</th>
                        <th className="px-3 py-3 text-center">Check</th>
                        <th className="px-3 py-3">Moat / Conv. / WT</th>
                        <th className="px-3 py-3">Tu Cartera</th>
                        <th className="px-3.5 py-3 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eceae3] dark:divide-[#1f2735]">
                      {filteredEvaluations.map((ev) => {
                        const { item, portfolioFit } = ev;
                        const entryMeta = ENTRY_STATUS_META[ev.entryStatus];
                        const moatMeta = MOAT_META[item.moat];
                        const convMeta = CONVICTION_META[item.conviccion];
                        const wsMeta = WEIGHT_STATUS_META[portfolioFit.weightStatus];
                        const tax = getCountryDividendTaxInfo(item.pais);
                        const isStarred = watchlistTickers.includes(item.tickerUsa);
                        const isCompared = compareTickers.includes(item.tickerUsa);

                        return (
                          <tr
                            key={item.tickerUsa}
                            className={cn(
                              "transition hover:bg-[#faf9f6] dark:hover:bg-[#161c27]",
                              isCompared &&
                                "bg-indigo-50/40 dark:bg-indigo-950/20"
                            )}
                          >
                            {/* Empresa */}
                            <td className="px-3.5 py-3">
                              <button
                                type="button"
                                onClick={() => setDetailTicker(item.tickerUsa)}
                                className="text-left group"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-mono-num text-sm font-bold text-[#111318] group-hover:text-indigo-600 dark:text-[#f3f4f6] dark:group-hover:text-indigo-400">
                                    {item.tickerUsa}
                                  </span>
                                  {item.tickerCedear ? (
                                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                      {item.tickerCedear} {item.ratioCedear}:1
                                    </span>
                                  ) : (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                                      USA
                                    </span>
                                  )}
                                  {item.tieneActualizacion && (
                                    <span className="rounded bg-indigo-100/80 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                                      Act.
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 max-w-[205px] truncate font-semibold text-[#111318] dark:text-[#e5e7eb]">
                                  {item.nombre}
                                </p>
                                <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                  {item.sector} · {item.etiquetaFecha}
                                </p>
                              </button>
                            </td>

                            {/* Precio hoy */}
                            <td className="px-3 py-3 text-right font-mono-num">
                              <div className="flex items-center justify-end gap-1">
                                <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                                  {formatFeaturedUsd(ev.effectivePriceUsd)}
                                </span>
                                {ev.dayChangePct !== null && (
                                  <span
                                    className={cn(
                                      "text-[10px] font-semibold",
                                      ev.dayChangePct >= 0
                                        ? "text-emerald-600 dark:text-emerald-400"
                                        : "text-rose-600 dark:text-rose-400"
                                    )}
                                  >
                                    {formatSignedPct(ev.dayChangePct, 1)}
                                  </span>
                                )}
                              </div>
                              {ev.cedearPriceArs !== null && (
                                <p className="text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                                  {formatFeaturedArs(ev.cedearPriceArs)}
                                </p>
                              )}
                              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                {ev.isLivePrice ? "En vivo" : "Ref."} ·{" "}
                                {formatSignedPct(ev.priceChangeVsReportPct, 1)}
                              </p>
                            </td>

                            {/* Estado / Tramo */}
                            <td className="px-3 py-3">
                              <Badge className={cn("text-[10px]", entryMeta.badgeClass)}>
                                {entryMeta.label}
                              </Badge>
                              <p className="mt-1 max-w-[185px] text-[10px] text-[#49505b] dark:text-[#9ca3af]">
                                {formatEntryActionText(ev)}
                              </p>
                            </td>

                            {/* FV RGG vs M* */}
                            <td className="px-3 py-3 text-right font-mono-num">
                              <p className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                                {formatFeaturedUsd(item.fairValueBaseUsd)}
                              </p>
                              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                M*: {formatFeaturedUsd(item.fairValueMorningstarUsd)}
                              </p>
                            </td>

                            {/* MoS Hoy */}
                            <td className="px-3 py-3 text-right font-mono-num">
                              <span
                                className={cn(
                                  "text-sm font-bold",
                                  getMoSColorClass(ev.liveMoSRggPct)
                                )}
                              >
                                {formatSignedPct(ev.liveMoSRggPct, 1)}
                              </span>
                              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                Up {formatSignedPct(ev.liveUpsideRggPct, 0)}
                              </p>
                            </td>

                            {/* RTP 10a est */}
                            <td className="px-3 py-3 text-right font-mono-num">
                              <span
                                className={cn(
                                  "font-bold",
                                  ev.estimatedLiveRtp10yPct !== null &&
                                    ev.estimatedLiveRtp10yPct >= 10
                                    ? "text-emerald-600 dark:text-emerald-400"
                                    : "text-[#111318] dark:text-[#f3f4f6]"
                                )}
                              >
                                {ev.estimatedLiveRtp10yPct !== null
                                  ? `${ev.estimatedLiveRtp10yPct.toFixed(1).replace(".", ",")}%`
                                  : "—"}
                              </span>
                              {item.rtp10yPrecioObjetivoPct !== null && (
                                <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                  Obj. {item.rtp10yPrecioObjetivoPct.toFixed(1).replace(".", ",")}%
                                </p>
                              )}
                            </td>

                            {/* Doble Check */}
                            <td className="px-3 py-3 text-center font-mono-num">
                              <span className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                                {item.dobleCheckPrecioInforme}/{item.dobleCheckTotal}
                              </span>
                              <p className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                obj {item.dobleCheckPrecioObjetivo}/{item.dobleCheckTotal}
                              </p>
                            </td>

                            {/* Calidad */}
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1">
                                <Badge className={cn("text-[10px]", moatMeta.badgeClass)}>
                                  {moatMeta.shortLabel}
                                </Badge>
                                <Badge className={cn("text-[10px]", convMeta.badgeClass)}>
                                  {convMeta.shortLabel}
                                </Badge>
                              </div>
                              <p className="mt-1 text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                                {item.pesoSugeridoMinPct}–{item.pesoSugeridoMaxPct}% cart.
                                {tax?.withholdingPct !== null &&
                                tax?.withholdingPct !== undefined
                                  ? ` · WT ${tax.withholdingPct}%`
                                  : ""}
                              </p>
                            </td>

                            {/* Tu Cartera */}
                            <td className="px-3 py-3">
                              <Badge className={cn("text-[10px]", wsMeta.badgeClass)}>
                                {wsMeta.label}
                              </Badge>
                              <p className="mt-1 font-mono-num text-[10px] text-[#5e6573] dark:text-[#9ca3af]">
                                {portfolioFit.inPortfolio
                                  ? `${portfolioFit.currentWeightPct.toFixed(1).replace(".", ",")}% (${formatFeaturedUsd(portfolioFit.currentPpcUsd)} PPC)`
                                  : `Rango ${item.pesoSugeridoMinPct}–${item.pesoSugeridoMaxPct}%`}
                              </p>
                            </td>

                            {/* Acciones */}
                            <td className="px-3.5 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => toggleWatchlist(item.tickerUsa)}
                                  title="Marcar En mi mira"
                                  className={cn(
                                    "rounded-lg border p-1.5 transition",
                                    isStarred
                                      ? "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-400"
                                      : "border-[#e2dfd6] bg-white text-[#747b88] hover:text-[#111318] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#9ca3af]"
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
                                  onClick={() => toggleCompare(item.tickerUsa)}
                                  title="Agregar al comparador"
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition",
                                    isCompared
                                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500/80 dark:bg-indigo-950/50 dark:text-indigo-300"
                                      : "border-[#e2dfd6] bg-white text-[#49505b] hover:bg-[#f4f2ec] dark:border-[#242e40] dark:bg-[#171d29] dark:text-[#d1d5db]"
                                  )}
                                >
                                  {isCompared && <Check className="h-3 w-3" />}
                                  Comp.
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setDetailTicker(item.tickerUsa)}
                                  className="rounded-lg bg-[#111318] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-600 dark:hover:bg-indigo-500"
                                >
                                  Ficha
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </>
      )}

      {/* Nota metodológica / disclaimer */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#e2dfd6] bg-[#faf9f6] px-4 py-3 text-[11px] text-[#5e6573] dark:border-[#1f2735] dark:bg-[#0d1118] dark:text-[#9ca3af]">
        <span>
          Fuente: Informes Fundamentales RGG 2026 (Julián Ruggiero · CNV Matrícula 1858) — 49 empresas vigentes consolidadas con sus actualizaciones (sin PDFs integrados; consultar originales en Drive si se desea el respaldo extenso).
        </span>
        <span className="font-medium text-[#747b88]">
          Uso educativo e informativo · No constituye recomendación personalizada.
        </span>
      </div>

      {/* Dock flotante de comparación */}
      {compareTickers.length > 0 && (
        <div className="fixed inset-x-3 bottom-20 z-30 md:inset-x-auto md:bottom-5 md:right-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-white/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md dark:border-indigo-800/70 dark:bg-[#11161f]/95">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                <Columns2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Comparador ({compareTickers.length}/4):
              </span>
              {compareTickers.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono-num text-[11px] font-bold text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  {t}
                  <button
                    type="button"
                    onClick={() => toggleCompare(t)}
                    aria-label={`Quitar ${t}`}
                    className="hover:text-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCompareTickers([])}
                className="rounded-xl px-2 py-1.5 text-[11px] font-semibold text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af]"
              >
                Limpiar
              </button>
              <button
                type="button"
                disabled={compareTickers.length < 2}
                onClick={() => setCompareModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <TrendingUp className="h-3.5 w-3.5" />
                {compareTickers.length < 2
                  ? "Elegí 1 más"
                  : `Comparar cara a cara (${compareTickers.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Comparador Cara a Cara */}
      <FeaturedCompareModal
        open={compareModalOpen}
        onClose={() => setCompareModalOpen(false)}
        evaluations={compareEvaluations}
        watchlistTickers={watchlistTickers}
        onToggleWatchlist={toggleWatchlist}
        onRemoveCompare={toggleCompare}
        onOpenDetail={(ticker) => setDetailTicker(ticker)}
        onOperate={handleOperate}
      />

      {/* Modal Ficha Ejecutiva */}
      <FeaturedDetailModal
        evaluation={detailEvaluation}
        onClose={() => setDetailTicker(null)}
        cclRate={cclRate}
        isStarred={
          detailEvaluation
            ? watchlistTickers.includes(detailEvaluation.item.tickerUsa)
            : false
        }
        isCompared={
          detailEvaluation
            ? compareTickers.includes(detailEvaluation.item.tickerUsa)
            : false
        }
        onToggleWatchlist={toggleWatchlist}
        onToggleCompare={toggleCompare}
        onOperate={handleOperate}
      />
    </div>
  );
}

function PulseKpiCard({
  title,
  subtitle,
  count,
  active,
  onClick,
  accentClass,
  icon,
}: {
  title: string;
  subtitle: string;
  count: number;
  active: boolean;
  onClick: () => void;
  accentClass: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col justify-between rounded-2xl border p-3.5 text-left transition",
        active
          ? accentClass
          : "border-[#e2dfd6] bg-white hover:bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#11161f] dark:hover:bg-[#161c27]"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-[#49505b] dark:text-[#d1d5db]">
          {title}
        </span>
        {icon}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="font-mono-num text-2xl font-bold text-[#111318] dark:text-[#f3f4f6]">
          {count}
        </span>
        <span className="text-right text-[10px] text-[#747b88] dark:text-[#9ca3af]">
          {subtitle}
        </span>
      </div>
    </button>
  );
}
