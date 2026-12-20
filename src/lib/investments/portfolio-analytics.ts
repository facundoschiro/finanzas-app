import { ASSET_CLASS_META } from "@/lib/investments/catalog";
import {
  getEffectiveDivisor,
  getReferenceRateForAsset,
  getTransactionAmounts,
  resolveAssetValuationPrice,
  sortTransactionsChronologically,
} from "@/lib/investments/portfolio-engine";
import { getTodayIso } from "@/lib/utils";
import type { Currency, ExchangeRate, ExchangeRateType } from "@/types/finance";
import type {
  AssetHistoricalPriceSeries,
  BenchmarkConstituentSummary,
  BenchmarkEtfSymbol,
  BenchmarkHistoryPoint,
  BenchmarkPortfolioDefinition,
  BenchmarkPortfolioId,
  BenchmarkPortfolioSummary,
  HistoricalFxPoint,
  HistoricalPricePoint,
  InvestmentAsset,
  InvestmentAssetClass,
  InvestmentReferenceDollar,
  InvestmentTransaction,
  MarketQuote,
  PortfolioCompositionGroupBy,
  PortfolioCompositionSlice,
  PortfolioGrowthEvent,
  PortfolioGrowthPoint,
  PortfolioGrowthRange,
  PortfolioGrowthSeriesResult,
  PortfolioPosition,
  TreemapRect,
} from "@/types/investments";

const QTY_EPSILON = 1e-8;
const MAX_CHART_POINTS = 110;
const SHORT_MONTHS = [
  "Ene",
  "Feb",
  "Mar",
  "Abr",
  "May",
  "Jun",
  "Jul",
  "Ago",
  "Sep",
  "Oct",
  "Nov",
  "Dic",
];

export const PORTFOLIO_SLICE_PALETTE = [
  "#4f46e5", // Indigo
  "#0ea5e9", // Sky
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#8b5cf6", // Violet
  "#0d9488", // Teal
  "#ec4899", // Rose-Pink
  "#2563eb", // Royal Blue
  "#ea580c", // Burnt Orange
  "#06b6d4", // Cyan
];

const OTHER_SLICE_COLOR = "#64748b";

export const BENCHMARK_ETF_SYMBOLS: BenchmarkEtfSymbol[] = [
  "SPY",
  "IWM",
  "VEA",
  "IEMG",
  "BTC",
];

export const DEFAULT_BENCHMARK_PORTFOLIOS: BenchmarkPortfolioDefinition[] = [
  {
    id: "SPY",
    name: "100% SPY",
    shortName: "100% SPY",
    description: "Mercado EE.UU. · S&P 500",
    colorLight: "#0284c7",
    colorDark: "#38bdf8",
    constituents: [
      {
        symbol: "SPY",
        name: "SPDR S&P 500 ETF",
        region: "EE.UU. Large Cap",
        weight: 1,
        color: "#0ea5e9",
      },
    ],
  },
  {
    id: "GLOBAL",
    name: "Global (4 ETFs)",
    shortName: "Global",
    description: "50% SPY · 20% IWM · 20% VEA · 10% IEMG",
    colorLight: "#7c3aed",
    colorDark: "#a78bfa",
    constituents: [
      {
        symbol: "SPY",
        name: "SPDR S&P 500 ETF",
        region: "EE.UU. Large Cap",
        weight: 0.5,
        color: "#0ea5e9",
      },
      {
        symbol: "IWM",
        name: "iShares Russell 2000",
        region: "EE.UU. Small Cap",
        weight: 0.2,
        color: "#8b5cf6",
      },
      {
        symbol: "VEA",
        name: "Vanguard FTSE Developed",
        region: "Desarrollados ex-EE.UU.",
        weight: 0.2,
        color: "#10b981",
      },
      {
        symbol: "IEMG",
        name: "iShares Core Emerging",
        region: "Mercados Emergentes",
        weight: 0.1,
        color: "#f59e0b",
      },
    ],
  },
  {
    id: "BTC",
    name: "100% Bitcoin",
    shortName: "Bitcoin",
    description: "BTC spot · DCA directo 24/7",
    colorLight: "#ea580c",
    colorDark: "#fb923c",
    constituents: [
      {
        symbol: "BTC",
        name: "Bitcoin",
        region: "Criptomoneda · Spot",
        weight: 1,
        color: "#f97316",
      },
    ],
  },
];

function makeEmptyBenchmarkSummaries(): Record<
  BenchmarkPortfolioId,
  BenchmarkPortfolioSummary
> {
  const map = {} as Record<BenchmarkPortfolioId, BenchmarkPortfolioSummary>;
  for (const def of DEFAULT_BENCHMARK_PORTFOLIOS) {
    map[def.id] = {
      id: def.id,
      name: def.name,
      shortName: def.shortName,
      description: def.description,
      colorLight: def.colorLight,
      colorDark: def.colorDark,
      available: false,
      valuacionUsd: 0,
      valuacionArs: 0,
      invertidoUsd: 0,
      invertidoArs: 0,
      gananciaRealizadaUsd: 0,
      gananciaRealizadaArs: 0,
      retornoTotalUsd: 0,
      retornoTotalArs: 0,
      retornoPct: 0,
      alphaUsd: 0,
      alphaArs: 0,
      alphaPctPoints: 0,
      constituents: def.constituents.map((c) => ({
        symbol: c.symbol,
        name: c.name,
        region: c.region,
        targetWeightPct: Math.round(c.weight * 100),
        currentWeightPct: Math.round(c.weight * 100),
        color: c.color,
        units: 0,
        costoUsd: 0,
        costoArs: 0,
        valuacionUsd: 0,
        valuacionArs: 0,
        retornoUsd: 0,
        retornoArs: 0,
        retornoPct: 0,
      })),
    };
  }
  return map;
}

function resolveBenchmarkPriceOnDate(
  sorted: HistoricalPricePoint[],
  date: string
): number {
  if (sorted.length === 0) return 0;
  const latest = findLatestOnOrBefore(sorted, date);
  if (latest && latest.price > 0) return latest.price;
  // Si la operación es anterior al primer dato histórico disponible, usar el primero
  return sorted[0].price > 0 ? sorted[0].price : 0;
}

interface RunningBenchConstituentState {
  units: number;
  costUsd: number;
  costArs: number;
  realizedUsd: number;
  realizedArs: number;
}

