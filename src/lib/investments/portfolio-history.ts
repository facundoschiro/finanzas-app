import { BENCHMARK_ETF_SYMBOLS } from "@/lib/investments/portfolio-analytics";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";
import type {
  AssetHistoricalPriceSeries,
  BenchmarkEtfSymbol,
  HistoricalFxPoint,
  HistoricalPricePoint,
  InvestmentAsset,
  InvestmentReferenceDollar,
  PortfolioHistoryPayload,
} from "@/types/investments";

const ASSET_HISTORY_TTL_MS = 4 * 60 * 60 * 1000; // 4 horas
const FX_HISTORY_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas
const FETCH_TIMEOUT_MS = 6000;
const MAX_LOOKBACK_DAYS = 365 * 10;

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const STABLECOINS = new Set(["USDT", "USDC", "DAI", "BUSD", "FDUSD"]);

interface MemoryCacheEntry {
  payload: unknown;
  fetchedAtMs: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();

function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

function isoToUtcMs(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y || 2020, (m || 1) - 1, d || 1);
}

function utcMsToIso(ms: number): string {
  const dt = new Date(ms);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function subtractDaysIso(iso: string, days: number): string {
  return utcMsToIso(isoToUtcMs(iso) - days * 86400000);
}

function clampStartDate(startDateIso: string, todayIso: string): string {
  const minAllowed = subtractDaysIso(todayIso, MAX_LOOKBACK_DAYS);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDateIso)) return subtractDaysIso(todayIso, 365);
  if (startDateIso < minAllowed) return minAllowed;
  if (startDateIso > todayIso) return todayIso;
  return startDateIso;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init?: RequestInit,
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readSharedCache<T>(
  cacheKey: string,
  ttlMs: number,
  forceRefresh: boolean
): Promise<{ data: T | null; staleFallback: T | null }> {
  const now = Date.now();
  const mem = memoryCache.get(cacheKey);
  if (mem && !forceRefresh && now - mem.fetchedAtMs < ttlMs) {
    return { data: mem.payload as T, staleFallback: mem.payload as T };
  }

  try {
    const reader = createAdminClient() ?? (await createServerSupabaseClient());
    if (reader) {
      const { data } = await reader
        .from("inv_market_cache")
        .select("payload, fetched_at")
        .eq("cache_key", cacheKey)
        .maybeSingle();

      if (data?.payload && data?.fetched_at) {
        const fetchedAtMs = new Date(String(data.fetched_at)).getTime();
        memoryCache.set(cacheKey, { payload: data.payload, fetchedAtMs });
        if (
          !forceRefresh &&
          Number.isFinite(fetchedAtMs) &&
          now - fetchedAtMs < ttlMs
        ) {
          return { data: data.payload as T, staleFallback: data.payload as T };
        }
        return { data: null, staleFallback: data.payload as T };
      }
    }
  } catch {
    // Fallback a memoria
  }

  return { data: null, staleFallback: mem ? (mem.payload as T) : null };
}

async function writeSharedCache(
  cacheKey: string,
  kind: "QUOTE_BATCH" | "QUOTE_SINGLE",
  payload: unknown
): Promise<void> {
  const nowMs = Date.now();
  memoryCache.set(cacheKey, { payload, fetchedAtMs: nowMs });
  try {
    const admin = createAdminClient();
    if (!admin) return;
    await admin.from("inv_market_cache").upsert(
      {
        cache_key: cacheKey,
        kind,
        payload,
        fetched_at: new Date(nowMs).toISOString(),
      },
      { onConflict: "cache_key" }
    );
  } catch {
    // Nunca romper por error de caché secundaria
  }
}

