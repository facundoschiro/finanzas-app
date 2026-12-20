import { cn, formatMoney } from "@/lib/utils";
import type {
  AdvisorFeaturedValuation,
  FeaturedLiveEvaluation,
  FeaturedPortfolioFit,
  InvestmentAsset,
  LiveEntryZoneStatus,
  RggConvictionLevel,
  RggMoatRating,
  RggReportVerdict,
  RggUncertaintyLevel,
} from "@/types/investments";
import type { OperationModalPreset } from "@/context/investments-context";

export const ENTRY_STATUS_META: Record<
  LiveEntryZoneStatus,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    dotClass: string;
    priority: number;
  }
> = {
  EN_ZONA_COMPRA: {
    label: "En zona de compra",
    shortLabel: "En zona",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
    priority: 0,
  },
  INMINENTE: {
    label: "Próxima (≤8%)",
    shortLabel: "Próxima",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-300",
    dotClass: "bg-amber-500",
    priority: 1,
  },
  ZONA_REVISION: {
    label: "Zona de revisión",
    shortLabel: "Revisión",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/70 dark:bg-sky-950/50 dark:text-sky-300",
    dotClass: "bg-sky-500",
    priority: 2,
  },
  EN_ESPERA: {
    label: "En espera",
    shortLabel: "Esperar",
    badgeClass:
      "border-[#dcd8ce] bg-[#f4f2ec] text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]",
    dotClass: "bg-[#8d94a0]",
    priority: 3,
  },
};

export const REPORT_VERDICT_LABELS: Record<RggReportVerdict, string> = {
  COMPRA_ACTIVA: "Compra activa",
  COMPRA_ESCALONADA: "Compra escalonada",
  ZONA_REVISION: "Zona de revisión",
  WATCHLIST_ESPERAR: "Watchlist / Esperar",
};

export const MOAT_META: Record<
  RggMoatRating,
  { label: string; shortLabel: string; badgeClass: string; rank: number }
> = {
  WIDE: {
    label: "Wide Moat (Amplio)",
    shortLabel: "Wide Moat",
    badgeClass:
      "border-emerald-200 bg-emerald-50/80 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300",
    rank: 3,
  },
  NARROW: {
    label: "Narrow Moat (Estrecho)",
    shortLabel: "Narrow Moat",
    badgeClass:
      "border-amber-200 bg-amber-50/80 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300",
    rank: 2,
  },
  NONE: {
    label: "Sin Moat (Cíclica / Genérica)",
    shortLabel: "Sin Moat",
    badgeClass:
      "border-rose-200 bg-rose-50/80 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300",
    rank: 1,
  },
};

export const CONVICTION_META: Record<
  RggConvictionLevel,
  { label: string; shortLabel: string; badgeClass: string; rank: number }
> = {
  HIGH: {
    label: "Convicción Alta (Buffett)",
    shortLabel: "Alta",
    badgeClass:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300",
    rank: 3,
  },
  STANDARD: {
    label: "Convicción Standard (Combinada)",
    shortLabel: "Standard",
    badgeClass:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800/70 dark:bg-violet-950/50 dark:text-violet-300",
    rank: 2,
  },
  LOW: {
    label: "Convicción Baja (Graham)",
    shortLabel: "Baja",
    badgeClass:
      "border-[#dcd8ce] bg-[#f4f2ec] text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]",
    rank: 1,
  },
};

export const UNCERTAINTY_META: Record<
  RggUncertaintyLevel,
  { label: string; badgeClass: string }
> = {
  LOW: {
    label: "Baja",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  MEDIUM: {
    label: "Media",
    badgeClass:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300",
  },
  HIGH: {
    label: "Alta",
    badgeClass:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300",
  },
  VERY_HIGH: {
    label: "Altísima",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-300",
  },
};

export const WEIGHT_STATUS_META: Record<
  FeaturedPortfolioFit["weightStatus"],
  { label: string; badgeClass: string }
> = {
  SIN_POSICION: {
    label: "Sin posición",
    badgeClass:
      "border-[#dcd8ce] bg-[#f4f2ec] text-[#5e6573] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]",
  },
  BAJO_PESO: {
    label: "Bajo peso",
    badgeClass:
      "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300",
  },
  EN_RANGO: {
    label: "En rango",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  SOBRE_PESO: {
    label: "Sobre peso",
    badgeClass:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300",
  },
};

export function formatFeaturedUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const decimals = Math.abs(value) < 20 ? 2 : value % 1 === 0 ? 0 : 2;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
  return `US$${formatted}`;
}

export function formatFeaturedArs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) {
    return "—";
  }
  return formatMoney(value, "ARS", false);
}

