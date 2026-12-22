import { getEffectiveDivisor, getTransactionAmounts } from "@/lib/investments/portfolio-engine";
import type { ExchangeRateType } from "@/types/finance";
import type {
  BenchmarkHistoryPoint,
  BenchmarkPortfolioId,
  InvestmentAsset,
  InvestmentReferenceDollar,
  InvestmentTransaction,
  PortfolioGrowthPoint,
  PortfolioSummary,
} from "@/types/investments";

export interface CashflowPoint {
  date: string; // YYYY-MM-DD
  amount: number;
}

export interface PortfolioXirrMetrics {
  xirrUsdPct: number | null;
  xirrArsPct: number | null;
  cashflowCount: number;
  firstDate: string | null;
  daysSpan: number;
  isShortPeriod: boolean;
}

export interface PortfolioTwrMetrics {
  portfolioTwrPct: number | null;
  benchmarkTwrPct: Partial<Record<BenchmarkPortfolioId, number | null>>;
  periodsCount: number;
}

export interface ArsReturnAttribution {
  totalArsReturnPct: number;
  activeUsdEffectPct: number;
  fxEffectPct: number;
  crossEffectPct: number;
  totalGainArs: number;
  gainActiveArs: number;
  gainFxArs: number;
  gainCrossArs: number;
  weightedEntryFx: number;
  effectiveEndFx: number;
  investedUsd: number;
  investedArs: number;
  endingUsd: number;
  endingArs: number;
}

export interface PortfolioPerformanceSummary {
  xirr: PortfolioXirrMetrics;
  twr: PortfolioTwrMetrics;
  attribution: ArsReturnAttribution;
}

const MS_PER_DAY = 86_400_000;

function parseIsoDayMs(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateStr)) return null;
  const [y, m, d] = dateStr.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return Date.UTC(y, m - 1, d);
}

function round(n: number, decimals = 2): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

/**
 * Resuelve la tasa interna de retorno anualizada (equivalente a XIRR de Excel)
 * sobre un conjunto de flujos fechados. Devuelve tasa decimal (ej. 0.125 = 12.5% anual).
 */