interface RunningBenchmarkRuntime {
  def: BenchmarkPortfolioDefinition;
  available: boolean;
  cumulativePurchasesUsd: number;
  constituents: Map<BenchmarkEtfSymbol, RunningBenchConstituentState>;
}

function normalizeIsoDate(raw: string | null | undefined): string {
  const s = String(raw ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return getTodayIso();
}

function formatAxisDateLabel(isoDate: string, spanDays: number): string {
  const parts = normalizeIsoDate(isoDate).split("-").map(Number);
  const year = parts[0] || 2026;
  const month = parts[1] || 1;
  const day = parts[2] || 1;
  const mon = SHORT_MONTHS[Math.max(0, Math.min(11, month - 1))];
  if (spanDays > 330) {
    return `${mon} ${String(year).slice(-2)}`;
  }
  return `${day} ${mon}`;
}

function isoToUtcMs(isoDate: string): number {
  const [y, m, d] = normalizeIsoDate(isoDate).split("-").map(Number);
  return Date.UTC(y || 2000, (m || 1) - 1, d || 1);
}

function subtractMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = normalizeIsoDate(isoDate).split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1 - months, d || 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** Binary search for latest entry with date <= targetDate */
function findLatestOnOrBefore<T extends { date: string }>(
  sorted: T[],
  targetDate: string
): T | null {
  if (sorted.length === 0) return null;
  let lo = 0;
  let hi = sorted.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].date <= targetDate) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best >= 0 ? sorted[best] : null;
}