async function fetchYahooHistoricalPoints(params: {
  symbol: string;
  startDateIso: string;
  todayIso: string;
  forceRefresh: boolean;
}): Promise<HistoricalPricePoint[] | null> {
  const symbol = normalizeSymbol(params.symbol);
  if (!symbol) return null;

  const spanDays = Math.max(
    1,
    Math.round(
      (isoToUtcMs(params.todayIso) - isoToUtcMs(params.startDateIso)) / 86400000
    )
  );
  const bucket = spanDays <= 370 ? "1y" : spanDays <= 740 ? "2y" : "10y";
  const interval = spanDays <= 740 ? "1d" : "1wk";
  const cacheKey = `hist:yahoo:${symbol}:${bucket}`;

  const { data: cached, staleFallback } = await readSharedCache<
    HistoricalPricePoint[]
  >(cacheKey, ASSET_HISTORY_TTL_MS, params.forceRefresh);
  if (cached && cached.length > 0) {
    return cached;
  }

  const period1Date = subtractDaysIso(
    bucket === "1y"
      ? subtractDaysIso(params.todayIso, 380)
      : bucket === "2y"
        ? subtractDaysIso(params.todayIso, 760)
        : subtractDaysIso(params.todayIso, MAX_LOOKBACK_DAYS),
    7
  );
  const period1 = Math.floor(isoToUtcMs(period1Date) / 1000);
  const period2 = Math.floor(Date.now() / 1000) + 86400;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?period1=${period1}&period2=${period2}&interval=${interval}`;

  const raw = await fetchJsonWithTimeout<{
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
        };
      }>;
    };
  }>(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": BROWSER_UA,
    },
  });

  const series = raw?.chart?.result?.[0];
  const timestamps = series?.timestamp ?? [];
  const closes = series?.indicators?.quote?.[0]?.close ?? [];

  if (timestamps.length === 0 || closes.length === 0) {
    return staleFallback ?? null;
  }

  const byDate = new Map<string, number>();
  const len = Math.min(timestamps.length, closes.length);
  for (let i = 0; i < len; i++) {
    const ts = timestamps[i];
    const close = closes[i];
    if (
      typeof ts === "number" &&
      Number.isFinite(ts) &&
      typeof close === "number" &&
      Number.isFinite(close) &&
      close > 0
    ) {
      byDate.set(utcMsToIso(ts * 1000), Number(close.toFixed(6)));
    }
  }

  const points: HistoricalPricePoint[] = Array.from(byDate.entries())
    .map(([date, price]) => ({ date, price }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (points.length > 0) {
    await writeSharedCache(cacheKey, "QUOTE_SINGLE", points);
    return points;
  }

  return staleFallback ?? null;
}

/**
 * Descarga precios ajustados por dividendos y splits (Total Return / adjclose)
 * para los ETFs benchmark pasivos (SPY, IWM, VEA, IEMG).
 */
async function fetchYahooTotalReturnPoints(params: {
  symbol: BenchmarkEtfSymbol;
  startDateIso: string;
  todayIso: string;
  forceRefresh: boolean;
}): Promise<HistoricalPricePoint[] | null> {
  const symbol = normalizeSymbol(params.symbol);
  if (!symbol) return null;

  const spanDays = Math.max(
    1,
    Math.round(
      (isoToUtcMs(params.todayIso) - isoToUtcMs(params.startDateIso)) / 86400000
    )
  );
  const bucket = spanDays <= 370 ? "1y" : spanDays <= 740 ? "2y" : "10y";
  const interval = spanDays <= 740 ? "1d" : "1wk";
  const cacheKey = `hist:yahoo-tr:${symbol}:${bucket}`;

  const { data: cached, staleFallback } = await readSharedCache<
    HistoricalPricePoint[]
  >(cacheKey, ASSET_HISTORY_TTL_MS, params.forceRefresh);
  if (cached && cached.length > 0) {
    return cached;
  }

  const period1Date = subtractDaysIso(
    bucket === "1y"
      ? subtractDaysIso(params.todayIso, 380)
      : bucket === "2y"
        ? subtractDaysIso(params.todayIso, 760)
        : subtractDaysIso(params.todayIso, MAX_LOOKBACK_DAYS),
    10
  );
  const period1 = Math.floor(isoToUtcMs(period1Date) / 1000);
  const period2 = Math.floor(Date.now() / 1000) + 86400;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?period1=${period1}&period2=${period2}&interval=${interval}&events=div,splits`;

  const raw = await fetchJsonWithTimeout<{
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          regularMarketTime?: number;
        };
        timestamp?: number[];
        indicators?: {
          quote?: Array<{ close?: Array<number | null> }>;
          adjclose?: Array<{ adjclose?: Array<number | null> }>;
        };
      }>;
    };
  }>(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": BROWSER_UA,
    },
  });

  const series = raw?.chart?.result?.[0];
  const timestamps = series?.timestamp ?? [];
  const closes = series?.indicators?.quote?.[0]?.close ?? [];
  const adjCloses = series?.indicators?.adjclose?.[0]?.adjclose ?? [];

  if (timestamps.length === 0 || (closes.length === 0 && adjCloses.length === 0)) {
    return staleFallback ?? null;
  }

  const byDate = new Map<string, number>();
  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    const adj = adjCloses[i];
    const rawClose = closes[i];
    const price =
      typeof adj === "number" && Number.isFinite(adj) && adj > 0
        ? adj
        : typeof rawClose === "number" &&
            Number.isFinite(rawClose) &&
            rawClose > 0
          ? rawClose
          : null;

    if (typeof ts === "number" && Number.isFinite(ts) && price !== null) {
      byDate.set(utcMsToIso(ts * 1000), Number(price.toFixed(6)));
    }
  }

  // Incorporar último precio de mercado en vivo con su fecha real de cotización
  const livePrice = series?.meta?.regularMarketPrice;
  const liveTime = series?.meta?.regularMarketTime;
  if (
    typeof livePrice === "number" &&
    Number.isFinite(livePrice) &&
    livePrice > 0 &&
    typeof liveTime === "number" &&
    Number.isFinite(liveTime) &&
    liveTime > 0
  ) {
    byDate.set(utcMsToIso(liveTime * 1000), Number(livePrice.toFixed(6)));
  }

  const points: HistoricalPricePoint[] = Array.from(byDate.entries())
    .map(([date, price]) => ({ date, price }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (points.length > 0) {
    await writeSharedCache(cacheKey, "QUOTE_SINGLE", points);
    return points;
  }

  return staleFallback ?? null;
}

async function fetchBinanceHistoricalPoints(params: {
  ticker: string;
  startDateIso: string;
  todayIso: string;
  forceRefresh: boolean;
}): Promise<HistoricalPricePoint[] | null> {
  const ticker = normalizeSymbol(params.ticker);
  if (!ticker) return null;

  if (STABLECOINS.has(ticker)) {
    return [
      { date: subtractDaysIso(params.startDateIso, 7), price: 1 },
      { date: params.todayIso, price: 1 },
    ];
  }

  const spanDays = Math.max(
    1,
    Math.round(
      (isoToUtcMs(params.todayIso) - isoToUtcMs(params.startDateIso)) / 86400000
    )
  );
  const interval = spanDays <= 950 ? "1d" : "1w";
  const cacheKey = `hist:binance:${ticker}:${interval}`;

  const { data: cached, staleFallback } = await readSharedCache<
    HistoricalPricePoint[]
  >(cacheKey, ASSET_HISTORY_TTL_MS, params.forceRefresh);
  if (cached && cached.length > 0) {
    return cached;
  }

  const startMs = isoToUtcMs(
    subtractDaysIso(
      interval === "1d"
        ? subtractDaysIso(params.todayIso, 950)
        : subtractDaysIso(params.todayIso, MAX_LOOKBACK_DAYS),
      7
    )
  );

  const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(
    `${ticker}USDT`
  )}&interval=${interval}&startTime=${startMs}&limit=1000`;

  const raw = await fetchJsonWithTimeout<Array<Array<string | number>>>(url, {
    headers: { Accept: "application/json" },
  });

  if (!Array.isArray(raw) || raw.length === 0) {
    return staleFallback ?? null;
  }

  const byDate = new Map<string, number>();
  for (const row of raw) {
    const openTime = Number(row[0]);
    const close = Number(row[4]);
    if (
      Number.isFinite(openTime) &&
      openTime > 0 &&
      Number.isFinite(close) &&
      close > 0
    ) {
      byDate.set(utcMsToIso(openTime), Number(close.toFixed(6)));
    }
  }

  const points: HistoricalPricePoint[] = Array.from(byDate.entries())
    .map(([date, price]) => ({ date, price }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (points.length > 0) {
    await writeSharedCache(cacheKey, "QUOTE_SINGLE", points);
    return points;
  }

  return staleFallback ?? null;
}

async function fetchHistoricalFxSeries(params: {
  fxType: "CCL" | "MEP" | "CRIPTO";
  minDateIso: string;
  forceRefresh: boolean;
}): Promise<HistoricalFxPoint[]> {
  const casaMap: Record<"CCL" | "MEP" | "CRIPTO", string> = {
    CCL: "contadoconliqui",
    MEP: "bolsa",
    CRIPTO: "cripto",
  };
  const casa = casaMap[params.fxType];
  const cacheKey = `hist:fx:${casa}`;

  const { data: cached, staleFallback } = await readSharedCache<
    HistoricalFxPoint[]
  >(cacheKey, FX_HISTORY_TTL_MS, params.forceRefresh);

  let fullSeries: HistoricalFxPoint[] | null = cached;

  if (!fullSeries || fullSeries.length === 0) {
    const raw = await fetchJsonWithTimeout<
      Array<{ fecha?: string; compra?: number; venta?: number }>
    >(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}`, {
      headers: { Accept: "application/json" },
    });

    if (Array.isArray(raw) && raw.length > 0) {
      const fiveYearsAgo = subtractDaysIso(getTodayIso(), MAX_LOOKBACK_DAYS + 30);
      const byDate = new Map<string, number>();
      for (const item of raw) {
        const fecha = typeof item.fecha === "string" ? item.fecha.slice(0, 10) : "";
        if (!fecha || fecha < fiveYearsAgo) continue;
        const rate = Number(item.venta) || Number(item.compra);
        if (Number.isFinite(rate) && rate > 0) {
          byDate.set(fecha, rate);
        }
      }
      fullSeries = Array.from(byDate.entries())
        .map(([date, rate]) => ({ date, rate }))
        .sort((a, b) => a.date.localeCompare(b.date));

      if (fullSeries.length > 0) {
        await writeSharedCache(cacheKey, "QUOTE_BATCH", fullSeries);
      }
    }
  }

  const usable = fullSeries && fullSeries.length > 0 ? fullSeries : staleFallback ?? [];
  const cutoff = subtractDaysIso(params.minDateIso, 10);
  return usable.filter((pt) => pt.date >= cutoff);
}