export function solveXirrRate(cashflows: CashflowPoint[]): number | null {
  if (cashflows.length < 2) return null;

  const grouped = new Map<number, number>();
  for (const cf of cashflows) {
    if (!Number.isFinite(cf.amount) || Math.abs(cf.amount) < 1e-8) continue;
    const ms = parseIsoDayMs(cf.date);
    if (ms === null) continue;
    grouped.set(ms, (grouped.get(ms) ?? 0) + cf.amount);
  }

  const normalized = Array.from(grouped.entries())
    .filter(([, amount]) => Math.abs(amount) >= 1e-8)
    .sort((a, b) => a[0] - b[0]);

  if (normalized.length < 2) return null;

  const hasNeg = normalized.some(([, amount]) => amount < 0);
  const hasPos = normalized.some(([, amount]) => amount > 0);
  if (!hasNeg || !hasPos) return null;

  const t0 = normalized[0][0];
  const tLast = normalized[normalized.length - 1][0];
  const daysSpan = (tLast - t0) / MS_PER_DAY;
  if (daysSpan < 1) return null;

  const points = normalized.map(([ms, amount]) => ({
    tYears: (ms - t0) / (365 * MS_PER_DAY),
    amount,
  }));

  const npv = (rate: number): number => {
    const base = 1 + rate;
    if (base <= 0) return Number.NaN;
    let sum = 0;
    for (const p of points) {
      sum += p.amount * Math.pow(base, -p.tYears);
    }
    return sum;
  };

  const dnpv = (rate: number): number => {
    const base = 1 + rate;
    if (base <= 0) return Number.NaN;
    let sum = 0;
    for (const p of points) {
      if (p.tYears === 0) continue;
      sum += -p.tYears * p.amount * Math.pow(base, -p.tYears - 1);
    }
    return sum;
  };

  const guesses = [0.1, 0.0, 0.25, -0.15, 0.6, -0.45, 1.5, -0.75, 4.0];
  for (const seed of guesses) {
    let r = seed;
    for (let iter = 0; iter < 80; iter++) {
      const f = npv(r);
      const df = dnpv(r);
      if (!Number.isFinite(f)) break;
      if (Math.abs(f) < 1e-5) {
        return r;
      }
      if (!Number.isFinite(df) || Math.abs(df) < 1e-10) break;
      const next = r - f / df;
      if (!Number.isFinite(next) || next <= -0.9999 || next > 200) break;
      if (Math.abs(next - r) < 1e-7 && Math.abs(npv(next)) < 1e-2) {
        return next;
      }
      r = next;
    }
  }

  // Fallback robusto por escaneo y bisección
  const grid = [
    -0.999, -0.99, -0.95, -0.9, -0.8, -0.6, -0.4, -0.2, -0.1, 0, 0.05, 0.1,
    0.2, 0.35, 0.5, 0.8, 1.2, 2, 4, 8, 15, 30, 60, 120,
  ];
  for (let i = 0; i < grid.length - 1; i++) {
    let lo = grid[i];
    let hi = grid[i + 1];
    let fLo = npv(lo);
    const fHi = npv(hi);
    if (!Number.isFinite(fLo) || !Number.isFinite(fHi)) continue;
    if (fLo === 0) return lo;
    if (fHi === 0) return hi;
    if ((fLo > 0 && fHi < 0) || (fLo < 0 && fHi > 0)) {
      for (let step = 0; step < 90; step++) {
        const mid = (lo + hi) / 2;
        const fMid = npv(mid);
        if (!Number.isFinite(fMid)) break;
        if (Math.abs(fMid) < 1e-6 || Math.abs(hi - lo) < 1e-8) {
          return mid;
        }
        if ((fLo > 0 && fMid > 0) || (fLo < 0 && fMid < 0)) {
          lo = mid;
          fLo = fMid;
        } else {
          hi = mid;
        }
      }
      return (lo + hi) / 2;
    }
  }

  return null;
}

/**
 * Resuelve la TIR anualizada (XIRR) expresada en porcentaje (ej. 12.5 para 12.5%).
 */
export function solveXirrPct(cashflows: CashflowPoint[]): number | null {
  const rate = solveXirrRate(cashflows);
  if (rate === null || !Number.isFinite(rate)) return null;
  const pct = Math.max(-99.99, Math.min(9999.99, rate * 100));
  return round(pct, 2);
}

/**
 * Calcula XIRR anualizado de la cartera en USD y ARS usando flujos reales y valuación actual.
 */
export function calculatePortfolioXirr(params: {
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  summary: PortfolioSummary;
  asOfDate?: string;
}): PortfolioXirrMetrics {
  const asOfDate =
    params.asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(params.asOfDate)
      ? params.asOfDate
      : new Date().toISOString().slice(0, 10);

  const assetById = new Map(params.assets.map((a) => [a.id, a]));
  const usdFlows: CashflowPoint[] = [];
  const arsFlows: CashflowPoint[] = [];

  let firstDate: string | null = null;
  for (const tx of params.transactions) {
    if (tx.tipo === "SPLIT") continue;
    const asset = assetById.get(tx.asset_id);
    const divisor = getEffectiveDivisor(asset?.quote_unit_divisor);
    const amounts = getTransactionAmounts(tx, divisor);

    const flowUsd =
      tx.tipo === "COMPRA"
        ? -(amounts.brutoUsd + amounts.gastosUsd)
        : Math.max(0, amounts.brutoUsd - amounts.gastosUsd);
    const flowArs =
      tx.tipo === "COMPRA"
        ? -(amounts.brutoArs + amounts.gastosArs)
        : Math.max(0, amounts.brutoArs - amounts.gastosArs);

    if (Math.abs(flowUsd) > 1e-6) {
      usdFlows.push({ date: tx.fecha, amount: flowUsd });
    }
    if (Math.abs(flowArs) > 1e-6) {
      arsFlows.push({ date: tx.fecha, amount: flowArs });
    }

    if (!firstDate || tx.fecha < firstDate) {
      firstDate = tx.fecha;
    }
  }

  if (params.summary.totalValuacionUsd > 0) {
    usdFlows.push({ date: asOfDate, amount: params.summary.totalValuacionUsd });
  }
  if (params.summary.totalValuacionArs > 0) {
    arsFlows.push({ date: asOfDate, amount: params.summary.totalValuacionArs });
  }

  const firstMs = firstDate ? parseIsoDayMs(firstDate) : null;
  const endMs = parseIsoDayMs(asOfDate);
  const daysSpan =
    firstMs !== null && endMs !== null
      ? Math.max(0, Math.round((endMs - firstMs) / MS_PER_DAY))
      : 0;

  return {
    xirrUsdPct: solveXirrPct(usdFlows),
    xirrArsPct: solveXirrPct(arsFlows),
    cashflowCount: usdFlows.length,
    firstDate,
    daysSpan,
    isShortPeriod: daysSpan > 0 && daysSpan < 30,
  };
}