export function formatSignedPct(
  value: number | null | undefined,
  decimals = 1
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const fixed = value.toFixed(decimals).replace(".", ",");
  if (value > 0) return `+${fixed}%`;
  return `${fixed}%`;
}

export function formatEntryActionText(ev: FeaturedLiveEvaluation): string {
  const { item, entryStatus, activeTrancheNumber, nextTranchePriceUsd, distanceToEntryPct } =
    ev;
  if (entryStatus === "EN_ZONA_COMPRA") {
    const tLabel = activeTrancheNumber ? `T${activeTrancheNumber}` : "T1";
    if (nextTranchePriceUsd) {
      return `En zona (${tLabel}) · Próx. ${formatFeaturedUsd(nextTranchePriceUsd)}`;
    }
    return `En zona (${tLabel}–T${item.tramosEntradaUsd.length} completo)`;
  }
  if (entryStatus === "ZONA_REVISION") {
    if (
      item.precioZonaRevisionUsd &&
      Math.abs(item.precioZonaRevisionUsd - item.precioObjetivoEntradaUsd) < 0.01
    ) {
      return `En revisión (${formatFeaturedUsd(item.precioZonaRevisionUsd)})`;
    }
    return `Revisión activa · Obj. ${formatFeaturedUsd(item.precioObjetivoEntradaUsd)}`;
  }
  return `Falta ${formatSignedPct(distanceToEntryPct, 1)} p/ ${formatFeaturedUsd(item.precioObjetivoEntradaUsd)}`;
}

export function getMoSColorClass(mosPct: number): string {
  if (mosPct >= 15) return "text-emerald-700 dark:text-emerald-400";
  if (mosPct >= 0) return "text-emerald-600 dark:text-emerald-400";
  if (mosPct >= -10) return "text-amber-700 dark:text-amber-400";
  return "text-rose-700 dark:text-rose-400";
}

export function buildOperatePresetForFeatured(
  item: AdvisorFeaturedValuation,
  assets: InvestmentAsset[]
): OperationModalPreset {
  const usaUpper = item.tickerUsa.toUpperCase();
  const usaNoDash = usaUpper.replace(/[-.]/g, "");
  const cedearUpper = item.tickerCedear?.toUpperCase() ?? null;

  const owned = assets.find((a) => {
    const t = a.ticker.toUpperCase();
    const u = a.ticker_usa?.toUpperCase() ?? "";
    const uNoDash = u.replace(/[-.]/g, "");
    return (
      u === usaUpper ||
      (uNoDash.length > 0 && uNoDash === usaNoDash) ||
      t === usaUpper ||
      t === usaNoDash ||
      (cedearUpper !== null && t === cedearUpper)
    );
  });

  if (owned) {
    return {
      assetId: owned.id,
      tipo: "COMPRA",
    };
  }

  return {
    catalogTicker: item.tickerCedear ?? item.tickerUsa,
    assetClass: item.tickerCedear ? "CEDEAR" : "ACCION_US",
    tipo: "COMPRA",
  };
}

export function computeTrancheProgressSegments(ev: FeaturedLiveEvaluation): Array<{
  index: number;
  price: number;
  reached: boolean;
}> {
  const { item, effectivePriceUsd, entryStatus } = ev;
  const isReviewOnly =
    item.veredictoInforme === "ZONA_REVISION" &&
    item.precioZonaRevisionUsd !== null &&
    Math.abs(item.precioZonaRevisionUsd - item.precioObjetivoEntradaUsd) < 0.01;

  return item.tramosEntradaUsd.map((price, idx) => ({
    index: idx + 1,
    price,
    reached:
      !isReviewOnly &&
      entryStatus === "EN_ZONA_COMPRA" &&
      effectivePriceUsd <= price * 1.005,
  }));
}

export function getPillButtonClass(active: boolean): string {
  return cn(
    "inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition",
    active
      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500/70 dark:bg-indigo-950/60 dark:text-indigo-300"
      : "border-[#e2dfd6] bg-white text-[#49505b] hover:bg-[#f4f2ec] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#d1d5db] dark:hover:bg-[#171d29]"
  );
}