export async function resolvePortfolioHistory(params: {
  assets: InvestmentAsset[];
  startDate: string;
  referenceDollar: InvestmentReferenceDollar;
  forceRefresh?: boolean;
}): Promise<PortfolioHistoryPayload> {
  const { assets, referenceDollar, forceRefresh = false } = params;
  const todayIso = getTodayIso();
  const clampedStart = clampStartDate(params.startDate, todayIso);
  const filterCutoff = subtractDaysIso(clampedStart, 10);
  const fetchedAt = new Date().toISOString();

  if (assets.length === 0) {
    return {
      pricesByAssetId: {},
      fxByType: {},
      benchmarksBySymbol: {},
      fetchedAt,
    };
  }

  const pricesByAssetId: Record<string, AssetHistoricalPriceSeries> = {};
  const fxByType: Partial<Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]>> =
    {};
  const benchmarksBySymbol: Partial<
    Record<BenchmarkEtfSymbol, HistoricalPricePoint[]>
  > = {};

  const needsCryptoFx = assets.some((a) => a.asset_class === "CRIPTO");
  const fxTypesToFetch: Array<"CCL" | "MEP" | "CRIPTO"> = [referenceDollar];
  if (needsCryptoFx) fxTypesToFetch.push("CRIPTO");

  // Deduplicar promesas de símbolos repetidos
  const yahooPromiseBySymbol = new Map<
    string,
    Promise<HistoricalPricePoint[] | null>
  >();
  const getYahoo = (symbol: string) => {
    const key = normalizeSymbol(symbol);
    let p = yahooPromiseBySymbol.get(key);
    if (!p) {
      p = fetchYahooHistoricalPoints({
        symbol: key,
        startDateIso: clampedStart,
        todayIso,
        forceRefresh,
      });
      yahooPromiseBySymbol.set(key, p);
    }
    return p;
  };

  const jobs: Array<Promise<void>> = [];

  // Descargar series de los benchmarks por defecto: ETFs Total Return (SPY, IWM, VEA, IEMG) + Bitcoin spot (BTC)
  for (const sym of BENCHMARK_ETF_SYMBOLS) {
    jobs.push(
      (async () => {
        let pts: HistoricalPricePoint[] | null = null;
        if (sym === "BTC") {
          pts = await fetchBinanceHistoricalPoints({
            ticker: "BTC",
            startDateIso: clampedStart,
            todayIso,
            forceRefresh,
          });
          if (!pts || pts.length === 0) {
            pts = await fetchYahooHistoricalPoints({
              symbol: "BTC-USD",
              startDateIso: clampedStart,
              todayIso,
              forceRefresh,
            });
          }
        } else {
          pts = await fetchYahooTotalReturnPoints({
            symbol: sym,
            startDateIso: clampedStart,
            todayIso,
            forceRefresh,
          });
        }
        if (!pts || pts.length === 0) return;
        const filtered = pts.filter((p) => p.date >= filterCutoff);
        if (filtered.length > 0) {
          benchmarksBySymbol[sym] = filtered;
        } else {
          benchmarksBySymbol[sym] = pts.slice(-2);
        }
      })()
    );
  }

  for (const fxType of fxTypesToFetch) {
    jobs.push(
      (async () => {
        const pts = await fetchHistoricalFxSeries({
          fxType,
          minDateIso: clampedStart,
          forceRefresh,
        });
        if (pts.length > 0) {
          fxByType[fxType] = pts;
        }
      })()
    );
  }

  for (const asset of assets) {
    if (
      asset.asset_class === "CEDEAR" ||
      (asset.asset_class === "ETF" && asset.moneda_cotizacion === "ARS")
    ) {
      const ratio =
        asset.ratio_cedear && asset.ratio_cedear > 0 ? asset.ratio_cedear : null;
      const usaSymbol = (asset.ticker_usa || asset.ticker).trim();

      if (usaSymbol && ratio) {
        jobs.push(
          (async () => {
            const pts = await getYahoo(usaSymbol);
            if (!pts || pts.length === 0) return;
            const scaled = pts
              .filter((p) => p.date >= filterCutoff)
              .map((p) => ({
                date: p.date,
                price: Number((p.price / ratio).toFixed(6)),
              }));
            if (scaled.length > 0) {
              pricesByAssetId[asset.id] = {
                currency: "USD",
                source: "YAHOO",
                splitAdjusted: true,
                points: scaled,
              };
            }
          })()
        );
      } else {
        jobs.push(
          (async () => {
            const pts = await getYahoo(`${asset.ticker}.BA`);
            if (!pts || pts.length === 0) return;
            const filtered = pts.filter((p) => p.date >= filterCutoff);
            if (filtered.length > 0) {
              pricesByAssetId[asset.id] = {
                currency: "ARS",
                source: "YAHOO",
                splitAdjusted: true,
                points: filtered,
              };
            }
          })()
        );
      }
      continue;
    }

    if (
      asset.asset_class === "ACCION_US" ||
      (asset.asset_class === "ETF" && asset.moneda_cotizacion === "USD")
    ) {
      const usaSymbol = (asset.ticker_usa || asset.ticker).trim();
      if (usaSymbol) {
        jobs.push(
          (async () => {
            const pts = await getYahoo(usaSymbol);
            if (!pts || pts.length === 0) return;
            const filtered = pts.filter((p) => p.date >= filterCutoff);
            if (filtered.length > 0) {
              pricesByAssetId[asset.id] = {
                currency: "USD",
                source: "YAHOO",
                splitAdjusted: true,
                points: filtered,
              };
            }
          })()
        );
      }
      continue;
    }

    if (asset.asset_class === "ACCION_AR") {
      jobs.push(
        (async () => {
          const pts = await getYahoo(`${asset.ticker}.BA`);
          if (!pts || pts.length === 0) return;
          const filtered = pts.filter((p) => p.date >= filterCutoff);
          if (filtered.length > 0) {
            pricesByAssetId[asset.id] = {
              currency: "ARS",
              source: "YAHOO",
              splitAdjusted: true,
              points: filtered,
            };
          }
        })()
      );
      continue;
    }

    if (asset.asset_class === "CRIPTO") {
      jobs.push(
        (async () => {
          const pts = await fetchBinanceHistoricalPoints({
            ticker: asset.ticker,
            startDateIso: clampedStart,
            todayIso,
            forceRefresh,
          });
          if (!pts || pts.length === 0) return;
          const filtered = pts.filter((p) => p.date >= filterCutoff);
          if (filtered.length > 0) {
            const isStable = STABLECOINS.has(normalizeSymbol(asset.ticker));
            pricesByAssetId[asset.id] = {
              currency: "USD",
              source: isStable ? "STABLECOIN" : "BINANCE",
              splitAdjusted: false,
              points: filtered,
            };
          }
        })()
      );
    }
  }

  await Promise.allSettled(jobs);

  return {
    pricesByAssetId,
    fxByType,
    benchmarksBySymbol,
    fetchedAt,
  };
}