interface TwrPointLike {
  valuacionUsd: number;
  invertidoUsd: number;
  dividendosUsd?: number;
  gananciaRealizadaUsd?: number;
  retornoTotalUsd?: number;
}

function computeChainTwrFromTrack(track: TwrPointLike[]): number | null {
  if (track.length < 2) return null;

  let cumulativeFactor = 1;
  let validPeriods = 0;

  for (let i = 1; i < track.length; i++) {
    const prev = track[i - 1];
    const curr = track[i];

    const prevVal = prev.valuacionUsd;
    if (prevVal <= 1e-6) continue;

    const deltaInvested = curr.invertidoUsd - prev.invertidoUsd;
    const deltaRealized =
      (curr.gananciaRealizadaUsd ?? 0) - (prev.gananciaRealizadaUsd ?? 0);
    const deltaDividends = (curr.dividendosUsd ?? 0) - (prev.dividendosUsd ?? 0);

    // Flujo externo neto al final del período:
    // +deltaInvested por compras, -proceeds por ventas/dividendos distribuidos.
    const netExternalFlow = deltaInvested - deltaRealized - deltaDividends;
    const adjustedEnd = curr.valuacionUsd - netExternalFlow;

    let subFactor = adjustedEnd / prevVal;
    if (!Number.isFinite(subFactor) || subFactor <= 0) {
      const altBase = prevVal + netExternalFlow * 0.5;
      if (altBase > 1e-6 && curr.valuacionUsd > 0) {
        subFactor = curr.valuacionUsd / altBase;
      } else {
        continue;
      }
    }

    cumulativeFactor *= Math.max(0.05, subFactor);
    validPeriods++;
  }

  if (validPeriods === 0) return null;
  return round((cumulativeFactor - 1) * 100, 2);
}

/**
 * Calcula Time-Weighted Return (TWR %) encadenado sobre la curva histórica de cartera y benchmarks,
 * eliminando el sesgo por el tamaño o momento de los depósitos.
 */
export function calculateTimeWeightedReturn(
  points: PortfolioGrowthPoint[]
): PortfolioTwrMetrics {
  const usable = points.filter((p) => !p.isBaselineAnchor);
  const portfolioTwrPct = computeChainTwrFromTrack(usable);

  const benchmarkIds: BenchmarkPortfolioId[] = ["SPY", "GLOBAL", "BTC"];
  const benchmarkTwrPct: Partial<Record<BenchmarkPortfolioId, number | null>> = {};

  for (const id of benchmarkIds) {
    const track: TwrPointLike[] = [];
    for (const pt of usable) {
      const b: BenchmarkHistoryPoint | undefined = pt.benchmarks?.[id];
      if (!b) continue;
      track.push({
        valuacionUsd: b.valuacionUsd,
        invertidoUsd: b.invertidoUsd,
        gananciaRealizadaUsd: Math.max(0, b.retornoTotalUsd - (b.valuacionUsd - b.invertidoUsd)),
      });
    }
    benchmarkTwrPct[id] = computeChainTwrFromTrack(track);
  }

  return {
    portfolioTwrPct,
    benchmarkTwrPct,
    periodsCount: Math.max(0, usable.length - 1),
  };
}