function buildCombinedFxSeries(
  exchangeRates: ExchangeRate[],
  historicalFx?: Partial<Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]>>
): Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]> {
  const result: Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]> = {
    CCL: [],
    MEP: [],
    CRIPTO: [],
  };

  for (const fxType of ["CCL", "MEP", "CRIPTO"] as const) {
    const byDate = new Map<string, number>();

    const external = historicalFx?.[fxType] ?? [];
    for (const pt of external) {
      if (pt.date && Number.isFinite(pt.rate) && pt.rate > 0) {
        byDate.set(pt.date, pt.rate);
      }
    }

    for (const row of exchangeRates) {
      if (row.tipo !== fxType) continue;
      const rate = row.venta > 0 ? row.venta : row.compra;
      if (row.fecha && Number.isFinite(rate) && rate > 0) {
        byDate.set(row.fecha, rate);
      }
    }

    result[fxType] = Array.from(byDate.entries())
      .map(([date, rate]) => ({ date, rate }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  return result;
}

function resolveHistoricalFxRate(params: {
  asset: InvestmentAsset;
  date: string;
  fxSeries: Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]>;
  txFxTimeline: HistoricalFxPoint[];
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
}): number {
  const { asset, date, fxSeries, txFxTimeline, ratesMap, referenceDollar } =
    params;
  const targetType: "CCL" | "MEP" | "CRIPTO" =
    asset.asset_class === "CRIPTO" ? "CRIPTO" : referenceDollar;

  const fromSeries = findLatestOnOrBefore(fxSeries[targetType], date);
  if (fromSeries && fromSeries.rate > 0) return fromSeries.rate;

  if (targetType === "CRIPTO") {
    const fallbackRef = findLatestOnOrBefore(fxSeries[referenceDollar], date);
    if (fallbackRef && fallbackRef.rate > 0) return fallbackRef.rate;
  }

  const fromTx = findLatestOnOrBefore(txFxTimeline, date);
  if (fromTx && fromTx.rate > 0) return fromTx.rate;

  return getReferenceRateForAsset(asset, ratesMap, referenceDollar);
}

function isHistoricalSeriesSane(params: {
  series: AssetHistoricalPriceSeries;
  asset: InvestmentAsset;
  quote?: MarketQuote | null;
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
}): boolean {
  const { series, asset, quote, ratesMap, referenceDollar } = params;
  if (!series || series.points.length === 0) return false;

  const latestHist = series.points[series.points.length - 1];
  if (!latestHist || !Number.isFinite(latestHist.price) || latestHist.price <= 0) {
    return false;
  }

  const liveVal = resolveAssetValuationPrice({
    asset,
    quote,
    ratesMap,
    referenceDollar,
  });

  if (!liveVal.hasLiveOrManualPrice || liveVal.precioActualUsd <= 0) {
    return true;
  }

  const fx = getReferenceRateForAsset(asset, ratesMap, referenceDollar);
  const histUsd =
    series.currency === "USD" ? latestHist.price : latestHist.price / fx;
  if (histUsd <= 0) return false;

  const ratio = histUsd / liveVal.precioActualUsd;
  // Descartar series descalibradas (ej. ratio CEDEAR desactualizado o ticker homónimo)
  return ratio >= 0.55 && ratio <= 1.85;
}

function downsampleDateGrid(params: {
  allDates: string[];
  pinnedDates: Set<string>;
  maxPoints: number;
}): string[] {
  const { allDates, pinnedDates, maxPoints } = params;
  if (allDates.length <= maxPoints) return allDates;

  const interiorMarketDates = allDates.filter((d) => !pinnedDates.has(d));
  const budget = Math.max(12, maxPoints - pinnedDates.size);
  const selected = new Set<string>(pinnedDates);

  if (interiorMarketDates.length <= budget) {
    for (const d of interiorMarketDates) selected.add(d);
  } else {
    const step = (interiorMarketDates.length - 1) / Math.max(1, budget - 1);
    for (let i = 0; i < budget; i++) {
      const idx = Math.min(
        interiorMarketDates.length - 1,
        Math.round(i * step)
      );
      selected.add(interiorMarketDates[idx]);
    }
  }

  return Array.from(selected).sort((a, b) => a.localeCompare(b));
}

interface RunningAssetState {
  cantidad: number;
  costoTotalArs: number;
  costoTotalUsd: number;
  ppcArs: number;
  ppcUsd: number;
  gananciaRealizadaArs: number;
  gananciaRealizadaUsd: number;
  dividendosNetosArs: number;
  dividendosNetosUsd: number;
  lastKnownUnitArs: number;
  lastKnownUnitUsd: number;
}

export function buildPortfolioGrowthSeries(params: {
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  quotesByAssetId: Record<string, MarketQuote | undefined>;
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
  exchangeRates?: ExchangeRate[];
  historicalPricesByAssetId?: Record<
    string,
    AssetHistoricalPriceSeries | undefined
  >;
  historicalFxByType?: Partial<
    Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]>
  >;
  benchmarkPricesBySymbol?: Partial<
    Record<BenchmarkEtfSymbol, HistoricalPricePoint[]>
  >;
  todayIso?: string;
}): PortfolioGrowthSeriesResult {
  const {
    assets,
    transactions,
    quotesByAssetId,
    ratesMap,
    referenceDollar,
    exchangeRates = [],
    historicalPricesByAssetId = {},
    historicalFxByType,
    benchmarkPricesBySymbol = {},
    todayIso = getTodayIso(),
  } = params;

  const emptyBenchmarks = makeEmptyBenchmarkSummaries();

  if (transactions.length === 0 || assets.length === 0) {
    return {
      points: [],
      hasMarketHistory: false,
      marketCoveragePct: 0,
      firstOperationDate: null,
      benchmarkSummaries: emptyBenchmarks,
    };
  }

  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const orderedTxs = sortTransactionsChronologically(transactions)
    .filter((tx) => assetMap.has(tx.asset_id))
    .map((tx) => ({ ...tx, fecha: normalizeIsoDate(tx.fecha) }));

  if (orderedTxs.length === 0) {
    return {
      points: [],
      hasMarketHistory: false,
      marketCoveragePct: 0,
      firstOperationDate: null,
      benchmarkSummaries: emptyBenchmarks,
    };
  }

  const firstDate = orderedTxs[0].fecha;
  const lastTxDate = orderedTxs[orderedTxs.length - 1].fecha;
  const finalDate = lastTxDate > todayIso ? lastTxDate : todayIso;

  // Limpiar y ordenar series históricas de ETFs benchmark (Total Return)
  const cleanedBenchmarks: Partial<
    Record<BenchmarkEtfSymbol, HistoricalPricePoint[]>
  > = {};
  for (const sym of BENCHMARK_ETF_SYMBOLS) {
    const raw = benchmarkPricesBySymbol[sym];
    if (!raw || raw.length === 0) continue;
    const cleaned = [...raw]
      .filter((p) => p.date && Number.isFinite(p.price) && p.price > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (cleaned.length > 0) {
      cleanedBenchmarks[sym] = cleaned;
    }
  }

  const benchmarkRuntimes: RunningBenchmarkRuntime[] =
    DEFAULT_BENCHMARK_PORTFOLIOS.map((def) => {
      const available = def.constituents.every(
        (c) => (cleanedBenchmarks[c.symbol]?.length ?? 0) > 0
      );
      const constituents = new Map<
        BenchmarkEtfSymbol,
        RunningBenchConstituentState
      >();
      for (const c of def.constituents) {
        constituents.set(c.symbol, {
          units: 0,
          costUsd: 0,
          costArs: 0,
          realizedUsd: 0,
          realizedArs: 0,
        });
      }
      return {
        def,
        available,
        cumulativePurchasesUsd: 0,
        constituents,
      };
    });

  // Validar qué activos tienen serie histórica confiable
  const validHistoryByAssetId = new Map<string, AssetHistoricalPriceSeries>();
  for (const asset of assets) {
    const rawSeries = historicalPricesByAssetId[asset.id];
    if (!rawSeries || rawSeries.points.length === 0) continue;
    const sortedPoints = [...rawSeries.points]
      .filter((p) => p.date && Number.isFinite(p.price) && p.price > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const cleanedSeries: AssetHistoricalPriceSeries = {
      ...rawSeries,
      points: sortedPoints,
    };
    if (
      isHistoricalSeriesSane({
        series: cleanedSeries,
        asset,
        quote: quotesByAssetId[asset.id] ?? null,
        ratesMap,
        referenceDollar,
      })
    ) {
      validHistoryByAssetId.set(asset.id, cleanedSeries);
    }
  }

  // Recolectar splits por activo para des-ajustar precios Yahoo anteriores a un split registrado
  const splitsByAssetId = new Map<
    string,
    Array<{ fecha: string; factor: number }>
  >();
  for (const tx of orderedTxs) {
    if (tx.tipo === "SPLIT" && tx.split_factor && tx.split_factor > 0) {
      const list = splitsByAssetId.get(tx.asset_id) ?? [];
      list.push({ fecha: tx.fecha, factor: tx.split_factor });
      splitsByAssetId.set(tx.asset_id, list);
    }
  }

  // Agrupar transacciones por fecha + construir timeline de FX de operaciones
  const txsByDate = new Map<string, InvestmentTransaction[]>();
  const txFxByDate = new Map<string, number>();
  for (const tx of orderedTxs) {
    const list = txsByDate.get(tx.fecha);
    if (list) list.push(tx);
    else txsByDate.set(tx.fecha, [tx]);

    if (tx.fx_rate_snapshot > 1) {
      txFxByDate.set(tx.fecha, tx.fx_rate_snapshot);
    }
  }

  const txFxTimeline: HistoricalFxPoint[] = Array.from(txFxByDate.entries())
    .map(([date, rate]) => ({ date, rate }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const fxSeries = buildCombinedFxSeries(exchangeRates, historicalFxByType);

  const resolveBenchmarkFxOnDate = (
    date: string,
    isFinalAnchor: boolean
  ): number => {
    if (isFinalAnchor) {
      const live = ratesMap[referenceDollar];
      return live > 0 ? live : ratesMap.CCL || ratesMap.MEP || 1;
    }
    const fromSeries = findLatestOnOrBefore(fxSeries[referenceDollar], date);
    if (fromSeries && fromSeries.rate > 0) return fromSeries.rate;
    const fromTx = findLatestOnOrBefore(txFxTimeline, date);
    if (fromTx && fromTx.rate > 0) return fromTx.rate;
    const fallback = ratesMap[referenceDollar];
    return fallback > 0 ? fallback : ratesMap.CCL || ratesMap.MEP || 1;
  };

  // Construir grilla de fechas (fechas de operaciones + fechas de mercado + fechas de benchmarks + finalDate)
  const pinnedDates = new Set<string>([firstDate, finalDate]);
  for (const d of txsByDate.keys()) pinnedDates.add(d);

  const rawDateSet = new Set<string>(pinnedDates);
  for (const series of validHistoryByAssetId.values()) {
    for (const pt of series.points) {
      if (pt.date >= firstDate && pt.date <= finalDate) {
        rawDateSet.add(pt.date);
      }
    }
  }
  for (const sym of BENCHMARK_ETF_SYMBOLS) {
    const pts = cleanedBenchmarks[sym];
    if (!pts) continue;
    for (const pt of pts) {
      if (pt.date >= firstDate && pt.date <= finalDate) {
        rawDateSet.add(pt.date);
      }
    }
  }

  const sortedAllDates = Array.from(rawDateSet).sort((a, b) =>
    a.localeCompare(b)
  );
  const dateGrid = downsampleDateGrid({
    allDates: sortedAllDates,
    pinnedDates,
    maxPoints: MAX_CHART_POINTS,
  });

  const spanDays = Math.max(
    1,
    Math.round((isoToUtcMs(finalDate) - isoToUtcMs(firstDate)) / 86400000)
  );

  // Replay cronológico
  const stateByAssetId = new Map<string, RunningAssetState>();
  const ensureState = (assetId: string): RunningAssetState => {
    let st = stateByAssetId.get(assetId);
    if (!st) {
      st = {
        cantidad: 0,
        costoTotalArs: 0,
        costoTotalUsd: 0,
        ppcArs: 0,
        ppcUsd: 0,
        gananciaRealizadaArs: 0,
        gananciaRealizadaUsd: 0,
        dividendosNetosArs: 0,
        dividendosNetosUsd: 0,
        lastKnownUnitArs: 0,
        lastKnownUnitUsd: 0,
      };
      stateByAssetId.set(assetId, st);
    }
    return st;
  };

  let cumulativePurchasesUsd = 0;
  let usedAnyMarketHistory = false;
  const points: PortfolioGrowthPoint[] = [];

  for (const date of dateGrid) {
    const dayTxs = txsByDate.get(date) ?? [];
    const events: PortfolioGrowthEvent[] = [];
    let dayBuyUsd = 0;
    let dayBuyArs = 0;
    let daySellUsd = 0;
    let daySellArs = 0;

    for (const tx of dayTxs) {
      const asset = assetMap.get(tx.asset_id);
      if (!asset) continue;
      const divisor = getEffectiveDivisor(asset.quote_unit_divisor);
      const st = ensureState(asset.id);
      const amounts = getTransactionAmounts(tx, divisor);

      if (tx.tipo === "COMPRA") {
        const qty = Math.max(0, Number(tx.cantidad) || 0);
        if (qty <= 0) continue;

        const totalBuyArs = amounts.brutoArs + amounts.gastosArs;
        const totalBuyUsd = amounts.brutoUsd + amounts.gastosUsd;
        st.costoTotalArs += totalBuyArs;
        st.costoTotalUsd += totalBuyUsd;
        st.cantidad += qty;
        st.ppcArs = st.cantidad > QTY_EPSILON ? st.costoTotalArs / st.cantidad : 0;
        st.ppcUsd = st.cantidad > QTY_EPSILON ? st.costoTotalUsd / st.cantidad : 0;
        st.lastKnownUnitArs = amounts.brutoArs / qty;
        st.lastKnownUnitUsd = amounts.brutoUsd / qty;

        cumulativePurchasesUsd += totalBuyUsd;
        dayBuyUsd += totalBuyUsd;
        dayBuyArs += totalBuyArs;
        events.push({
          ticker: asset.ticker,
          tipo: "COMPRA",
          amountUsd: totalBuyUsd,
          amountArs: totalBuyArs,
        });
      } else if (tx.tipo === "VENTA") {
        const requestedQty = Math.max(0, Number(tx.cantidad) || 0);
        if (requestedQty <= 0 || st.cantidad <= QTY_EPSILON) continue;

        const qtySold = Math.min(requestedQty, st.cantidad);
        const saleRatio = requestedQty > 0 ? qtySold / requestedQty : 1;
        const netoVentaArs = (amounts.brutoArs - amounts.gastosArs) * saleRatio;
        const netoVentaUsd = (amounts.brutoUsd - amounts.gastosUsd) * saleRatio;

        st.gananciaRealizadaArs += netoVentaArs - st.ppcArs * qtySold;
        st.gananciaRealizadaUsd += netoVentaUsd - st.ppcUsd * qtySold;
        st.lastKnownUnitArs = amounts.brutoArs / requestedQty;
        st.lastKnownUnitUsd = amounts.brutoUsd / requestedQty;

        st.cantidad -= qtySold;
        if (st.cantidad <= QTY_EPSILON) {
          st.cantidad = 0;
          st.costoTotalArs = 0;
          st.costoTotalUsd = 0;
          st.ppcArs = 0;
          st.ppcUsd = 0;
        } else {
          st.costoTotalArs = st.ppcArs * st.cantidad;
          st.costoTotalUsd = st.ppcUsd * st.cantidad;
        }

        const outflowUsd = Math.max(0, netoVentaUsd);
        const outflowArs = Math.max(0, netoVentaArs);
        daySellUsd += outflowUsd;
        daySellArs += outflowArs;

        events.push({
          ticker: asset.ticker,
          tipo: "VENTA",
          amountUsd: outflowUsd,
          amountArs: outflowArs,
        });
      } else if (tx.tipo === "SPLIT") {
        const factor = Number(tx.split_factor) || 0;
        if (factor > 0 && st.cantidad > QTY_EPSILON) {
          st.cantidad = st.cantidad * factor;
          st.ppcArs = st.costoTotalArs / st.cantidad;
          st.ppcUsd = st.costoTotalUsd / st.cantidad;
          if (st.lastKnownUnitArs > 0) st.lastKnownUnitArs /= factor;
          if (st.lastKnownUnitUsd > 0) st.lastKnownUnitUsd /= factor;
        }
        events.push({
          ticker: asset.ticker,
          tipo: "SPLIT",
          amountUsd: 0,
          amountArs: 0,
        });
      } else if (tx.tipo === "DIVIDENDO") {
        const netDivArs = Math.max(0, amounts.brutoArs - amounts.gastosArs);
        const netDivUsd = Math.max(0, amounts.brutoUsd - amounts.gastosUsd);
        st.dividendosNetosArs += netDivArs;
        st.dividendosNetosUsd += netDivUsd;
        events.push({
          ticker: asset.ticker,
          tipo: "DIVIDENDO",
          amountUsd: netDivUsd,
          amountArs: netDivArs,
        });
      }
    }

    const isFinalAnchor = date === finalDate;
    const benchFx = resolveBenchmarkFxOnDate(date, isFinalAnchor);

    // Replicar flujos netos del día en cada cartera benchmark pasiva (DCA)
    const netFlowUsd = dayBuyUsd - daySellUsd;
    const netFlowArs = dayBuyArs - daySellArs;
    const benchmarksSnapshot: Partial<
      Record<BenchmarkPortfolioId, BenchmarkHistoryPoint>
    > = {};

    for (const runtime of benchmarkRuntimes) {
      if (!runtime.available) continue;

      if (netFlowUsd > QTY_EPSILON) {
        runtime.cumulativePurchasesUsd += netFlowUsd;
        for (const c of runtime.def.constituents) {
          const series = cleanedBenchmarks[c.symbol]!;
          const price = resolveBenchmarkPriceOnDate(series, date);
          if (price <= 0) continue;
          const st = runtime.constituents.get(c.symbol)!;
          const allocUsd = netFlowUsd * c.weight;
          const allocArs =
            netFlowArs > 0 ? netFlowArs * c.weight : allocUsd * benchFx;
          st.units += allocUsd / price;
          st.costUsd += allocUsd;
          st.costArs += allocArs;
        }
      } else if (netFlowUsd < -QTY_EPSILON) {
        const outflowUsd = -netFlowUsd;
        let currentBenchValUsd = 0;
        for (const c of runtime.def.constituents) {
          const series = cleanedBenchmarks[c.symbol]!;
          const price = resolveBenchmarkPriceOnDate(series, date);
          const st = runtime.constituents.get(c.symbol)!;
          currentBenchValUsd += st.units * price;
        }

        if (currentBenchValUsd > QTY_EPSILON) {
          const sellFraction = Math.min(1, outflowUsd / currentBenchValUsd);
          for (const c of runtime.def.constituents) {
            const series = cleanedBenchmarks[c.symbol]!;
            const price = resolveBenchmarkPriceOnDate(series, date);
            const st = runtime.constituents.get(c.symbol)!;
            const posValUsd = st.units * price;
            const proceedsUsd = posValUsd * sellFraction;
            const proceedsArs = proceedsUsd * benchFx;
            const soldCostUsd = st.costUsd * sellFraction;
            const soldCostArs = st.costArs * sellFraction;
            st.realizedUsd += proceedsUsd - soldCostUsd;
            st.realizedArs += proceedsArs - soldCostArs;
            st.units *= 1 - sellFraction;
            st.costUsd *= 1 - sellFraction;
            st.costArs *= 1 - sellFraction;
            if (st.units <= QTY_EPSILON) {
              st.units = 0;
              st.costUsd = 0;
              st.costArs = 0;
            }
          }
        }
      }

      // Valuar cartera benchmark en la fecha `date`
      let benchValUsd = 0;
      let benchCostUsd = 0;
      let benchCostArs = 0;
      let benchRealizedUsd = 0;
      let benchRealizedArs = 0;

      for (const c of runtime.def.constituents) {
        const series = cleanedBenchmarks[c.symbol]!;
        const price = resolveBenchmarkPriceOnDate(series, date);
        const st = runtime.constituents.get(c.symbol)!;
        benchValUsd += st.units * price;
        benchCostUsd += st.costUsd;
        benchCostArs += st.costArs;
        benchRealizedUsd += st.realizedUsd;
        benchRealizedArs += st.realizedArs;
      }

      const benchValArs = benchValUsd * benchFx;
      const benchRetUsd = benchValUsd - benchCostUsd + benchRealizedUsd;
      const benchRetArs = benchValArs - benchCostArs + benchRealizedArs;
      const benchDenomUsd =
        benchCostUsd > QTY_EPSILON
          ? benchCostUsd
          : runtime.cumulativePurchasesUsd;
      const benchRetPct =
        benchDenomUsd > QTY_EPSILON ? (benchRetUsd / benchDenomUsd) * 100 : 0;

      benchmarksSnapshot[runtime.def.id] = {
        valuacionUsd: benchValUsd,
        valuacionArs: benchValArs,
        invertidoUsd: benchCostUsd,
        invertidoArs: benchCostArs,
        retornoTotalUsd: benchRetUsd,
        retornoTotalArs: benchRetArs,
        retornoPct: benchRetPct,
      };
    }

    let valuacionArs = 0;
    let valuacionUsd = 0;
    let invertidoArs = 0;
    let invertidoUsd = 0;
    let gananciaRealizadaArs = 0;
    let gananciaRealizadaUsd = 0;
    let dividendosArs = 0;
    let dividendosUsd = 0;

    for (const [assetId, st] of stateByAssetId.entries()) {
      const asset = assetMap.get(assetId);
      if (!asset) continue;

      gananciaRealizadaArs += st.gananciaRealizadaArs;
      gananciaRealizadaUsd += st.gananciaRealizadaUsd;
      dividendosArs += st.dividendosNetosArs;
      dividendosUsd += st.dividendosNetosUsd;

      if (st.cantidad <= QTY_EPSILON) continue;

      invertidoArs += st.costoTotalArs;
      invertidoUsd += st.costoTotalUsd;

      if (isFinalAnchor) {
        const valuation = resolveAssetValuationPrice({
          asset,
          quote: quotesByAssetId[asset.id] ?? null,
          ratesMap,
          referenceDollar,
          fallbackPpcArs: st.ppcArs,
          fallbackPpcUsd: st.ppcUsd,
        });
        valuacionArs += st.cantidad * valuation.precioActualArs;
        valuacionUsd += st.cantidad * valuation.precioActualUsd;
        continue;
      }

      const histSeries = validHistoryByAssetId.get(asset.id);
      const histPoint = histSeries
        ? findLatestOnOrBefore(histSeries.points, date)
        : null;

      if (histSeries && histPoint && histPoint.price > 0) {
        usedAnyMarketHistory = true;
        let adjustedPrice = histPoint.price;

        if (histSeries.splitAdjusted) {
          const splits = splitsByAssetId.get(asset.id);
          if (splits && splits.length > 0) {
            let futureFactor = 1;
            for (const sp of splits) {
              if (sp.fecha > date) futureFactor *= sp.factor;
            }
            adjustedPrice *= futureFactor;
          }
        }

        const fx = resolveHistoricalFxRate({
          asset,
          date,
          fxSeries,
          txFxTimeline,
          ratesMap,
          referenceDollar,
        });

        if (histSeries.currency === "USD") {
          valuacionUsd += st.cantidad * adjustedPrice;
          valuacionArs += st.cantidad * adjustedPrice * fx;
        } else {
          valuacionArs += st.cantidad * adjustedPrice;
          valuacionUsd += st.cantidad * (adjustedPrice / fx);
        }
      } else {
        const unitArs =
          st.lastKnownUnitArs > 0 ? st.lastKnownUnitArs : st.ppcArs;
        const unitUsd =
          st.lastKnownUnitUsd > 0 ? st.lastKnownUnitUsd : st.ppcUsd;
        valuacionArs += st.cantidad * unitArs;
        valuacionUsd += st.cantidad * unitUsd;
      }
    }

    const gananciaNoRealizadaArs = valuacionArs - invertidoArs;
    const gananciaNoRealizadaUsd = valuacionUsd - invertidoUsd;
    const retornoTotalArs =
      gananciaNoRealizadaArs + gananciaRealizadaArs + dividendosArs;
    const retornoTotalUsd =
      gananciaNoRealizadaUsd + gananciaRealizadaUsd + dividendosUsd;
    const denomUsd =
      invertidoUsd > QTY_EPSILON ? invertidoUsd : cumulativePurchasesUsd;
    const retornoPct =
      denomUsd > QTY_EPSILON ? (retornoTotalUsd / denomUsd) * 100 : 0;

    points.push({
      date,
      label:
        isFinalAnchor && date === todayIso
          ? "Hoy"
          : formatAxisDateLabel(date, spanDays),
      isToday: isFinalAnchor && date === todayIso,
      valuacionUsd,
      valuacionArs,
      invertidoUsd,
      invertidoArs,
      gananciaNoRealizadaUsd,
      gananciaNoRealizadaArs,
      gananciaRealizadaUsd,
      gananciaRealizadaArs,
      dividendosUsd,
      dividendosArs,
      retornoTotalUsd,
      retornoTotalArs,
      retornoPct,
      benchmarks:
        Object.keys(benchmarksSnapshot).length > 0
          ? benchmarksSnapshot
          : undefined,
      events,
    });
  }

  // Si toda la historia ocurre en un solo día (ej. usuario cargó hoy su primera compra),
  // agregamos un punto ancla inicial al costo para que el gráfico dibuje una progresión clara.
  if (points.length === 1) {
    const only = points[0];
    const anchorBenchmarks: Partial<
      Record<BenchmarkPortfolioId, BenchmarkHistoryPoint>
    > = {};
    if (only.benchmarks) {
      for (const [id, b] of Object.entries(only.benchmarks) as Array<
        [BenchmarkPortfolioId, BenchmarkHistoryPoint]
      >) {
        anchorBenchmarks[id] = {
          valuacionUsd: b.invertidoUsd,
          valuacionArs: b.invertidoArs,
          invertidoUsd: b.invertidoUsd,
          invertidoArs: b.invertidoArs,
          retornoTotalUsd: 0,
          retornoTotalArs: 0,
          retornoPct: 0,
        };
      }
    }
    points.unshift({
      ...only,
      label: "Inicio",
      isToday: false,
      isBaselineAnchor: true,
      valuacionUsd: only.invertidoUsd,
      valuacionArs: only.invertidoArs,
      gananciaNoRealizadaUsd: 0,
      gananciaNoRealizadaArs: 0,
      retornoTotalUsd: 0,
      retornoTotalArs: 0,
      retornoPct: 0,
      benchmarks:
        Object.keys(anchorBenchmarks).length > 0 ? anchorBenchmarks : undefined,
      events: [],
    });
  }

  // Construir resúmenes finales de cada cartera benchmark frente a la cartera real del usuario
  const lastPoint = points[points.length - 1];
  const finalBenchFx = resolveBenchmarkFxOnDate(finalDate, true);
  const benchmarkSummaries = makeEmptyBenchmarkSummaries();

  for (const runtime of benchmarkRuntimes) {
    if (!runtime.available || !lastPoint) continue;
    const snap = lastPoint.benchmarks?.[runtime.def.id];
    if (!snap) continue;

    let totalRealizedUsd = 0;
    let totalRealizedArs = 0;
    const constituentRows: BenchmarkConstituentSummary[] = [];

    for (const c of runtime.def.constituents) {
      const series = cleanedBenchmarks[c.symbol]!;
      const price = resolveBenchmarkPriceOnDate(series, finalDate);
      const st = runtime.constituents.get(c.symbol)!;
      const valUsd = st.units * price;
      const valArs = valUsd * finalBenchFx;
      const retUsd = valUsd - st.costUsd + st.realizedUsd;
      const retArs = valArs - st.costArs + st.realizedArs;
      const retPct =
        st.costUsd > QTY_EPSILON ? (retUsd / st.costUsd) * 100 : 0;

      totalRealizedUsd += st.realizedUsd;
      totalRealizedArs += st.realizedArs;

      constituentRows.push({
        symbol: c.symbol,
        name: c.name,
        region: c.region,
        targetWeightPct: Math.round(c.weight * 100),
        currentWeightPct:
          snap.valuacionUsd > QTY_EPSILON
            ? (valUsd / snap.valuacionUsd) * 100
            : Math.round(c.weight * 100),
        color: c.color,
        units: st.units,
        costoUsd: st.costUsd,
        costoArs: st.costArs,
        valuacionUsd: valUsd,
        valuacionArs: valArs,
        retornoUsd: retUsd,
        retornoArs: retArs,
        retornoPct: retPct,
      });
    }

    benchmarkSummaries[runtime.def.id] = {
      id: runtime.def.id,
      name: runtime.def.name,
      shortName: runtime.def.shortName,
      description: runtime.def.description,
      colorLight: runtime.def.colorLight,
      colorDark: runtime.def.colorDark,
      available: true,
      valuacionUsd: snap.valuacionUsd,
      valuacionArs: snap.valuacionArs,
      invertidoUsd: snap.invertidoUsd,
      invertidoArs: snap.invertidoArs,
      gananciaRealizadaUsd: totalRealizedUsd,
      gananciaRealizadaArs: totalRealizedArs,
      retornoTotalUsd: snap.retornoTotalUsd,
      retornoTotalArs: snap.retornoTotalArs,
      retornoPct: snap.retornoPct,
      alphaUsd: lastPoint.retornoTotalUsd - snap.retornoTotalUsd,
      alphaArs: lastPoint.retornoTotalArs - snap.retornoTotalArs,
      alphaPctPoints: lastPoint.retornoPct - snap.retornoPct,
      constituents: constituentRows,
    };
  }

  // Calcular cobertura real de mercado sobre el patrimonio actual
  let coveredFinalUsd = 0;
  let totalFinalUsd = 0;
  for (const [assetId, st] of stateByAssetId.entries()) {
    if (st.cantidad <= QTY_EPSILON) continue;
    const asset = assetMap.get(assetId);
    if (!asset) continue;
    const val = resolveAssetValuationPrice({
      asset,
      quote: quotesByAssetId[asset.id] ?? null,
      ratesMap,
      referenceDollar,
      fallbackPpcArs: st.ppcArs,
      fallbackPpcUsd: st.ppcUsd,
    });
    const posUsd = st.cantidad * val.precioActualUsd;
    totalFinalUsd += posUsd;
    if (validHistoryByAssetId.has(asset.id)) {
      coveredFinalUsd += posUsd;
    }
  }

  const marketCoveragePct =
    totalFinalUsd > QTY_EPSILON
      ? Math.round((coveredFinalUsd / totalFinalUsd) * 100)
      : 0;

  return {
    points,
    hasMarketHistory: usedAnyMarketHistory,
    marketCoveragePct,
    firstOperationDate: firstDate,
    benchmarkSummaries,
  };
}

export function filterGrowthSeriesByRange(params: {
  points: PortfolioGrowthPoint[];
  range: PortfolioGrowthRange;
  todayIso?: string;
}): PortfolioGrowthPoint[] {
  const { points, range, todayIso = getTodayIso() } = params;
  if (points.length <= 2 || range === "ALL") return points;

  let cutoffIso = "";
  if (range === "1M") cutoffIso = subtractMonthsIso(todayIso, 1);
  else if (range === "3M") cutoffIso = subtractMonthsIso(todayIso, 3);
  else if (range === "6M") cutoffIso = subtractMonthsIso(todayIso, 6);
  else if (range === "1A") cutoffIso = subtractMonthsIso(todayIso, 12);
  else if (range === "YTD") cutoffIso = `${todayIso.slice(0, 4)}-01-01`;

  const inside = points.filter((p) => p.date >= cutoffIso);
  if (inside.length >= 2) {
    // Incluir el último punto previo al corte como ancla visual si existe
    const firstInsideIdx = points.findIndex((p) => p.date >= cutoffIso);
    if (firstInsideIdx > 0 && points[firstInsideIdx].date > cutoffIso) {
      return [points[firstInsideIdx - 1], ...inside];
    }
    return inside;
  }

  return points.slice(-2);
}

export function buildPortfolioCompositionSlices(params: {
  positions: PortfolioPosition[];
  groupBy: PortfolioCompositionGroupBy;
  currency: Currency;
  maxSlices?: number;
}): PortfolioCompositionSlice[] {
  const { positions, groupBy, currency, maxSlices } = params;
  const isUsd = currency === "USD";
  const active = positions.filter(
    (p) => (isUsd ? p.valuacionUsd : p.valuacionArs) > 0
  );

  if (active.length === 0) return [];

  const totalValue = active.reduce(
    (sum, p) => sum + (isUsd ? p.valuacionUsd : p.valuacionArs),
    0
  );
  if (totalValue <= QTY_EPSILON) return [];

  let rawSlices: PortfolioCompositionSlice[] = [];

  if (groupBy === "ASSET") {
    rawSlices = [...active]
      .sort(
        (a, b) =>
          (isUsd ? b.valuacionUsd : b.valuacionArs) -
          (isUsd ? a.valuacionUsd : a.valuacionArs)
      )
      .map((pos, idx) => {
        const value = isUsd ? pos.valuacionUsd : pos.valuacionArs;
        const valueOpposite = isUsd ? pos.valuacionArs : pos.valuacionUsd;
        const cost = isUsd ? pos.costoTotalUsd : pos.costoTotalArs;
        const pnl = isUsd
          ? pos.gananciaNoRealizadaUsd
          : pos.gananciaNoRealizadaArs;
        return {
          key: pos.asset.id,
          label: pos.asset.ticker,
          sublabel: pos.asset.nombre,
          value,
          valueOpposite,
          cost,
          pnl,
          pnlPct: pos.gananciaNoRealizadaPct,
          weightPct: (value / totalValue) * 100,
          color: PORTFOLIO_SLICE_PALETTE[idx % PORTFOLIO_SLICE_PALETTE.length],
          count: 1,
          assetId: pos.asset.id,
          assetClass: pos.asset.asset_class,
        };
      });
  } else if (groupBy === "CLASS") {
    const byClass = new Map<
      InvestmentAssetClass,
      {
        value: number;
        valueOpposite: number;
        cost: number;
        pnl: number;
        costUsd: number;
        pnlUsd: number;
        count: number;
      }
    >();

    for (const pos of active) {
      const cls = pos.asset.asset_class;
      const prev = byClass.get(cls) ?? {
        value: 0,
        valueOpposite: 0,
        cost: 0,
        pnl: 0,
        costUsd: 0,
        pnlUsd: 0,
        count: 0,
      };
      prev.value += isUsd ? pos.valuacionUsd : pos.valuacionArs;
      prev.valueOpposite += isUsd ? pos.valuacionArs : pos.valuacionUsd;
      prev.cost += isUsd ? pos.costoTotalUsd : pos.costoTotalArs;
      prev.pnl += isUsd
        ? pos.gananciaNoRealizadaUsd
        : pos.gananciaNoRealizadaArs;
      prev.costUsd += pos.costoTotalUsd;
      prev.pnlUsd += pos.gananciaNoRealizadaUsd;
      prev.count += 1;
      byClass.set(cls, prev);
    }

    rawSlices = Array.from(byClass.entries())
      .map(([cls, data]) => {
        const meta = ASSET_CLASS_META[cls];
        return {
          key: cls,
          label: meta.pluralLabel,
          sublabel: `${data.count} ${data.count === 1 ? "activo" : "activos"}`,
          value: data.value,
          valueOpposite: data.valueOpposite,
          cost: data.cost,
          pnl: data.pnl,
          pnlPct:
            data.costUsd > QTY_EPSILON
              ? (data.pnlUsd / data.costUsd) * 100
              : 0,
          weightPct: (data.value / totalValue) * 100,
          color: meta.color,
          count: data.count,
          assetClass: cls,
        };
      })
      .sort((a, b) => b.value - a.value);
  } else {
    const bySector = new Map<
      string,
      {
        value: number;
        valueOpposite: number;
        cost: number;
        pnl: number;
        costUsd: number;
        pnlUsd: number;
        count: number;
        tickers: string[];
      }
    >();

    for (const pos of active) {
      const sectorName =
        pos.asset.sector?.trim() ||
        ASSET_CLASS_META[pos.asset.asset_class].pluralLabel;
      const prev = bySector.get(sectorName) ?? {
        value: 0,
        valueOpposite: 0,
        cost: 0,
        pnl: 0,
        costUsd: 0,
        pnlUsd: 0,
        count: 0,
        tickers: [],
      };
      prev.value += isUsd ? pos.valuacionUsd : pos.valuacionArs;
      prev.valueOpposite += isUsd ? pos.valuacionArs : pos.valuacionUsd;
      prev.cost += isUsd ? pos.costoTotalUsd : pos.costoTotalArs;
      prev.pnl += isUsd
        ? pos.gananciaNoRealizadaUsd
        : pos.gananciaNoRealizadaArs;
      prev.costUsd += pos.costoTotalUsd;
      prev.pnlUsd += pos.gananciaNoRealizadaUsd;
      prev.count += 1;
      prev.tickers.push(pos.asset.ticker);
      bySector.set(sectorName, prev);
    }

    rawSlices = Array.from(bySector.entries())
      .sort((a, b) => b[1].value - a[1].value)
      .map(([sectorName, data], idx) => ({
        key: sectorName,
        label: sectorName,
        sublabel: data.tickers.slice(0, 3).join(", ") +
          (data.tickers.length > 3 ? ` +${data.tickers.length - 3}` : ""),
        value: data.value,
        valueOpposite: data.valueOpposite,
        cost: data.cost,
        pnl: data.pnl,
        pnlPct:
          data.costUsd > QTY_EPSILON ? (data.pnlUsd / data.costUsd) * 100 : 0,
        weightPct: (data.value / totalValue) * 100,
        color: PORTFOLIO_SLICE_PALETTE[idx % PORTFOLIO_SLICE_PALETTE.length],
        count: data.count,
        groupedTickers: data.tickers,
      }));
  }

  const limit =
    maxSlices ?? (groupBy === "CLASS" ? 12 : 7);

  if (rawSlices.length <= limit) {
    return rawSlices;
  }

  const head = rawSlices.slice(0, limit - 1);
  const tail = rawSlices.slice(limit - 1);

  const tailValue = tail.reduce((s, r) => s + r.value, 0);
  const tailOpposite = tail.reduce((s, r) => s + r.valueOpposite, 0);
  const tailCost = tail.reduce((s, r) => s + r.cost, 0);
  const tailPnl = tail.reduce((s, r) => s + r.pnl, 0);
  const tailCount = tail.reduce((s, r) => s + r.count, 0);
  const tailTickers = tail.map((r) => r.label);

  return [
    ...head,
    {
      key: "__OTHER__",
      label: `Otros (${tail.length})`,
      sublabel:
        tailTickers.slice(0, 4).join(", ") +
        (tailTickers.length > 4 ? ` +${tailTickers.length - 4}` : ""),
      value: tailValue,
      valueOpposite: tailOpposite,
      cost: tailCost,
      pnl: tailPnl,
      pnlPct: tailCost > QTY_EPSILON ? (tailPnl / tailCost) * 100 : 0,
      weightPct: (tailValue / totalValue) * 100,
      color: OTHER_SLICE_COLOR,
      count: tailCount,
      groupedTickers: tailTickers,
    },
  ];
}

/**
 * Squarified treemap layout (Bruls, Huizing, van Wijk) normalized to 0..100%.
 * aspectRatio represents container width / height so tiles approach square proportions.
 */
export function computeTreemapRects(
  items: Array<{ key: string; value: number }>,
  aspectRatio = 1.45
): TreemapRect[] {
  const positive = items
    .filter((i) => Number.isFinite(i.value) && i.value > 0)
    .sort((a, b) => b.value - a.value);

  if (positive.length === 0) return [];

  const totalVal = positive.reduce((s, i) => s + i.value, 0);
  const containerW = 100 * Math.max(0.5, aspectRatio);
  const containerH = 100;
  const totalArea = containerW * containerH;

  const nodes = positive.map((item) => ({
    key: item.key,
    area: (item.value / totalVal) * totalArea,
  }));

  const rects: Array<{
    key: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }> = [];

  let x = 0;
  let y = 0;
  let w = containerW;
  let h = containerH;

  const worstRatio = (row: typeof nodes, shortSide: number): number => {
    if (row.length === 0 || shortSide <= 0) return Number.POSITIVE_INFINITY;
    const sum = row.reduce((s, n) => s + n.area, 0);
    const s2 = shortSide * shortSide;
    let maxA = 0;
    let minA = Number.POSITIVE_INFINITY;
    for (const n of row) {
      if (n.area > maxA) maxA = n.area;
      if (n.area < minA) minA = n.area;
    }
    if (minA <= 0 || sum <= 0) return Number.POSITIVE_INFINITY;
    return Math.max((s2 * maxA) / (sum * sum), (sum * sum) / (s2 * minA));
  };

  const layoutRow = (row: typeof nodes) => {
    const sum = row.reduce((s, n) => s + n.area, 0);
    if (sum <= 0 || w <= 0 || h <= 0) return;

    if (w >= h) {
      // Columna vertical a la izquierda
      const rowW = sum / h;
      let currY = y;
      for (const n of row) {
        const itemH = n.area / rowW;
        rects.push({ key: n.key, x, y: currY, w: rowW, h: itemH });
        currY += itemH;
      }
      x += rowW;
      w = Math.max(0, w - rowW);
    } else {
      // Fila horizontal arriba
      const rowH = sum / w;
      let currX = x;
      for (const n of row) {
        const itemW = n.area / rowH;
        rects.push({ key: n.key, x: currX, y, w: itemW, h: rowH });
        currX += itemW;
      }
      y += rowH;
      h = Math.max(0, h - rowH);
    }
  };

  let remaining = [...nodes];
  while (remaining.length > 0) {
    const shortSide = Math.min(w, h);
    const row: typeof nodes = [remaining[0]];
    remaining = remaining.slice(1);

    while (remaining.length > 0) {
      const candidate = [...row, remaining[0]];
      if (worstRatio(candidate, shortSide) <= worstRatio(row, shortSide)) {
        row.push(remaining[0]);
        remaining = remaining.slice(1);
      } else {
        break;
      }
    }

    layoutRow(row);
  }

  return rects.map((r) => ({
    key: r.key,
    x: (r.x / containerW) * 100,
    y: (r.y / containerH) * 100,
    width: (r.w / containerW) * 100,
    height: (r.h / containerH) * 100,
  }));
}
