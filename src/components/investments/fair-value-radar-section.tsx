"use client";

import React, { useMemo, useState } from "react";
import {
  Download,
  RefreshCw,
  Star,
  Trash2,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/primitives";
import {
  computeLiveValuationMetrics,
  getCountryDividendTaxInfo,
} from "@/lib/investments/valuation-engine";
import { cn, formatDateDisplay, formatMoney } from "@/lib/utils";
import type {
  FairValueProfile,
  LiveTickerPrice,
  QualityLabel,
  SavedValuation,
  ValuationThesisState,
} from "@/types/investments";

type ValStatusFilter = "ALL" | "INFRAVALORADA" | "SOBREVALORADA";
type ThesisFilter = "ALL" | "COMPRAR" | "RADAR" | "FAVORITOS" | "CARTERA";
type RadarViewMode = "SIMPLE" | "COMPLETA";
type RadarSortKey = "MOS" | "CAGR" | "QUALITY" | "TICKER" | "RECENT";

function daysSince(iso: string): number {
  const diff = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
}

function qualityBadgeVariant(
  label: QualityLabel
): "success" | "warning" | "danger" {
  if (label === "ALTA") return "success";
  if (label === "TRAMPA") return "danger";
  return "warning";
}

function thesisBadgeClass(state: ValuationThesisState): string {
  if (state === "COMPRAR") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300";
  }
  if (state === "DESCARTADA") {
    return "border-[#e2dfd6] bg-[#eceae3] text-[#747b88] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]";
  }
  return "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300";
}