/**
 * Descompone el retorno en ARS en:
 * Retorno ARS = Efecto Activo USD + Efecto Tipo de Cambio (CCL/MEP) + Efecto Cruzado.
 */
export function calculateArsReturnAttribution(params: {
  summary: PortfolioSummary;
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
}): ArsReturnAttribution {
  const investedUsd = Math.max(0, params.summary.totalInvertidoUsd);
  const investedArs = Math.max(0, params.summary.totalInvertidoArs);
  const endingUsd = Math.max(0, params.summary.totalValuacionUsd);
  const endingArs = Math.max(0, params.summary.totalValuacionArs);

  const fallbackFx = params.ratesMap[params.referenceDollar] || params.ratesMap.CCL || 1;
  const weightedEntryFx = investedUsd > 0 ? investedArs / investedUsd : fallbackFx;
  const effectiveEndFx = endingUsd > 0 ? endingArs / endingUsd : fallbackFx;

  if (investedUsd <= 0 || investedArs <= 0) {
    return {
      totalArsReturnPct: 0,
      activeUsdEffectPct: 0,
      fxEffectPct: 0,
      crossEffectPct: 0,
      totalGainArs: 0,
      gainActiveArs: 0,
      gainFxArs: 0,
      gainCrossArs: 0,
      weightedEntryFx: round(weightedEntryFx, 2),
      effectiveEndFx: round(effectiveEndFx, 2),
      investedUsd: 0,
      investedArs: 0,
      endingUsd: round(endingUsd, 2),
      endingArs: round(endingArs, 2),
    };
  }

  const rUsd = endingUsd / investedUsd - 1;
  const rFx = weightedEntryFx > 0 ? effectiveEndFx / weightedEntryFx - 1 : 0;
  const rCross = rUsd * rFx;
  const rArs = rUsd + rFx + rCross;

  const gainActiveArs = investedArs * rUsd;
  const gainFxArs = investedArs * rFx;
  const gainCrossArs = investedArs * rCross;
  const totalGainArs = endingArs - investedArs;

  return {
    totalArsReturnPct: round(rArs * 100, 2),
    activeUsdEffectPct: round(rUsd * 100, 2),
    fxEffectPct: round(rFx * 100, 2),
    crossEffectPct: round(rCross * 100, 2),
    totalGainArs: round(totalGainArs, 2),
    gainActiveArs: round(gainActiveArs, 2),
    gainFxArs: round(gainFxArs, 2),
    gainCrossArs: round(gainCrossArs, 2),
    weightedEntryFx: round(weightedEntryFx, 2),
    effectiveEndFx: round(effectiveEndFx, 2),
    investedUsd: round(investedUsd, 2),
    investedArs: round(investedArs, 2),
    endingUsd: round(endingUsd, 2),
    endingArs: round(endingArs, 2),
  };
}

export function calculateFullPerformanceMetrics(params: {
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  summary: PortfolioSummary;
  growthPoints: PortfolioGrowthPoint[];
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
  asOfDate?: string;
}): PortfolioPerformanceSummary {
  return {
    xirr: calculatePortfolioXirr({
      assets: params.assets,
      transactions: params.transactions,
      summary: params.summary,
      asOfDate: params.asOfDate,
    }),
    twr: calculateTimeWeightedReturn(params.growthPoints),
    attribution: calculateArsReturnAttribution({
      summary: params.summary,
      ratesMap: params.ratesMap,
      referenceDollar: params.referenceDollar,
    }),
  };
}
