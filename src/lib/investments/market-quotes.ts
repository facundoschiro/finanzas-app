import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { computeYahooDailyChangePct } from "@/lib/investments/yahoo-chart-utils";
import type { Currency, ExchangeRateType } from "@/types/finance";
import type {
  InvestmentAsset,
  MarketQuote,
  MarketQuoteSource,
} from "@/types/investments";

const QUOTE_BATCH_TTL_MS = 5 * 60 * 1000; // 5 minutos
const FCI_BATCH_TTL_MS = 60 * 60 * 1000; // 60 minutos
const FETCH_TIMEOUT_MS = 5000;

interface MemoryCacheEntry {
  payload: unknown;
  fetchedAtMs: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();

export type Data912Panel =
  | "arg_cedears"
  | "arg_stocks"
  | "arg_bonds"
  | "arg_notes"
  | "arg_corp";

export interface Data912Row {
  symbol: string;
  c: number;
  px_bid: number | null;
  px_ask: number | null;
  pct_change: number | null;
  v: number | null;
}

interface FciRow {
  fondo: string;
  vcp: number;
  fecha?: string;
}

const COINGECKO_ID_BY_TICKER: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  ADA: "cardano",
  XRP: "ripple",
  DOT: "polkadot",
  LINK: "chainlink",
  MATIC: "matic-network",
  POL: "matic-network",
  AVAX: "avalanche-2",
  LTC: "litecoin",
  DOGE: "dogecoin",
  ARB: "arbitrum",
  OP: "optimism",
};

const STABLECOINS = new Set(["USDT", "USDC", "DAI", "BUSD", "FDUSD"]);

function normalizeSymbolKey(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function normalizeFciName(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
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
  if (mem) {
    if (!forceRefresh && now - mem.fetchedAtMs < ttlMs) {
      return { data: mem.payload as T, staleFallback: mem.payload as T };
    }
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
        const fetchedAtMs = new Date(data.fetched_at as string).getTime();
        memoryCache.set(cacheKey, { payload: data.payload, fetchedAtMs });
        if (!forceRefresh && Number.isFinite(fetchedAtMs) && now - fetchedAtMs < ttlMs) {
          return {
            data: data.payload as T,
            staleFallback: data.payload as T,
          };
        }
        return {
          data: null,
          staleFallback: data.payload as T,
        };
      }
    }
  } catch {
    // Fallback al cache en memoria si DB no está disponible
  }

  return {
    data: null,
    staleFallback: mem ? (mem.payload as T) : null,
  };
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
    // Nunca fallar por caché secundaria
  }
}