function csvEscape(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export const FairValueRadarSection = React.memo(function FairValueRadarSection({
  valuations,
  livePrices,
  pricesLoading,
  lastPricesUpdatedAt,
  ownedTickers,
  cclRate,
  activeTicker,
  onSelectValuation,
  onToggleFavorite,
  onDeleteValuation,
  onRefreshPrices,
}: {
  valuations: SavedValuation[];
  livePrices: Record<string, LiveTickerPrice>;
  pricesLoading: boolean;
  lastPricesUpdatedAt: string | null;
  ownedTickers: Set<string>;
  cclRate: number;
  activeTicker: string;
  onSelectValuation: (val: SavedValuation) => void;
  onToggleFavorite: (id: string, nextFav: boolean) => Promise<boolean>;
  onDeleteValuation: (id: string) => Promise<boolean>;
  onRefreshPrices: () => void;
}) {
  const [valStatusFilter, setValStatusFilter] = useState<ValStatusFilter>("ALL");
  const [thesisFilter, setThesisFilter] = useState<ThesisFilter>("ALL");
  const [profileFilter, setProfileFilter] = useState<"ALL" | FairValueProfile>("ALL");
  const [qualityFilter, setQualityFilter] = useState<"ALL" | QualityLabel>("ALL");
  const [sectorFilter, setSectorFilter] = useState<string>("ALL");
  const [viewMode, setViewMode] = useState<RadarViewMode>("SIMPLE");
  const [sortBy, setSortBy] = useState<RadarSortKey>("MOS");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return valuations.map((val) => {
      const liveQuote = livePrices[val.ticker.toUpperCase()] ?? null;
      const metrics = computeLiveValuationMetrics(val, liveQuote);
      const snap = val.fundamentals_snapshot_json as Record<string, unknown>;
      const countryTax = getCountryDividendTaxInfo(
        val.pais ?? (typeof snap.country === "string" ? snap.country : null)
      );
      const inPortfolio =
        ownedTickers.has(val.ticker.toUpperCase()) ||
        Boolean(val.ticker_cedear && ownedTickers.has(val.ticker_cedear.toUpperCase()));
      return {
        val,
        metrics,
        countryTax,
        inPortfolio,
        snap,
      };
    });
  }, [valuations, livePrices, ownedTickers]);

  const availableSectors = useMemo(() => {
    const set = new Set<string>();
    for (const item of enriched) {
      if (item.val.sector) set.add(item.val.sector);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [enriched]);

  const filtered = useMemo(() => {
    const list = enriched.filter(({ val, metrics, inPortfolio }) => {
      if (
        valStatusFilter === "INFRAVALORADA" &&
        metrics.valuationStatus !== "INFRAVALORADA"
      ) {
        return false;
      }
      if (
        valStatusFilter === "SOBREVALORADA" &&
        metrics.valuationStatus !== "SOBREVALORADA"
      ) {
        return false;
      }
      const estado = val.estado_tesis ?? "RADAR";
      if (thesisFilter === "COMPRAR" && estado !== "COMPRAR") return false;
      if (thesisFilter === "RADAR" && estado !== "RADAR") return false;
      if (thesisFilter === "FAVORITOS" && !val.es_favorito) return false;
      if (thesisFilter === "CARTERA" && !inPortfolio) return false;
      if (profileFilter !== "ALL" && val.valuation_profile !== profileFilter) {
        return false;
      }
      if (qualityFilter !== "ALL" && val.quality_label !== qualityFilter) {
        return false;
      }
      if (sectorFilter !== "ALL" && val.sector !== sectorFilter) return false;
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case "CAGR":
          return (
            (b.val.cagr_proyectado_pct ?? -999) -
            (a.val.cagr_proyectado_pct ?? -999)
          );
        case "QUALITY":
          return b.val.quality_score - a.val.quality_score;
        case "TICKER":
          return a.val.ticker.localeCompare(b.val.ticker);
        case "RECENT":
          return (
            new Date(b.val.valuated_at).getTime() -
            new Date(a.val.valuated_at).getTime()
          );
        case "MOS":
        default:
          return b.metrics.liveMarginOfSafetyPct - a.metrics.liveMarginOfSafetyPct;
      }
    });
    return sorted;
  }, [
    enriched,
    valStatusFilter,
    thesisFilter,
    profileFilter,
    qualityFilter,
    sectorFilter,
    sortBy,
  ]);

  // 4 KPIs dinámicos estilo RGG PLUS
  const kpis = useMemo(() => {
    let undervalued = 0;
    let buyZone = 0;
    let bestItem: (typeof filtered)[number] | null = null;

    for (const item of filtered) {
      if (item.metrics.valuationStatus === "INFRAVALORADA") undervalued++;
      if (
        (item.val.estado_tesis ?? "RADAR") === "COMPRAR" ||
        item.metrics.meetsTargetMoS
      ) {
        buyZone++;
      }
      if (
        !bestItem ||
        item.metrics.liveMarginOfSafetyPct >
          bestItem.metrics.liveMarginOfSafetyPct
      ) {
        bestItem = item;
      }
    }

    return {
      shown: filtered.length,
      total: valuations.length,
      undervalued,
      buyZone,
      bestItem,
    };
  }, [filtered, valuations.length]);

  const hasActiveFilters =
    valStatusFilter !== "ALL" ||
    thesisFilter !== "ALL" ||
    profileFilter !== "ALL" ||
    qualityFilter !== "ALL" ||
    sectorFilter !== "ALL";

  const handleExportCsv = () => {
    const headers = [
      "Ticker",
      "CEDEAR",
      "Nombre",
      "Perfil",
      "Sector",
      "Pais",
      "Favorito",
      "Estado",
      "Conviccion",
      "Moat",
      "FairValueUSD",
      "RefExternaUSD",
      "RefFuente",
      "PrecioHoyUSD",
      "PrecioLive",
      "MargenSeguridadLivePct",
      "UpsideLivePct",
      "CAGR10aPct",
      "CalidadScore",
      "CalidadLabel",
      "FechaRevision",
    ];
    const rows = filtered.map(({ val, metrics, countryTax }) => [
      val.ticker,
      val.ticker_cedear ?? "",
      val.nombre,
      val.valuation_profile,
      val.sector ?? "",
      countryTax?.code ?? val.pais ?? "",
      val.es_favorito ? "SI" : "NO",
      val.estado_tesis ?? "RADAR",
      val.conviccion ?? "",
      val.moat_manual ?? "",
      val.fair_value_usd.toFixed(2),
      val.fair_value_referencia_usd?.toFixed(2) ?? "",
      val.referencia_fuente ?? "",
      metrics.effectivePriceUsd.toFixed(2),
      metrics.isLivePrice ? "SI" : "NO",
      metrics.liveMarginOfSafetyPct.toFixed(2),
      metrics.liveUpsidePct.toFixed(2),
      val.cagr_proyectado_pct?.toFixed(2) ?? "",
      val.quality_score,
      val.quality_label,
      val.valuated_at.slice(0, 10),
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map(csvEscape).join(","))
      .join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `radar-fair-value-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card>
      <CardHeader className="space-y-3 pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
              Radar de valuaciones guardadas ({valuations.length})
            </h3>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Margen de seguridad recalculado en vivo contra la cotización de hoy.
              Tocá cualquier fila para reabrir tus supuestos.
              {lastPricesUpdatedAt ? (
                <span className="font-mono-num ml-1.5 text-[11px]">
                  · Precios{" "}
                  {new Date(lastPricesUpdatedAt).toLocaleTimeString("es-AR", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              ) : null}
            </p>
          </div>

          {valuations.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Toggle Simple / Completa estilo RGG */}
              <div className="inline-flex rounded-xl border border-[#e2dfd6] bg-[#eceae3]/70 p-0.5 text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]">
                <button
                  type="button"
                  onClick={() => setViewMode("SIMPLE")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-semibold transition",
                    viewMode === "SIMPLE"
                      ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                      : "text-[#49505b] dark:text-[#9ca3af]"
                  )}
                >
                  Simple
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("COMPLETA")}
                  className={cn(
                    "rounded-lg px-2.5 py-1 font-semibold transition",
                    viewMode === "COMPLETA"
                      ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                      : "text-[#49505b] dark:text-[#9ca3af]"
                  )}
                >
                  Completa
                </button>
              </div>

              <button
                type="button"
                disabled={pricesLoading}
                onClick={onRefreshPrices}
                title="Actualizar precios USD en vivo de todas tus valuaciones"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#49505b] transition hover:text-[#111318] disabled:opacity-50 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", pricesLoading && "animate-spin")}
                />
                Precios live
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                title="Exportar radar filtrado a CSV"
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#49505b] transition hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            </div>
          )}
        </div>

        {/* 4 KPIs dinámicos + barra de filtros */}
        {valuations.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                <span className="block text-[10px] font-semibold tracking-wider text-[#747b88] uppercase dark:text-[#9ca3af]">
                  Activos en radar
                </span>
                <span className="font-mono-num mt-0.5 block text-lg font-extrabold text-[#111318] dark:text-[#f3f4f6]">
                  {kpis.shown}
                  {kpis.shown !== kpis.total ? (
                    <span className="text-xs font-medium text-[#747b88]">
                      {" "}
                      / {kpis.total}
                    </span>
                  ) : null}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setValStatusFilter((prev) =>
                    prev === "INFRAVALORADA" ? "ALL" : "INFRAVALORADA"
                  )
                }
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition",
                  valStatusFilter === "INFRAVALORADA"
                    ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-700 dark:bg-emerald-950/40"
                    : "border-[#e2dfd6] bg-[#faf9f6] hover:border-emerald-300 dark:border-[#1f2735] dark:bg-[#171d29]"
                )}
              >
                <span className="block text-[10px] font-semibold tracking-wider text-[#747b88] uppercase dark:text-[#9ca3af]">
                  Infravaloradas hoy
                </span>
                <span className="font-mono-num mt-0.5 block text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
                  {kpis.undervalued}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setThesisFilter((prev) =>
                    prev === "COMPRAR" ? "ALL" : "COMPRAR"
                  )
                }
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-left transition",
                  thesisFilter === "COMPRAR"
                    ? "border-indigo-400 bg-indigo-50/70 dark:border-indigo-700 dark:bg-indigo-950/40"
                    : "border-[#e2dfd6] bg-[#faf9f6] hover:border-indigo-300 dark:border-[#1f2735] dark:bg-[#171d29]"
                )}
              >
                <span className="block text-[10px] font-semibold tracking-wider text-[#747b88] uppercase dark:text-[#9ca3af]">
                  En zona comprar
                </span>
                <span className="font-mono-num mt-0.5 block text-lg font-extrabold text-indigo-700 dark:text-indigo-400">
                  {kpis.buyZone}
                </span>
              </button>

              <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                <span className="block text-[10px] font-semibold tracking-wider text-[#747b88] uppercase dark:text-[#9ca3af]">
                  Mayor margen seg.
                </span>
                {kpis.bestItem ? (
                  <button
                    type="button"
                    onClick={() => onSelectValuation(kpis.bestItem!.val)}
                    className="mt-0.5 flex items-baseline gap-2 text-left hover:underline"
                  >
                    <span
                      className={cn(
                        "font-mono-num text-lg font-extrabold",
                        kpis.bestItem.metrics.liveMarginOfSafetyPct >= 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {kpis.bestItem.metrics.liveMarginOfSafetyPct >= 0 ? "+" : ""}
                      {kpis.bestItem.metrics.liveMarginOfSafetyPct.toFixed(1)}%
                    </span>
                    <Badge variant="default" className="font-mono-num">
                      {kpis.bestItem.val.ticker}
                    </Badge>
                  </button>
                ) : (
                  <span className="font-mono-num mt-0.5 block text-lg font-extrabold text-[#747b88]">
                    —
                  </span>
                )}
              </div>
            </div>

            {/* Filtros compactos */}
            <div className="flex flex-wrap items-center gap-2 border-t border-[#e2dfd6] pt-3 text-[11px] dark:border-[#1f2735]">
              {/* Valuación */}
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "ALL", label: "Todas" },
                    { id: "INFRAVALORADA", label: "Infravaloradas" },
                    { id: "SOBREVALORADA", label: "Sobrevaloradas" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setValStatusFilter(p.id)}
                    className={cn(
                      "rounded-lg border px-2 py-1 font-semibold transition",
                      valStatusFilter === p.id
                        ? "border-[#111318] bg-[#111318] text-white dark:border-[#eceae3] dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "border-[#e2dfd6] bg-white text-[#49505b] hover:border-[#c8c3b6] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <span className="hidden h-4 w-px bg-[#e2dfd6] sm:inline-block dark:bg-[#2a3446]" />

              {/* Tesis / Favoritos / Cartera */}
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: "ALL", label: "Todos" },
                    { id: "COMPRAR", label: "Comprar" },
                    { id: "RADAR", label: "Radar" },
                    { id: "FAVORITOS", label: "★ Favoritos" },
                    { id: "CARTERA", label: "En cartera" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setThesisFilter(p.id)}
                    className={cn(
                      "rounded-lg border px-2 py-1 font-semibold transition",
                      thesisFilter === p.id
                        ? "border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200"
                        : "border-[#e2dfd6] bg-white text-[#49505b] hover:border-[#c8c3b6] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Selects secundarios */}
              <div className="ml-auto flex flex-wrap items-center gap-1.5">
                <select
                  aria-label="Filtrar por perfil"
                  value={profileFilter}
                  onChange={(e) =>
                    setProfileFilter(e.target.value as "ALL" | FairValueProfile)
                  }
                  className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-[11px] font-medium text-[#49505b] outline-none dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  <option value="ALL">Perfil: Todos</option>
                  <option value="OPERATIVA">Operativa</option>
                  <option value="BANCO">Banco / Fin.</option>
                  <option value="ETF">ETF</option>
                </select>

                <select
                  aria-label="Filtrar por calidad"
                  value={qualityFilter}
                  onChange={(e) =>
                    setQualityFilter(e.target.value as "ALL" | QualityLabel)
                  }
                  className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-[11px] font-medium text-[#49505b] outline-none dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  <option value="ALL">Calidad: Todas</option>
                  <option value="ALTA">Alta</option>
                  <option value="ACEPTABLE">Aceptable</option>
                  <option value="TRAMPA">Trampa</option>
                </select>

                {availableSectors.length > 1 && (
                  <select
                    aria-label="Filtrar por sector"
                    value={sectorFilter}
                    onChange={(e) => setSectorFilter(e.target.value)}
                    className="max-w-[140px] rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-[11px] font-medium text-[#49505b] outline-none dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                  >
                    <option value="ALL">Sector: Todos</option>
                    {availableSectors.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Ordenar radar"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as RadarSortKey)}
                  className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-[11px] font-medium text-[#49505b] outline-none dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  <option value="MOS">Orden: Margen Seg.</option>
                  <option value="CAGR">Orden: CAGR 10a</option>
                  <option value="QUALITY">Orden: Calidad</option>
                  <option value="RECENT">Orden: Más recientes</option>
                  <option value="TICKER">Orden: A–Z</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setValStatusFilter("ALL");
                      setThesisFilter("ALL");
                      setProfileFilter("ALL");
                      setQualityFilter("ALL");
                      setSectorFilter("ALL");
                    }}
                    className="rounded-lg px-2 py-1 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Limpiar
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </CardHeader>

      <CardContent>
        {valuations.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#e2dfd6] px-4 py-6 text-center text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
            Todavía no guardaste ninguna valuación. Analizá una empresa arriba y
            tocá <strong>Guardar valuación</strong> para armar tu radar.
          </p>
        ) : filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#e2dfd6] px-4 py-6 text-center text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
            Ninguna valuación coincide con los filtros activos.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e2dfd6] text-[11px] font-semibold text-[#747b88] dark:border-[#1f2735] dark:text-[#9ca3af]">
                  <th className="w-8 py-2 pr-1 text-center" title="Favorito">
                    ★
                  </th>
                  <th className="py-2 pr-3">Activo</th>
                  <th className="px-3 py-2 text-right">Tu Fair Value</th>
                  <th className="px-3 py-2 text-right">Ref. Externa</th>
                  <th className="px-3 py-2 text-right">Precio hoy</th>
                  <th className="px-3 py-2 text-right">Margen seg.</th>
                  <th className="px-3 py-2 text-right">CAGR</th>
                  <th className="px-3 py-2">Calidad</th>
                  <th className="px-3 py-2">Tesis</th>
                  {viewMode === "COMPLETA" && (
                    <>
                      <th className="px-3 py-2 text-right">Cons.–Opt.</th>
                      <th className="px-3 py-2 text-right">Consenso WS</th>
                      <th className="px-3 py-2 text-right">ROIC / ROE</th>
                      <th className="px-3 py-2 text-right">P/E</th>
                      <th className="px-3 py-2 text-right">Div.</th>
                      <th className="px-3 py-2 text-right">Piotroski</th>
                      <th className="px-3 py-2 text-right">FV CEDEAR</th>
                    </>
                  )}
                  <th className="px-3 py-2">Revisión</th>
                  <th className="py-2 pl-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                {filtered.map(({ val, metrics, countryTax, inPortfolio, snap }) => {
                  const ageDays = daysSince(val.valuated_at);
                  const isStale = ageDays > 90;
                  const isConfirming = confirmDeleteId === val.id;
                  const isSelected = val.ticker === activeTicker.toUpperCase();
                  const estado = val.estado_tesis ?? "RADAR";

                  const roicOrRoe =
                    typeof snap.roic === "number"
                      ? snap.roic
                      : typeof snap.roe === "number"
                        ? snap.roe
                        : null;
                  const trailingPe =
                    typeof snap.trailingPE === "number" ? snap.trailingPE : null;
                  const divYield =
                    typeof snap.dividendYield === "number"
                      ? snap.dividendYield
                      : null;
                  const wsTarget =
                    typeof snap.targetMeanPriceWallStreet === "number"
                      ? snap.targetMeanPriceWallStreet
                      : null;
                  const piotroskiScore =
                    typeof snap.piotroskiScore === "number"
                      ? snap.piotroskiScore
                      : null;
                  const piotroskiEval =
                    typeof snap.piotroskiEvaluated === "number"
                      ? snap.piotroskiEvaluated
                      : 9;

                  const mosBg =
                    metrics.liveMarginOfSafetyPct >= metrics.targetMoSPct
                      ? "bg-emerald-50/75 text-emerald-800 dark:bg-emerald-950/45 dark:text-emerald-300"
                      : metrics.liveMarginOfSafetyPct >= 5
                        ? "bg-emerald-50/35 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400"
                        : metrics.liveMarginOfSafetyPct <= -5
                          ? "bg-rose-50/60 text-rose-700 dark:bg-rose-950/35 dark:text-rose-300"
                          : "text-[#111318] dark:text-[#f3f4f6]";

                  return (
                    <tr
                      key={val.id}
                      className={cn(
                        "transition hover:bg-[#faf9f6] dark:hover:bg-[#171d29]/60",
                        isSelected && "bg-indigo-50/35 dark:bg-indigo-950/20"
                      )}
                    >
                      {/* Favorito ★ */}
                      <td className="py-2.5 pr-1 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            void onToggleFavorite(val.id, !val.es_favorito)
                          }
                          aria-label={
                            val.es_favorito
                              ? `Quitar ${val.ticker} de favoritos`
                              : `Marcar ${val.ticker} como favorito`
                          }
                          className="rounded-md p-1 transition hover:scale-110"
                        >
                          <Star
                            className={cn(
                              "h-3.5 w-3.5",
                              val.es_favorito
                                ? "fill-amber-400 text-amber-500"
                                : "text-[#c8c3b6] hover:text-amber-500 dark:text-[#4b5563]"
                            )}
                          />
                        </button>
                      </td>

                      {/* Activo */}
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() => onSelectValuation(val)}
                          className="text-left"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {val.ticker}
                            </span>
                            <span className="text-[10px] text-[#747b88]">
                              {val.valuation_profile}
                            </span>
                            {inPortfolio && (
                              <span className="rounded bg-indigo-100 px-1 py-0.5 text-[9px] font-bold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                                Cartera
                              </span>
                            )}
                            {countryTax && (
                              <span
                                title={countryTax.note}
                                className={cn(
                                  "rounded px-1 py-0.5 font-mono-num text-[9px] font-semibold",
                                  countryTax.noUsWithholding
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                                    : "bg-[#eceae3] text-[#49505b] dark:bg-[#1f2735] dark:text-[#9ca3af]"
                                )}
                              >
                                {countryTax.code}
                                {countryTax.withholdingPct === 0 ? " 0%" : ""}
                              </span>
                            )}
                          </div>
                          <p className="max-w-[180px] truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {val.nombre}
                          </p>
                        </button>
                      </td>

                      {/* Tu Fair Value */}
                      <td className="font-mono-num px-3 py-2.5 text-right font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(val.fair_value_usd, "USD")}
                      </td>

                      {/* Ref. Externa (Morningstar / RGG / etc.) */}
                      <td className="px-3 py-2.5 text-right">
                        {val.fair_value_referencia_usd ? (
                          <div>
                            <span className="font-mono-num block font-semibold text-[#111318] dark:text-[#f3f4f6]">
                              {formatMoney(val.fair_value_referencia_usd, "USD")}
                            </span>
                            <span className="block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                              {val.referencia_fuente || "Ref."}
                              {metrics.refMarginOfSafetyPct !== null
                                ? ` · ${metrics.refMarginOfSafetyPct >= 0 ? "+" : ""}${metrics.refMarginOfSafetyPct.toFixed(0)}%`
                                : ""}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#9ca3af]">—</span>
                        )}
                      </td>

                      {/* Precio hoy (live vs snapshot) */}
                      <td className="font-mono-num px-3 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {metrics.isLivePrice && (
                            <span
                              title={`Precio live · Al evaluar: ${formatMoney(val.precio_actual_usd, "USD")}`}
                              className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"
                            />
                          )}
                          <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {formatMoney(metrics.effectivePriceUsd, "USD")}
                          </span>
                        </div>
                        {metrics.isLivePrice && metrics.priceDriftPct !== null ? (
                          <span
                            title="Variación del precio desde la fecha de valuación"
                            className="block text-[10px] text-[#747b88] dark:text-[#9ca3af]"
                          >
                            {metrics.priceDriftPct >= 0 ? "+" : ""}
                            {metrics.priceDriftPct.toFixed(1)}% vs eval.
                          </span>
                        ) : (
                          <span className="block text-[10px] text-[#9ca3af]">
                            snapshot
                          </span>
                        )}
                      </td>

                      {/* Margen seg. LIVE */}
                      <td
                        className={cn(
                          "font-mono-num px-3 py-2.5 text-right font-bold",
                          mosBg
                        )}
                      >
                        <span className="block">
                          {metrics.liveMarginOfSafetyPct >= 0 ? "+" : ""}
                          {metrics.liveMarginOfSafetyPct.toFixed(1)}%
                        </span>
                        <span className="block text-[10px] font-medium opacity-75">
                          {metrics.meetsTargetMoS
                            ? `✓ obj ${metrics.targetMoSPct.toFixed(0)}%`
                            : `up ${metrics.liveUpsidePct >= 0 ? "+" : ""}${metrics.liveUpsidePct.toFixed(0)}%`}
                        </span>
                      </td>

                      {/* CAGR */}
                      <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                        {val.cagr_proyectado_pct !== null
                          ? `${val.cagr_proyectado_pct.toFixed(1)}%`
                          : "—"}
                      </td>

                      {/* Calidad */}
                      <td className="px-3 py-2.5">
                        <Badge variant={qualityBadgeVariant(val.quality_label)}>
                          {val.quality_score}/100
                        </Badge>
                      </td>

                      {/* Tesis / Convicción / Moat */}
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={cn(
                              "rounded-md border px-1.5 py-0.5 text-[10px] font-bold",
                              thesisBadgeClass(estado)
                            )}
                          >
                            {estado === "COMPRAR"
                              ? "Comprar"
                              : estado === "DESCARTADA"
                                ? "Pasar"
                                : "Radar"}
                          </span>
                          {val.conviccion && (
                            <span className="rounded bg-[#eceae3] px-1.5 py-0.5 text-[10px] font-semibold text-[#49505b] dark:bg-[#1f2735] dark:text-[#d1d5db]">
                              {val.conviccion === "ALTA"
                                ? "Alta"
                                : val.conviccion === "MEDIA"
                                  ? "Media"
                                  : "Baja"}
                            </span>
                          )}
                          {val.moat_manual && (
                            <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                              Moat {val.moat_manual.toLowerCase()}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Columnas extra en modo Completa */}
                      {viewMode === "COMPLETA" && (
                        <>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {val.fair_value_conservador_usd &&
                            val.fair_value_optimista_usd
                              ? `${formatMoney(val.fair_value_conservador_usd, "USD")}–${formatMoney(val.fair_value_optimista_usd, "USD")}`
                              : "—"}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                            {wsTarget ? formatMoney(wsTarget, "USD") : "—"}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                            {roicOrRoe !== null
                              ? `${(roicOrRoe * 100).toFixed(1)}%`
                              : "—"}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                            {trailingPe ? `${trailingPe.toFixed(1)}x` : "—"}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                            {divYield !== null && divYield > 0
                              ? `${(divYield * 100).toFixed(2)}%`
                              : "—"}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                            {piotroskiScore !== null
                              ? `${piotroskiScore}/${piotroskiEval}`
                              : "—"}
                          </td>
                          <td className="font-mono-num px-3 py-2.5 text-right text-[#49505b] dark:text-[#d1d5db]">
                            {val.ratio_cedear && cclRate > 0
                              ? formatMoney(
                                  (val.fair_value_usd / val.ratio_cedear) *
                                    cclRate,
                                  "ARS"
                                )
                              : "—"}
                          </td>
                        </>
                      )}

                      {/* Revisión */}
                      <td className="font-mono-num px-3 py-2.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                        <span>
                          {formatDateDisplay(val.valuated_at.slice(0, 10))}
                        </span>
                        {isStale && (
                          <span className="ml-1.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            &gt;90d
                          </span>
                        )}
                      </td>

                      {/* Acción */}
                      <td className="py-2.5 pl-2 text-right">
                        {isConfirming ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteValuation(val.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-semibold text-white"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(val.id)}
                            title="Eliminar valuación"
                            className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
});