function toFiniteNumber(val: unknown): number | null {
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

export async function fetchData912Panel(
  panel: Data912Panel,
  forceRefresh: boolean
): Promise<Record<string, Data912Row>> {
  const cacheKey = `data912:${panel}`;
  const { data: cached, staleFallback } = await readSharedCache<
    Record<string, Data912Row>
  >(cacheKey, QUOTE_BATCH_TTL_MS, forceRefresh);
  if (cached) return cached;

  const raw = await fetchJsonWithTimeout<Array<Record<string, unknown>>>(
    `https://data912.com/live/${panel}`,
    {
      headers: { Accept: "application/json" },
    }
  );

  if (!Array.isArray(raw) || raw.length === 0) {
    return staleFallback ?? {};
  }

  const map: Record<string, Data912Row> = {};
  for (const item of raw) {
    const symbolRaw = typeof item.symbol === "string" ? item.symbol : "";
    const symbol = normalizeSymbolKey(symbolRaw);
    if (!symbol) continue;

    const c = toFiniteNumber(item.c) ?? 0;
    const pxBid = toFiniteNumber(item.px_bid);
    const pxAsk = toFiniteNumber(item.px_ask);
    const pctChange = toFiniteNumber(item.pct_change);
    const volume = toFiniteNumber(item.v);

    map[symbol] = {
      symbol,
      c,
      px_bid: pxBid && pxBid > 0 ? pxBid : null,
      px_ask: pxAsk && pxAsk > 0 ? pxAsk : null,
      pct_change: pctChange,
      v: volume,
    };
  }

  if (Object.keys(map).length > 0) {
    await writeSharedCache(cacheKey, "QUOTE_BATCH", map);
    return map;
  }

  return staleFallback ?? {};
}

async function fetchArgentinaDatosFcis(
  forceRefresh: boolean
): Promise<FciRow[]> {
  const cacheKey = "argentinadatos:fci";
  const { data: cached, staleFallback } = await readSharedCache<FciRow[]>(
    cacheKey,
    FCI_BATCH_TTL_MS,
    forceRefresh
  );
  if (cached) return cached;

  const categories = [
    "mercadoDinero",
    "rentaFija",
    "rentaMixta",
    "rentaVariable",
    "retornoTotal",
  ];

  const results = await Promise.allSettled(
    categories.map((cat) =>
      fetchJsonWithTimeout<Array<Record<string, unknown>>>(
        `https://api.argentinadatos.com/v1/finanzas/fci/${cat}/ultimo`,
        { headers: { Accept: "application/json" } },
        6000
      )
    )
  );

  const rows: FciRow[] = [];
  for (const res of results) {
    if (res.status !== "fulfilled" || !Array.isArray(res.value)) continue;
    for (const item of res.value) {
      const fondo = typeof item.fondo === "string" ? item.fondo.trim() : "";
      const vcp = toFiniteNumber(item.vcp);
      if (fondo && vcp && vcp > 0) {
        rows.push({
          fondo,
          vcp,
          fecha: typeof item.fecha === "string" ? item.fecha : undefined,
        });
      }
    }
  }

  if (rows.length > 0) {
    await writeSharedCache(cacheKey, "QUOTE_BATCH", rows);
    return rows;
  }

  return staleFallback ?? [];
}

function matchFciRow(asset: InvestmentAsset, fciRows: FciRow[]): FciRow | null {
  if (fciRows.length === 0) return null;
  const targets = [asset.fci_slug, asset.nombre, asset.ticker]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(normalizeFciName)
    .filter(Boolean);

  if (targets.length === 0) return null;

  for (const target of targets) {
    const exact = fciRows.find((r) => normalizeFciName(r.fondo) === target);
    if (exact) return exact;
  }

  for (const target of targets) {
    if (target.length < 4) continue;
    const partial = fciRows.find((r) => {
      const normalized = normalizeFciName(r.fondo);
      return normalized.includes(target) || target.includes(normalized);
    });
    if (partial) return partial;
  }

  return null;
}

interface CachedSingleQuote {
  price: number;
  changePct: number | null;
  volume: number | null;
  source: MarketQuoteSource;
  updatedAt: string;
}

async function fetchYahooQuote(
  symbolRaw: string,
  forceRefresh: boolean
): Promise<CachedSingleQuote | null> {
  const symbol = symbolRaw.trim().toUpperCase();
  if (!symbol) return null;

  const cacheKey = `yahoo:${symbol}`;
  const { data: cached, staleFallback } =
    await readSharedCache<CachedSingleQuote>(
      cacheKey,
      QUOTE_BATCH_TTL_MS,
      forceRefresh
    );
  if (cached) return cached;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
  const raw = await fetchJsonWithTimeout<{
    chart?: {
      result?: Array<{
        meta?: {
          regularMarketPrice?: number;
          chartPreviousClose?: number;
          previousClose?: number;
          regularMarketVolume?: number;
        };
      }>;
    };
  }>(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "Mozilla/5.0 (compatible; BitacoraFinanciera/1.0)",
    },
  });

  const meta = raw?.chart?.result?.[0]?.meta;
  const price = toFiniteNumber(meta?.regularMarketPrice);
  if (price && price > 0) {
    const changePct = computeYahooDailyChangePct({
      price,
      previousClose: toFiniteNumber(meta?.previousClose),
      chartPreviousClose: toFiniteNumber(meta?.chartPreviousClose),
      isOneDayRange: true,
    });
    const result: CachedSingleQuote = {
      price,
      changePct,
      volume: toFiniteNumber(meta?.regularMarketVolume),
      source: "YAHOO",
      updatedAt: new Date().toISOString(),
    };
    await writeSharedCache(cacheKey, "QUOTE_SINGLE", result);
    return result;
  }

  return staleFallback ?? null;
}

async function fetchCryptoQuote(
  tickerRaw: string,
  forceRefresh: boolean
): Promise<CachedSingleQuote | null> {
  const ticker = normalizeSymbolKey(tickerRaw);
  if (!ticker) return null;

  if (STABLECOINS.has(ticker)) {
    return {
      price: 1,
      changePct: 0,
      volume: null,
      source: "BINANCE",
      updatedAt: new Date().toISOString(),
    };
  }

  const cacheKey = `crypto:${ticker}`;
  const { data: cached, staleFallback } =
    await readSharedCache<CachedSingleQuote>(
      cacheKey,
      QUOTE_BATCH_TTL_MS,
      forceRefresh
    );
  if (cached) return cached;

  // 1. Binance data-api (libre de restricciones geo habituales)
  const binance = await fetchJsonWithTimeout<{
    lastPrice?: string;
    priceChangePercent?: string;
    volume?: string;
  }>(
    `https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${encodeURIComponent(
      `${ticker}USDT`
    )}`,
    { headers: { Accept: "application/json" } }
  );

  const binancePrice = toFiniteNumber(binance?.lastPrice);
  if (binancePrice && binancePrice > 0) {
    const result: CachedSingleQuote = {
      price: binancePrice,
      changePct: toFiniteNumber(binance?.priceChangePercent),
      volume: toFiniteNumber(binance?.volume),
      source: "BINANCE",
      updatedAt: new Date().toISOString(),
    };
    await writeSharedCache(cacheKey, "QUOTE_SINGLE", result);
    return result;
  }

  // 2. Fallback CoinGecko
  const geckoId = COINGECKO_ID_BY_TICKER[ticker] ?? ticker.toLowerCase();
  const gecko = await fetchJsonWithTimeout<
    Record<string, { usd?: number; usd_24h_change?: number }>
  >(
    `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(
      geckoId
    )}&vs_currencies=usd&include_24hr_change=true`,
    { headers: { Accept: "application/json" } }
  );

  const geckoEntry = gecko?.[geckoId];
  const geckoPrice = toFiniteNumber(geckoEntry?.usd);
  if (geckoPrice && geckoPrice > 0) {
    const result: CachedSingleQuote = {
      price: geckoPrice,
      changePct:
        geckoEntry?.usd_24h_change !== undefined
          ? Number(Number(geckoEntry.usd_24h_change).toFixed(2))
          : null,
      volume: null,
      source: "COINGECKO",
      updatedAt: new Date().toISOString(),
    };
    await writeSharedCache(cacheKey, "QUOTE_SINGLE", result);
    return result;
  }

  return staleFallback ?? null;
}

function pickPanelPrice(row: Data912Row | undefined): number {
  if (!row) return 0;
  if (row.c > 0) return row.c;
  if (row.px_bid && row.px_bid > 0) return row.px_bid;
  if (row.px_ask && row.px_ask > 0) return row.px_ask;
  return 0;
}

export async function resolveQuotesForAssets(params: {
  assets: InvestmentAsset[];
  ratesMap: Record<ExchangeRateType, number>;
  forceRefresh?: boolean;
}): Promise<{
  quotes: Record<string, MarketQuote>;
  fetchedAt: string;
}> {
  const { assets, ratesMap, forceRefresh = false } = params;
  const nowIso = new Date().toISOString();
  const quotes: Record<string, MarketQuote> = {};

  if (assets.length === 0) {
    return { quotes, fetchedAt: nowIso };
  }

  // Separar activos que tienen precio manual override vs activos a consultar
  const autoAssets = assets.filter(
    (a) =>
      !(a.precio_manual_ars && a.precio_manual_ars > 0) &&
      !(a.precio_manual_usd && a.precio_manual_usd > 0)
  );

  for (const asset of assets) {
    if (asset.precio_manual_usd && asset.precio_manual_usd > 0) {
      quotes[asset.id] = {
        symbol: asset.ticker,
        price: asset.precio_manual_usd,
        currency: "USD",
        bid: null,
        ask: null,
        priceUsd: asset.precio_manual_usd,
        bidUsd: null,
        askUsd: null,
        changePct: null,
        volume: null,
        source: "MANUAL",
        isSynthetic: false,
        updatedAt: asset.updated_at ?? nowIso,
      };
    } else if (asset.precio_manual_ars && asset.precio_manual_ars > 0) {
      quotes[asset.id] = {
        symbol: asset.ticker,
        price: asset.precio_manual_ars,
        currency: "ARS",
        bid: null,
        ask: null,
        priceUsd: null,
        bidUsd: null,
        askUsd: null,
        changePct: null,
        volume: null,
        source: "MANUAL",
        isSynthetic: false,
        updatedAt: asset.updated_at ?? nowIso,
      };
    }
  }

  // Determinar paneles necesarios en paralelo (1 fetch por panel)
  const needsCedears = autoAssets.some(
    (a) => a.asset_class === "CEDEAR" || (a.asset_class === "ETF" && a.moneda_cotizacion === "ARS")
  );
  const needsStocks = autoAssets.some((a) => a.asset_class === "ACCION_AR");
  const needsBonds = autoAssets.some((a) => a.asset_class === "BONO");
  const needsCorp = autoAssets.some((a) => a.asset_class === "ON");
  const needsFci = autoAssets.some((a) => a.asset_class === "FCI");

  const emptyPanel: Record<string, Data912Row> = {};
  const [cedearsMap, stocksMap, bondsMap, notesMap, corpMap, fciRows] =
    await Promise.all([
      needsCedears
        ? fetchData912Panel("arg_cedears", forceRefresh)
        : Promise.resolve(emptyPanel),
      needsStocks
        ? fetchData912Panel("arg_stocks", forceRefresh)
        : Promise.resolve(emptyPanel),
      needsBonds
        ? fetchData912Panel("arg_bonds", forceRefresh)
        : Promise.resolve(emptyPanel),
      needsBonds
        ? fetchData912Panel("arg_notes", forceRefresh)
        : Promise.resolve(emptyPanel),
      needsCorp
        ? fetchData912Panel("arg_corp", forceRefresh)
        : Promise.resolve(emptyPanel),
      needsFci
        ? fetchArgentinaDatosFcis(forceRefresh)
        : Promise.resolve([] as FciRow[]),
    ]);

  // Resolver activos síncronos contra paneles ya descargados y recolectar consultas individuales (USA / Cripto / Sintéticos)
  const individualJobs: Array<Promise<void>> = [];

  for (const asset of autoAssets) {
    const tickerKey = normalizeSymbolKey(asset.ticker);
    const tickerUsdKey = asset.ticker_usd
      ? normalizeSymbolKey(asset.ticker_usd)
      : null;

    if (
      asset.asset_class === "CEDEAR" ||
      (asset.asset_class === "ETF" && asset.moneda_cotizacion === "ARS")
    ) {
      const rowArs = cedearsMap[tickerKey];
      const rowUsd = tickerUsdKey ? cedearsMap[tickerUsdKey] : undefined;
      const priceArs = pickPanelPrice(rowArs);
      const priceUsd = pickPanelPrice(rowUsd);

      if (priceArs > 0) {
        quotes[asset.id] = {
          symbol: asset.ticker,
          price: priceArs,
          currency: "ARS",
          bid: rowArs?.px_bid ?? null,
          ask: rowArs?.px_ask ?? null,
          priceUsd: priceUsd > 0 ? priceUsd : null,
          bidUsd: rowUsd?.px_bid ?? null,
          askUsd: rowUsd?.px_ask ?? null,
          changePct: rowArs?.pct_change ?? null,
          volume: rowArs?.v ?? null,
          volumeUsd: rowUsd?.v ?? null,
          source: "DATA912",
          isSynthetic: false,
          updatedAt: nowIso,
        };
        continue;
      }

      // Fallback sintético: (Precio USA / ratio CEDEAR) * CCL
      const usaSymbol = (asset.ticker_usa || asset.ticker).trim();
      const ratio = asset.ratio_cedear && asset.ratio_cedear > 0 ? asset.ratio_cedear : null;
      if (usaSymbol && ratio) {
        individualJobs.push(
          (async () => {
            const yahoo = await fetchYahooQuote(usaSymbol, forceRefresh);
            if (!yahoo || yahoo.price <= 0) return;
            const ccl = ratesMap.CCL > 0 ? ratesMap.CCL : ratesMap.MEP || 1200;
            const syntheticArs = (yahoo.price / ratio) * ccl;
            quotes[asset.id] = {
              symbol: asset.ticker,
              price: Number(syntheticArs.toFixed(2)),
              currency: "ARS",
              bid: null,
              ask: null,
              priceUsd: Number((yahoo.price / ratio).toFixed(4)),
              bidUsd: null,
              askUsd: null,
              changePct: yahoo.changePct,
              volume: yahoo.volume,
              source: "SYNTHETIC",
              isSynthetic: true,
              updatedAt: yahoo.updatedAt,
            };
          })()
        );
      }
      continue;
    }

    if (asset.asset_class === "ACCION_AR") {
      const row = stocksMap[tickerKey];
      const price = pickPanelPrice(row);
      if (price > 0) {
        quotes[asset.id] = {
          symbol: asset.ticker,
          price,
          currency: "ARS",
          bid: row?.px_bid ?? null,
          ask: row?.px_ask ?? null,
          priceUsd: null,
          bidUsd: null,
          askUsd: null,
          changePct: row?.pct_change ?? null,
          volume: row?.v ?? null,
          source: "DATA912",
          isSynthetic: false,
          updatedAt: nowIso,
        };
      }
      continue;
    }

    if (asset.asset_class === "BONO") {
      const rowArs = bondsMap[tickerKey] ?? notesMap[tickerKey];
      const rowUsd = tickerUsdKey
        ? bondsMap[tickerUsdKey] ?? notesMap[tickerUsdKey]
        : undefined;

      const preferUsd = asset.moneda_cotizacion === "USD";
      const primaryRow = preferUsd ? rowUsd ?? rowArs : rowArs;
      const primaryPrice = pickPanelPrice(primaryRow);
      const usdPrice = pickPanelPrice(rowUsd);

      if (primaryPrice > 0) {
        const resolvedCurrency: Currency =
          preferUsd && rowUsd ? "USD" : "ARS";
        quotes[asset.id] = {
          symbol: asset.ticker,
          price: primaryPrice,
          currency: resolvedCurrency,
          bid: primaryRow?.px_bid ?? null,
          ask: primaryRow?.px_ask ?? null,
          priceUsd: usdPrice > 0 ? usdPrice : null,
          bidUsd: rowUsd?.px_bid ?? null,
          askUsd: rowUsd?.px_ask ?? null,
          changePct: primaryRow?.pct_change ?? null,
          volume: primaryRow?.v ?? null,
          volumeUsd: rowUsd?.v ?? null,
          source: "DATA912",
          isSynthetic: false,
          updatedAt: nowIso,
        };
      }
      continue;
    }

    if (asset.asset_class === "ON") {
      const rowArs = corpMap[tickerKey];
      const rowUsd = tickerUsdKey ? corpMap[tickerUsdKey] : undefined;
      const preferUsd = asset.moneda_cotizacion === "USD";
      const primaryRow = preferUsd ? rowUsd ?? rowArs : rowArs ?? rowUsd;
      const primaryPrice = pickPanelPrice(primaryRow);
      const usdPrice = pickPanelPrice(rowUsd);

      if (primaryPrice > 0) {
        const resolvedCurrency: Currency =
          (preferUsd && rowUsd) || (!rowArs && Boolean(rowUsd)) ? "USD" : "ARS";
        quotes[asset.id] = {
          symbol: asset.ticker,
          price: primaryPrice,
          currency: resolvedCurrency,
          bid: primaryRow?.px_bid ?? null,
          ask: primaryRow?.px_ask ?? null,
          priceUsd: usdPrice > 0 ? usdPrice : null,
          bidUsd: rowUsd?.px_bid ?? null,
          askUsd: rowUsd?.px_ask ?? null,
          changePct: primaryRow?.pct_change ?? null,
          volume: primaryRow?.v ?? null,
          volumeUsd: rowUsd?.v ?? null,
          source: "DATA912",
          isSynthetic: false,
          updatedAt: nowIso,
        };
      }
      continue;
    }

    if (asset.asset_class === "FCI") {
      const matched = matchFciRow(asset, fciRows);
      if (matched && matched.vcp > 0) {
        // CAFCI/ArgentinaDatos reporta el VCP cada 1.000 cuotapartes (patrimonio / ccp = vcp / 1000)
        const unitPrice = Number((matched.vcp / 1000).toFixed(6));
        quotes[asset.id] = {
          symbol: asset.ticker,
          price: unitPrice,
          currency: asset.moneda_cotizacion,
          bid: null,
          ask: null,
          priceUsd: asset.moneda_cotizacion === "USD" ? unitPrice : null,
          bidUsd: null,
          askUsd: null,
          changePct: null,
          volume: null,
          source: "ARGENTINA_DATOS",
          isSynthetic: false,
          updatedAt: matched.fecha
            ? `${matched.fecha}T18:00:00-03:00`
            : nowIso,
        };
      }
      continue;
    }

    if (
      asset.asset_class === "ACCION_US" ||
      (asset.asset_class === "ETF" && asset.moneda_cotizacion === "USD")
    ) {
      const usaSymbol = (asset.ticker_usa || asset.ticker).trim();
      if (usaSymbol) {
        individualJobs.push(
          (async () => {
            const yahoo = await fetchYahooQuote(usaSymbol, forceRefresh);
            if (!yahoo || yahoo.price <= 0) return;
            quotes[asset.id] = {
              symbol: asset.ticker,
              price: yahoo.price,
              currency: "USD",
              bid: null,
              ask: null,
              priceUsd: yahoo.price,
              bidUsd: null,
              askUsd: null,
              changePct: yahoo.changePct,
              volume: yahoo.volume,
              source: "YAHOO",
              isSynthetic: false,
              updatedAt: yahoo.updatedAt,
            };
          })()
        );
      }
      continue;
    }

    if (asset.asset_class === "CRIPTO") {
      individualJobs.push(
        (async () => {
          const crypto = await fetchCryptoQuote(asset.ticker, forceRefresh);
          if (!crypto || crypto.price <= 0) return;
          quotes[asset.id] = {
            symbol: asset.ticker,
            price: crypto.price,
            currency: "USD",
            bid: null,
            ask: null,
            priceUsd: crypto.price,
            bidUsd: null,
            askUsd: null,
            changePct: crypto.changePct,
            volume: crypto.volume,
            source: crypto.source,
            isSynthetic: false,
            updatedAt: crypto.updatedAt,
          };
        })()
      );
    }
  }

  if (individualJobs.length > 0) {
    await Promise.allSettled(individualJobs);
  }

  return { quotes, fetchedAt: nowIso };
}

export async function resolveArbitrageSnapshot(params: {
  asset: InvestmentAsset;
  ratesMap: Record<ExchangeRateType, number>;
  forceRefresh?: boolean;
}): Promise<{
  quote: MarketQuote | null;
  usaPriceUsd: number | null;
  fetchedAt: string;
}> {
  const { asset, ratesMap, forceRefresh = false } = params;
  const usaSymbol =
    asset.asset_class === "CEDEAR" || asset.asset_class === "ETF"
      ? (asset.ticker_usa || asset.ticker).trim()
      : null;

  const [resolved, yahooQuote] = await Promise.all([
    resolveQuotesForAssets({
      assets: [asset],
      ratesMap,
      forceRefresh,
    }),
    usaSymbol ? fetchYahooQuote(usaSymbol, forceRefresh) : Promise.resolve(null),
  ]);

  return {
    quote: resolved.quotes[asset.id] ?? null,
    usaPriceUsd: yahooQuote && yahooQuote.price > 0 ? yahooQuote.price : null,
    fetchedAt: resolved.fetchedAt,
  };
}

/**
 * Descarga (o lee desde caché compartida) múltiples paneles de data912 en paralelo.
 */
export async function fetchData912PanelsBatch(
  panels: Data912Panel[],
  forceRefresh = false
): Promise<Record<Data912Panel, Record<string, Data912Row>>> {
  const unique = Array.from(new Set(panels));
  const entries = await Promise.all(
    unique.map(async (panel) => {
      const data = await fetchData912Panel(panel, forceRefresh);
      return [panel, data] as const;
    })
  );
  const out = {
    arg_cedears: {},
    arg_stocks: {},
    arg_bonds: {},
    arg_notes: {},
    arg_corp: {},
  } as Record<Data912Panel, Record<string, Data912Row>>;
  for (const [panel, data] of entries) {
    out[panel] = data;
  }
  return out;
}
