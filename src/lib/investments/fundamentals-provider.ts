import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  CompanyFundamentalsSnapshot,
  CompanyHistoricalYear,
  FairValueProfile,
  LiveTickerPrice,
} from "@/types/investments";

const FUNDAMENTALS_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas (balances cambian por trimestre)
const LIVE_PRICE_TTL_MS = 5 * 60 * 1000; // 5 minutos para radar live
const YAHOO_AUTH_TTL_MS = 15 * 60 * 1000; // 15 minutos
const SEC_TICKERS_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 7000;

const SEC_UA = "BitacoraFinanciera/1.0 (contact@bitacora-financiera.app)";
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const KNOWN_FINTECH_HYBRIDS = new Set([
  "MELI",
  "PYPL",
  "SQ",
  "XYZ",
  "NU",
  "STNE",
  "PAGS",
  "SOFI",
  "AFRM",
  "DLO",
  "HOOD",
]);

interface MemoryCacheEntry {
  payload: unknown;
  fetchedAtMs: number;
}

const memoryCache = new Map<string, MemoryCacheEntry>();

let yahooAuthCache: { cookie: string; crumb: string; fetchedAtMs: number } | null =
  null;
let secTickerMapCache: {
  map: Map<string, string>;
  fetchedAtMs: number;
} | null = null;

function toNum(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "object" && "raw" in (v as Record<string, unknown>)) {
    const raw = Number((v as Record<string, unknown>).raw);
    return Number.isFinite(raw) ? raw : null;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round(n: number, d = 4): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getYahooAuth(
  forceRefresh = false
): Promise<{ cookie: string; crumb: string } | null> {
  const now = Date.now();
  if (
    !forceRefresh &&
    yahooAuthCache &&
    now - yahooAuthCache.fetchedAtMs < YAHOO_AUTH_TTL_MS
  ) {
    return { cookie: yahooAuthCache.cookie, crumb: yahooAuthCache.crumb };
  }

  const initRes = await fetchWithTimeout(
    "https://fc.yahoo.com",
    { headers: { "User-Agent": BROWSER_UA } },
    5000
  );
  const rawSetCookie = initRes?.headers.get("set-cookie") ?? "";
  const cookie = rawSetCookie.split(";")[0]?.trim() ?? "";

  const crumbRes = await fetchWithTimeout(
    "https://query1.finance.yahoo.com/v1/test/getcrumb",
    {
      headers: {
        "User-Agent": BROWSER_UA,
        ...(cookie ? { Cookie: cookie } : {}),
      },
    },
    5000
  );

  if (!crumbRes || !crumbRes.ok) return null;
  const crumb = (await crumbRes.text()).trim();
  if (!crumb || crumb.includes("<html")) return null;

  yahooAuthCache = { cookie, crumb, fetchedAtMs: now };
  return { cookie, crumb };
}

async function fetchYahooQuoteSummary(
  symbol: string
): Promise<Record<string, Record<string, unknown>> | null> {
  const modules = [
    "price",
    "summaryDetail",
    "defaultKeyStatistics",
    "financialData",
    "earningsTrend",
    "assetProfile",
    "incomeStatementHistory",
    "cashflowStatementHistory",
    "balanceSheetHistory",
    "fundProfile",
  ].join(",");

  for (let attempt = 0; attempt < 2; attempt++) {
    const auth = await getYahooAuth(attempt === 1);
    if (!auth) continue;

    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(
      symbol
    )}?modules=${modules}&crumb=${encodeURIComponent(auth.crumb)}`;
    const res = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "application/json",
        ...(auth.cookie ? { Cookie: auth.cookie } : {}),
      },
    });
    if (!res) continue;
    if (res.status === 401 || res.status === 403) {
      yahooAuthCache = null;
      continue;
    }
    if (!res.ok) return null;

    try {
      const json = (await res.json()) as {
        quoteSummary?: { result?: Array<Record<string, Record<string, unknown>>> };
      };
      return json.quoteSummary?.result?.[0] ?? null;
    } catch {
      return null;
    }
  }
  return null;
}

interface YahooChartInfo {
  price: number | null;
  dayChangePct: number | null;
  fiftyTwoWeekLow: number | null;
  fiftyTwoWeekHigh: number | null;
  currency: string | null;
  exchangeName: string | null;
  longName: string | null;
  instrumentType: string | null;
  sparkline1Y: number[];
}

async function fetchYahooChart1Y(symbol: string): Promise<YahooChartInfo | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=1y&interval=1wk`;
  const res = await fetchWithTimeout(url, {
    headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
  });
  if (!res || !res.ok) return null;

  try {
    const json = (await res.json()) as {
      chart?: {
        result?: Array<{
          meta?: Record<string, unknown>;
          indicators?: { quote?: Array<{ close?: Array<number | null> }> };
        }>;
      };
    };
    const item = json.chart?.result?.[0];
    if (!item) return null;
    const meta = item.meta ?? {};
    const price = toNum(meta.regularMarketPrice);
    const prev = toNum(meta.chartPreviousClose) ?? toNum(meta.previousClose);
    const closes = (item.indicators?.quote?.[0]?.close ?? []).filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0
    );
    const lastClose = closes.length >= 2 ? closes[closes.length - 2] : prev;
    const dayChangePct =
      price && lastClose && lastClose > 0
        ? round(((price - lastClose) / lastClose) * 100, 2)
        : null;

    return {
      price,
      dayChangePct,
      fiftyTwoWeekLow: toNum(meta.fiftyTwoWeekLow),
      fiftyTwoWeekHigh: toNum(meta.fiftyTwoWeekHigh),
      currency: typeof meta.currency === "string" ? meta.currency.toUpperCase() : null,
      exchangeName:
        typeof meta.fullExchangeName === "string"
          ? meta.fullExchangeName
          : typeof meta.exchangeName === "string"
            ? meta.exchangeName
            : null,
      longName:
        typeof meta.longName === "string"
          ? meta.longName
          : typeof meta.shortName === "string"
            ? meta.shortName
            : null,
      instrumentType:
        typeof meta.instrumentType === "string"
          ? meta.instrumentType.toUpperCase()
          : null,
      sparkline1Y: closes.map((v) => round(v, 2)),
    };
  } catch {
    return null;
  }
}

async function fetchSpotFxRate(
  fromCurrency: string,
  toCurrency: string
): Promise<number | null> {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return 1;

  // 1) Intento directo: ej. CNYUSD=X, BRLUSD=X, EURUSD=X
  const direct = await fetchYahooChart1Y(`${from}${to}=X`);
  if (direct?.price && direct.price > 0) return direct.price;

  // 2) Intento inverso: ej. USDCNY=X -> 1 / price
  const inverse = await fetchYahooChart1Y(`${to}${from}=X`);
  if (inverse?.price && inverse.price > 0) return 1 / inverse.price;

  return null;
}

async function getSecCikForTicker(ticker: string): Promise<string | null> {
  const now = Date.now();
  if (
    !secTickerMapCache ||
    now - secTickerMapCache.fetchedAtMs > SEC_TICKERS_TTL_MS
  ) {
    const res = await fetchWithTimeout(
      "https://www.sec.gov/files/company_tickers.json",
      { headers: { "User-Agent": SEC_UA, Accept: "application/json" } },
      6000
    );
    if (res && res.ok) {
      try {
        const json = (await res.json()) as Record<
          string,
          { cik_str?: number; ticker?: string }
        >;
        const map = new Map<string, string>();
        for (const entry of Object.values(json)) {
          if (entry?.ticker && entry?.cik_str) {
            map.set(
              entry.ticker.toUpperCase(),
              String(entry.cik_str).padStart(10, "0")
            );
          }
        }
        secTickerMapCache = { map, fetchedAtMs: now };
      } catch {
        // continuar sin SEC
      }
    }
  }

  const normalized = ticker.toUpperCase();
  return (
    secTickerMapCache?.map.get(normalized) ??
    secTickerMapCache?.map.get(normalized.replace("-", ".")) ??
    null
  );
}

interface SecHistoricalSeries {
  years: CompanyHistoricalYear[];
  latestEquity: number | null;
  latestOperatingIncome: number | null;
  latestShares: number | null;
  buybackCagr: number | null;
  revenueCagr: number | null;
}

async function fetchSecHistoricalSeries(
  ticker: string
): Promise<SecHistoricalSeries | null> {
  const cik = await getSecCikForTicker(ticker);
  if (!cik) return null;

  const res = await fetchWithTimeout(
    `https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`,
    { headers: { "User-Agent": SEC_UA, Accept: "application/json" } },
    7000
  );
  if (!res || !res.ok) return null;

  try {
    const json = (await res.json()) as {
      facts?: {
        "us-gaap"?: Record<
          string,
          {
            units?: Record<
              string,
              Array<{
                form?: string;
                start?: string;
                end?: string;
                filed?: string;
                frame?: string;
                val?: number;
              }>
            >;
          }
        >;
      };
    };
    const usgaap = json.facts?.["us-gaap"];
    if (!usgaap) return null;

    const extractAnnualMap = (
      tags: string[],
      unitKey: "USD" | "shares"
    ): Map<string, number> => {
      // Combinar TODOS los tags candidatos por año (sin cortar en el primero si solo tiene años viejos pre-ASC 606)
      const byYear = new Map<
        string,
        { val: number; filed: string; prio: number }
      >();

      tags.forEach((tag, prio) => {
        const units = usgaap[tag]?.units?.[unitKey];
        if (!Array.isArray(units)) return;

        for (const u of units) {
          if (u.form !== "10-K" && u.form !== "20-F") continue;
          if (!u.end || typeof u.val !== "number" || !Number.isFinite(u.val)) {
            continue;
          }
          if (u.start) {
            const days =
              (new Date(u.end).getTime() - new Date(u.start).getTime()) /
              86400000;
            if (days < 300 || days > 400) continue;
          }
          const yr = u.end.slice(0, 4);
          const prev = byYear.get(yr);
          if (
            !prev ||
            prio < prev.prio ||
            (prio === prev.prio && (u.filed ?? "") > prev.filed)
          ) {
            byYear.set(yr, { val: u.val, filed: u.filed ?? "", prio });
          }
        }
      });

      const out = new Map<string, number>();
      for (const [yr, obj] of byYear.entries()) {
        out.set(yr, obj.val);
      }
      return out;
    };

    const revMap = extractAnnualMap(
      [
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "SalesRevenueNet",
      ],
      "USD"
    );
    const grossProfitMap = extractAnnualMap(["GrossProfit"], "USD");
    const opIncMap = extractAnnualMap(["OperatingIncomeLoss"], "USD");
    const intExpMap = extractAnnualMap(
      [
        "InterestExpense",
        "InterestExpenseDebt",
        "InterestAndDebtExpense",
      ],
      "USD"
    );
    const netIncMap = extractAnnualMap(["NetIncomeLoss"], "USD");
    const ocfMap = extractAnnualMap(
      ["NetCashProvidedByUsedInOperatingActivities"],
      "USD"
    );
    const capexMap = extractAnnualMap(
      [
        "PaymentsToAcquirePropertyPlantAndEquipment",
        "PaymentsToAcquireProductiveAssets",
      ],
      "USD"
    );
    const equityMap = extractAnnualMap(["StockholdersEquity"], "USD");
    const assetsMap = extractAnnualMap(["Assets"], "USD");
    const curAssetsMap = extractAnnualMap(["AssetsCurrent"], "USD");
    const curLiabMap = extractAnnualMap(["LiabilitiesCurrent"], "USD");
    const totalLiabMap = extractAnnualMap(["Liabilities"], "USD");
    const ltDebtMap = extractAnnualMap(
      [
        "LongTermDebtNoncurrent",
        "LongTermDebt",
        "LongTermDebtAndCapitalLeaseObligations",
      ],
      "USD"
    );
    const retainedMap = extractAnnualMap(
      ["RetainedEarningsAccumulatedDeficit"],
      "USD"
    );
    const sharesMap = extractAnnualMap(
      [
        "WeightedAverageNumberOfDilutedSharesOutstanding",
        "CommonStockSharesOutstanding",
      ],
      "shares"
    );

    const allYears = Array.from(
      new Set([
        ...revMap.keys(),
        ...opIncMap.keys(),
        ...netIncMap.keys(),
        ...sharesMap.keys(),
      ])
    )
      .sort()
      .slice(-5);

    if (allYears.length === 0) return null;

    const years: CompanyHistoricalYear[] = allYears.map((yr) => {
      const revenue = revMap.get(yr) ?? null;
      const grossProfit = grossProfitMap.get(yr) ?? null;
      const operatingIncome = opIncMap.get(yr) ?? null;
      const interestExpense = intExpMap.get(yr) ?? null;
      const netIncome = netIncMap.get(yr) ?? null;
      const operatingCashFlow = ocfMap.get(yr) ?? null;
      const capex = capexMap.get(yr) ?? null;
      const freeCashFlow =
        operatingCashFlow !== null && capex !== null
          ? operatingCashFlow - Math.abs(capex)
          : null;
      const dilutedShares = sharesMap.get(yr) ?? null;
      const totalAssets = assetsMap.get(yr) ?? null;
      const currentAssets = curAssetsMap.get(yr) ?? null;
      const currentLiabilities = curLiabMap.get(yr) ?? null;
      const longTermDebt = ltDebtMap.get(yr) ?? null;
      const rawTotalLiab = totalLiabMap.get(yr) ?? null;
      const eqYr = equityMap.get(yr) ?? null;
      const totalLiabilities =
        rawTotalLiab !== null
          ? rawTotalLiab
          : totalAssets !== null && eqYr !== null
            ? Math.max(0, totalAssets - eqYr)
            : null;
      const retainedEarnings = retainedMap.get(yr) ?? null;
      return {
        year: yr,
        revenue,
        grossProfit,
        operatingIncome,
        interestExpense,
        netIncome,
        operatingCashFlow,
        freeCashFlow,
        dilutedShares,
        totalAssets,
        currentAssets,
        currentLiabilities,
        longTermDebt,
        totalLiabilities,
        retainedEarnings,
        operatingMargin:
          revenue && revenue > 0 && operatingIncome !== null
            ? round(operatingIncome / revenue, 4)
            : null,
        netMargin:
          revenue && revenue > 0 && netIncome !== null
            ? round(netIncome / revenue, 4)
            : null,
      };
    });

    // CAGR de ingresos sobre serie homogénea SEC
    const revEntries = years.filter((y) => y.revenue && y.revenue > 0);
    let revenueCagr: number | null = null;
    if (revEntries.length >= 2) {
      const first = revEntries[0];
      const last = revEntries[revEntries.length - 1];
      const span = Number(last.year) - Number(first.year);
      if (span >= 1 && first.revenue && last.revenue) {
        revenueCagr = round(Math.pow(last.revenue / first.revenue, 1 / span) - 1, 4);
      }
    }

    // Tasa anual de recompra (+) o dilución (-) sobre acciones diluidas SEC
    const shEntries = years.filter((y) => y.dilutedShares && y.dilutedShares > 0);
    let buybackCagr: number | null = null;
    if (shEntries.length >= 2) {
      const first = shEntries[0];
      const last = shEntries[shEntries.length - 1];
      const span = Number(last.year) - Number(first.year);
      if (span >= 1 && first.dilutedShares && last.dilutedShares) {
        const shareGrowth =
          Math.pow(last.dilutedShares / first.dilutedShares, 1 / span) - 1;
        buybackCagr = round(-shareGrowth, 4); // negativo shareGrowth = recompra positiva
      }
    }

    const lastYr = allYears[allYears.length - 1];
    const eqYears = Array.from(equityMap.keys()).sort();
    const latestEquity =
      eqYears.length > 0 ? equityMap.get(eqYears[eqYears.length - 1]) ?? null : null;

    return {
      years,
      latestEquity,
      latestOperatingIncome: opIncMap.get(lastYr) ?? null,
      latestShares: sharesMap.get(lastYr) ?? null,
      buybackCagr,
      revenueCagr,
    };
  } catch {
    return null;
  }
}

function detectProfile(params: {
  ticker: string;
  quoteType: string | null;
  sector: string | null;
  industry: string | null;
}): FairValueProfile {
  const qt = (params.quoteType ?? "").toUpperCase();
  if (qt === "ETF" || qt === "MUTUALFUND") return "ETF";

  const text = `${params.sector ?? ""} ${params.industry ?? ""}`.toLowerCase();
  const tickerUpper = params.ticker.toUpperCase();
  if (tickerUpper === "BRK-B" || tickerUpper === "BRK.B" || tickerUpper === "NU") {
    return "BANCO";
  }
  if (
    /\bbank|banking|insurance|capital markets|asset management|credit services|diversified financial/i.test(
      text
    ) &&
    !KNOWN_FINTECH_HYBRIDS.has(tickerUpper)
  ) {
    return "BANCO";
  }
  return "OPERATIVA";
}

async function readCachedFundamentals(
  ticker: string,
  forceRefresh: boolean
): Promise<{
  fresh: CompanyFundamentalsSnapshot | null;
  stale: CompanyFundamentalsSnapshot | null;
}> {
  const cacheKey = `fundamentals:v3:${ticker}`;
  const now = Date.now();
  const mem = memoryCache.get(cacheKey);
  if (mem) {
    if (!forceRefresh && now - mem.fetchedAtMs < FUNDAMENTALS_TTL_MS) {
      return {
        fresh: mem.payload as CompanyFundamentalsSnapshot,
        stale: mem.payload as CompanyFundamentalsSnapshot,
      };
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
        if (
          !forceRefresh &&
          Number.isFinite(fetchedAtMs) &&
          now - fetchedAtMs < FUNDAMENTALS_TTL_MS
        ) {
          return {
            fresh: data.payload as CompanyFundamentalsSnapshot,
            stale: data.payload as CompanyFundamentalsSnapshot,
          };
        }
        return {
          fresh: null,
          stale: data.payload as CompanyFundamentalsSnapshot,
        };
      }
    }
  } catch {
    // Fallback memoria
  }

  return {
    fresh: null,
    stale: mem ? (mem.payload as CompanyFundamentalsSnapshot) : null,
  };
}

async function writeCachedFundamentals(
  ticker: string,
  snapshot: CompanyFundamentalsSnapshot
): Promise<void> {
  const cacheKey = `fundamentals:v3:${ticker}`;
  const nowMs = Date.now();
  memoryCache.set(cacheKey, { payload: snapshot, fetchedAtMs: nowMs });
  try {
    const admin = createAdminClient();
    if (!admin) return;
    await admin.from("inv_market_cache").upsert(
      {
        cache_key: cacheKey,
        kind: "FUNDAMENTALS",
        payload: snapshot,
        fetched_at: new Date(nowMs).toISOString(),
      },
      { onConflict: "cache_key" }
    );
  } catch {
    // No bloquear por caché secundaria
  }
}

export async function fetchCompanyFundamentals(params: {
  tickerUsa: string;
  forceRefresh?: boolean;
}): Promise<CompanyFundamentalsSnapshot | null> {
  const ticker = params.tickerUsa.trim().toUpperCase();
  if (!ticker) return null;

  const forceRefresh = Boolean(params.forceRefresh);
  const { fresh, stale } = await readCachedFundamentals(ticker, forceRefresh);

  if (fresh) {
    // Refrescar solo precio live rápido si el snapshot tiene más de 10 minutos
    const ageMs = Date.now() - new Date(fresh.fetchedAt).getTime();
    if (ageMs > 10 * 60 * 1000) {
      const liveChart = await fetchYahooChart1Y(ticker);
      if (liveChart?.price && liveChart.price > 0) {
        return {
          ...fresh,
          currentPrice: liveChart.price,
          dayChangePct: liveChart.dayChangePct ?? fresh.dayChangePct,
          fiftyTwoWeekLow: liveChart.fiftyTwoWeekLow ?? fresh.fiftyTwoWeekLow,
          fiftyTwoWeekHigh: liveChart.fiftyTwoWeekHigh ?? fresh.fiftyTwoWeekHigh,
          sparkline1Y:
            liveChart.sparkline1Y.length > 0
              ? liveChart.sparkline1Y
              : fresh.sparkline1Y,
        };
      }
    }
    return fresh;
  }

  const [summary, chart] = await Promise.all([
    fetchYahooQuoteSummary(ticker),
    fetchYahooChart1Y(ticker),
  ]);

  if (!summary && !chart) {
    return stale;
  }

  const priceMod = (summary?.price ?? {}) as Record<string, unknown>;
  const detailMod = (summary?.summaryDetail ?? {}) as Record<string, unknown>;
  const statsMod = (summary?.defaultKeyStatistics ?? {}) as Record<string, unknown>;
  const finMod = (summary?.financialData ?? {}) as Record<string, unknown>;
  const profileMod = (summary?.assetProfile ?? {}) as Record<string, unknown>;
  const fundProfileMod = (summary?.fundProfile ?? {}) as Record<string, unknown>;

  const quoteType =
    (typeof priceMod.quoteType === "string" ? priceMod.quoteType : null) ??
    chart?.instrumentType ??
    "EQUITY";

  const isEtf = quoteType.toUpperCase() === "ETF" || quoteType.toUpperCase() === "MUTUALFUND";
  const secData = !isEtf ? await fetchSecHistoricalSeries(ticker) : null;

  const tradingCurrency =
    (typeof priceMod.currency === "string"
      ? priceMod.currency.toUpperCase()
      : null) ??
    chart?.currency ??
    "USD";
  const reportCurrency =
    (typeof finMod.financialCurrency === "string"
      ? finMod.financialCurrency.toUpperCase()
      : null) ?? tradingCurrency;

  let fxRateToTradingCurrency = 1;
  let fxConverted = false;
  if (reportCurrency !== tradingCurrency) {
    const spot = await fetchSpotFxRate(reportCurrency, tradingCurrency);
    if (spot && spot > 0) {
      fxRateToTradingCurrency = round(spot, 6);
      fxConverted = true;
    }
  }

  const scaleFx = (n: number | null): number | null =>
    n !== null ? round(n * fxRateToTradingCurrency, 2) : null;

  const currentPrice =
    toNum(finMod.currentPrice) ??
    toNum(priceMod.regularMarketPrice) ??
    chart?.price ??
    0;

  if (currentPrice <= 0) {
    return stale;
  }

  const country =
    typeof profileMod.country === "string" && profileMod.country.trim()
      ? profileMod.country.trim()
      : null;
  const sector =
    (typeof profileMod.sector === "string" ? profileMod.sector : null) ??
    (typeof fundProfileMod.categoryName === "string"
      ? fundProfileMod.categoryName
      : null);
  const industry =
    typeof profileMod.industry === "string" ? profileMod.industry : null;

  const detectedProfile = detectProfile({
    ticker,
    quoteType,
    sector,
    industry,
  });

  const revenueTTM = scaleFx(toNum(finMod.totalRevenue));
  const ebitdaTTM = scaleFx(toNum(finMod.ebitda));
  const operatingCashFlowTTM = scaleFx(toNum(finMod.operatingCashflow));
  const freeCashFlowTTM = scaleFx(toNum(finMod.freeCashflow));
  const cashAndEquivalents = scaleFx(toNum(finMod.totalCash));
  const totalDebt = scaleFx(toNum(finMod.totalDebt));
  const marketCapRaw = toNum(detailMod.marketCap) ?? toNum(priceMod.marketCap);
  const marketCapImpliedShares =
    marketCapRaw && currentPrice > 0
      ? Math.round(marketCapRaw / currentPrice)
      : null;
  const rawImpliedShares = toNum(statsMod.impliedSharesOutstanding);
  const rawClassShares = toNum(statsMod.sharesOutstanding);
  // En empresas dual-class (GOOGL, META, BRK-B), sharesOutstanding solo devuelve una clase;
  // priorizamos impliedSharesOutstanding o marketCap / currentPrice para no duplicar el Fair Value.
  const dilutedShares =
    rawImpliedShares && rawImpliedShares > 0
      ? rawImpliedShares
      : marketCapImpliedShares &&
          rawClassShares &&
          rawClassShares < marketCapImpliedShares * 0.85
        ? marketCapImpliedShares
        : rawClassShares ?? marketCapImpliedShares ?? secData?.latestShares ?? null;

  // Estimación de crecimiento de ingresos forward (0y y +1y de analistas vía Yahoo earningsTrend)
  const trendList = (
    (summary?.earningsTrend as { trend?: Array<Record<string, unknown>> } | undefined)
      ?.trend ?? []
  );
  const fwdRevEstimates = trendList
    .filter((row) => row.period === "0y" || row.period === "+1y")
    .map((row) =>
      toNum(
        (row.revenueEstimate as { growth?: unknown } | undefined)?.growth
      )
    )
    .filter((v): v is number => v !== null && v > -0.5 && v < 2.0);
  const forwardRevenueGrowth =
    fwdRevEstimates.length > 0
      ? round(
          fwdRevEstimates.reduce((acc, v) => acc + v, 0) /
            fwdRevEstimates.length,
          4
        )
      : null;

  const rawBookValue = toNum(statsMod.bookValue);
  // Yahoo bookValue viene en reportCurrency (ej. BRL/CNY/USD)
  const bookValuePerShare =
    rawBookValue && rawBookValue > 0
      ? round(rawBookValue * fxRateToTradingCurrency, 2)
      : toNum(statsMod.priceToBook) && (toNum(statsMod.priceToBook) ?? 0) > 0
        ? round(currentPrice / (toNum(statsMod.priceToBook) ?? 1), 2)
        : null;

  // Historial de Yahoo (fallback si SEC no está disponible o ADR no-US)
  const yahooIncHist = (
    (summary?.incomeStatementHistory as {
      incomeStatementHistory?: Array<Record<string, unknown>>;
    })?.incomeStatementHistory ?? []
  );
  const yahooCfHist = (
    (summary?.cashflowStatementHistory as {
      cashflowStatements?: Array<Record<string, unknown>>;
    })?.cashflowStatements ?? []
  );
  const yahooBsHist = (
    (summary?.balanceSheetHistory as {
      balanceSheetStatements?: Array<Record<string, unknown>>;
    })?.balanceSheetStatements ?? []
  );

  let history: CompanyHistoricalYear[] = [];
  if (secData && secData.years.length >= 2) {
    history = secData.years.map((y) => ({
      ...y,
      revenue: scaleFx(y.revenue),
      grossProfit: scaleFx(y.grossProfit ?? null),
      operatingIncome: scaleFx(y.operatingIncome),
      interestExpense: scaleFx(y.interestExpense ?? null),
      netIncome: scaleFx(y.netIncome),
      operatingCashFlow: scaleFx(y.operatingCashFlow),
      freeCashFlow: scaleFx(y.freeCashFlow),
      totalAssets: scaleFx(y.totalAssets ?? null),
      currentAssets: scaleFx(y.currentAssets ?? null),
      currentLiabilities: scaleFx(y.currentLiabilities ?? null),
      longTermDebt: scaleFx(y.longTermDebt ?? null),
      totalLiabilities: scaleFx(y.totalLiabilities ?? null),
      retainedEarnings: scaleFx(y.retainedEarnings ?? null),
    }));
  } else if (yahooIncHist.length > 0) {
    const cfByYear = new Map<string, Record<string, unknown>>();
    for (const c of yahooCfHist) {
      const endFmt = (c.endDate as { fmt?: string } | undefined)?.fmt;
      if (endFmt) cfByYear.set(endFmt.slice(0, 4), c);
    }
    const bsByYear = new Map<string, Record<string, unknown>>();
    for (const b of yahooBsHist) {
      const endFmt = (b.endDate as { fmt?: string } | undefined)?.fmt;
      if (endFmt) bsByYear.set(endFmt.slice(0, 4), b);
    }
    history = yahooIncHist
      .map((row) => {
        const endFmt = (row.endDate as { fmt?: string } | undefined)?.fmt ?? "";
        const yr = endFmt.slice(0, 4);
        const rev = scaleFx(toNum(row.totalRevenue));
        const grossProfit = scaleFx(toNum(row.grossProfit));
        const opInc = scaleFx(toNum(row.operatingIncome) ?? toNum(row.ebit));
        const intExp = scaleFx(toNum(row.interestExpense));
        const netInc = scaleFx(toNum(row.netIncome));
        const cfRow = cfByYear.get(yr);
        const ocf = scaleFx(toNum(cfRow?.totalCashFromOperatingActivities));
        const capex = scaleFx(toNum(cfRow?.capitalExpenditures));
        const fcf =
          ocf !== null && capex !== null ? ocf - Math.abs(capex) : null;
        const bsRow = bsByYear.get(yr);
        return {
          year: yr,
          revenue: rev,
          grossProfit,
          operatingIncome: opInc,
          interestExpense: intExp !== null ? Math.abs(intExp) : null,
          netIncome: netInc,
          operatingCashFlow: ocf,
          freeCashFlow: fcf,
          dilutedShares: null,
          totalAssets: scaleFx(toNum(bsRow?.totalAssets)),
          currentAssets: scaleFx(toNum(bsRow?.totalCurrentAssets)),
          currentLiabilities: scaleFx(toNum(bsRow?.totalCurrentLiabilities)),
          longTermDebt: scaleFx(toNum(bsRow?.longTermDebt)),
          totalLiabilities: scaleFx(toNum(bsRow?.totalLiab)),
          retainedEarnings: scaleFx(toNum(bsRow?.retainedEarnings)),
          operatingMargin:
            rev && rev > 0 && opInc !== null ? round(opInc / rev, 4) : null,
          netMargin:
            rev && rev > 0 && netInc !== null ? round(netInc / rev, 4) : null,
        };
      })
      .filter((h) => Boolean(h.year))
      .sort((a, b) => a.year.localeCompare(b.year));
  }

  // Calcular CAGR de ingresos sobre la serie histórica
  let historicalRevenueCAGR: number | null = secData?.revenueCagr ?? null;
  if (historicalRevenueCAGR === null && history.length >= 2) {
    const validRevs = history.filter((h) => h.revenue && h.revenue > 0);
    if (validRevs.length >= 2) {
      const first = validRevs[0];
      const last = validRevs[validRevs.length - 1];
      const span = Number(last.year) - Number(first.year);
      if (span >= 1 && first.revenue && last.revenue) {
        historicalRevenueCAGR = round(
          Math.pow(last.revenue / first.revenue, 1 / span) - 1,
          4
        );
      }
    }
  }

  // Estimar ROIC = NOPAT / Invested Capital (Equity + TotalDebt - Cash)
  const operatingMargin = toNum(finMod.operatingMargins);
  let roic: number | null = null;
  const opIncTtm =
    revenueTTM && operatingMargin !== null ? revenueTTM * operatingMargin : null;
  const equityEst =
    bookValuePerShare && dilutedShares
      ? bookValuePerShare * dilutedShares
      : secData?.latestEquity
        ? scaleFx(secData.latestEquity)
        : null;
  if (opIncTtm !== null && equityEst !== null && equityEst > 0) {
    const investedCapital =
      equityEst + (totalDebt ?? 0) - (cashAndEquivalents ?? 0);
    if (investedCapital > equityEst * 0.25) {
      const nopat = opIncTtm * 0.79;
      roic = round(Math.max(-0.5, Math.min(1.2, nopat / investedCapital)), 4);
    }
  }

  const fintechIndustryText = `${sector ?? ""} ${industry ?? ""}`.toLowerCase();
  const isFintechOrBankHybrid =
    KNOWN_FINTECH_HYBRIDS.has(ticker) ||
    Boolean(
      detectedProfile === "OPERATIVA" &&
        /\b(credit|fintech|payment|lending|consumer finance|financial data)\b/i.test(
          fintechIndustryText
        )
    );

  // Expense ratio en ETFs
  const feesMod = (fundProfileMod.feesExpensesInvestment ?? {}) as Record<
    string,
    unknown
  >;
  const expenseRatio =
    toNum(feesMod.annualReportExpenseRatio) ??
    toNum(feesMod.netExpRatio) ??
    toNum(detailMod.annualReportExpenseRatio) ??
    null;

  const marketCap = toNum(detailMod.marketCap) ?? toNum(priceMod.marketCap);
  const priceToSales =
    toNum(detailMod.priceToSalesTrailing12Months) ??
    (marketCap && revenueTTM && revenueTTM > 0
      ? round(marketCap / revenueTTM, 2)
      : null);
  const priceToFcf =
    marketCap && freeCashFlowTTM && freeCashFlowTTM > 0
      ? round(marketCap / freeCashFlowTTM, 2)
      : null;
  const forwardPE = toNum(statsMod.forwardPE) ?? toNum(detailMod.forwardPE);
  const earningsGrowthYoY = toNum(finMod.earningsGrowth);
  const rawPeg = toNum(statsMod.pegRatio);
  const pegRatio =
    rawPeg !== null && rawPeg > 0
      ? round(rawPeg, 2)
      : forwardPE && earningsGrowthYoY && earningsGrowthYoY > 0.02
        ? round(forwardPE / (earningsGrowthYoY * 100), 2)
        : null;
  const grossMargin = toNum(finMod.grossMargins);
  const fcfMargin =
    freeCashFlowTTM !== null && revenueTTM && revenueTTM > 0
      ? round(freeCashFlowTTM / revenueTTM, 4)
      : null;
  // Yahoo devuelve debtToEquity en porcentaje (ej. 145.2 = 1.45x)
  const rawDebtToEquity = toNum(finMod.debtToEquity);
  const debtToEquity =
    rawDebtToEquity !== null ? round(rawDebtToEquity / 100, 2) : null;
  const quickRatio = toNum(finMod.quickRatio);

  // Cobertura de intereses = Operating Income / Interest Expense (último año)
  const latestHistWithInterest = [...history]
    .reverse()
    .find(
      (h) =>
        h.operatingIncome !== null &&
        h.interestExpense !== null &&
        h.interestExpense !== undefined &&
        Math.abs(h.interestExpense) > 0
    );
  const interestCoverage = latestHistWithInterest
    ? round(
        (latestHistWithInterest.operatingIncome ?? 0) /
          Math.abs(latestHistWithInterest.interestExpense ?? 1),
        1
      )
    : null;

  const sources: Array<"YAHOO" | "SEC_EDGAR"> = ["YAHOO"];
  if (secData) sources.push("SEC_EDGAR");

  const snapshot: CompanyFundamentalsSnapshot = {
    ticker,
    companyName:
      (typeof priceMod.longName === "string" ? priceMod.longName : null) ??
      (typeof priceMod.shortName === "string" ? priceMod.shortName : null) ??
      chart?.longName ??
      ticker,
    exchange:
      (typeof priceMod.exchangeName === "string" ? priceMod.exchangeName : null) ??
      chart?.exchangeName ??
      null,
    country,
    sector,
    industry,
    quoteType,
    detectedProfile,
    isFintechOrBankHybrid,
    tradingCurrency,
    reportCurrency,
    fxRateToTradingCurrency,
    fxConverted,
    currentPrice: round(currentPrice, 2),
    dayChangePct:
      toNum(priceMod.regularMarketChangePercent) !== null
        ? round((toNum(priceMod.regularMarketChangePercent) ?? 0) * 100, 2)
        : chart?.dayChangePct ?? null,
    fiftyTwoWeekLow:
      toNum(detailMod.fiftyTwoWeekLow) ?? chart?.fiftyTwoWeekLow ?? null,
    fiftyTwoWeekHigh:
      toNum(detailMod.fiftyTwoWeekHigh) ?? chart?.fiftyTwoWeekHigh ?? null,
    sparkline1Y: chart?.sparkline1Y ?? [],
    marketCap,
    enterpriseValue: toNum(statsMod.enterpriseValue),
    revenueTTM,
    ebitdaTTM,
    operatingCashFlowTTM,
    freeCashFlowTTM,
    cashAndEquivalents,
    totalDebt,
    dilutedShares,
    bookValuePerShare,
    priceToBook: toNum(statsMod.priceToBook),
    priceToSales,
    priceToFcf,
    pegRatio,
    trailingPE: toNum(detailMod.trailingPE),
    forwardPE,
    trailingEps: toNum(statsMod.trailingEps),
    forwardEps: toNum(statsMod.forwardEps),
    beta: toNum(statsMod.beta) ?? toNum(detailMod.beta),
    roe: toNum(finMod.returnOnEquity),
    roa: toNum(finMod.returnOnAssets),
    roic,
    grossMargin,
    operatingMargin,
    profitMargin: toNum(finMod.profitMargins),
    fcfMargin,
    revenueGrowthYoY: toNum(finMod.revenueGrowth),
    forwardRevenueGrowth,
    earningsGrowthYoY,
    historicalRevenueCAGR,
    historicalBuybackRate: secData?.buybackCagr ?? null,
    dividendYield:
      toNum(detailMod.dividendYield) ??
      toNum(detailMod.trailingAnnualDividendYield) ??
      toNum(detailMod.yield),
    payoutRatio: toNum(detailMod.payoutRatio),
    currentRatio: toNum(finMod.currentRatio),
    quickRatio,
    debtToEquity,
    interestCoverage,
    expenseRatio,
    targetMeanPriceWallStreet: toNum(finMod.targetMeanPrice),
    history,
    sources,
    fetchedAt: new Date().toISOString(),
  };

  await writeCachedFundamentals(ticker, snapshot);
  return snapshot;
}

/**
 * Consulta liviana de precios USD live para múltiples tickers (Radar de Valuaciones).
 * Usa caché en memoria (5 min) + Yahoo Chart v8 en paralelo con concurrencia controlada.
 */
export async function fetchLiveTickerPrices(params: {
  tickers: string[];
  forceRefresh?: boolean;
}): Promise<Record<string, LiveTickerPrice>> {
  const unique = Array.from(
    new Set(
      params.tickers
        .map((t) => t.trim().toUpperCase())
        .filter((t) => /^[A-Z0-9.\-^]{1,20}$/.test(t))
    )
  ).slice(0, 60);

  const out: Record<string, LiveTickerPrice> = {};
  const toFetch: string[] = [];
  const now = Date.now();

  for (const ticker of unique) {
    const cacheKey = `live-usd:${ticker}`;
    const mem = memoryCache.get(cacheKey);
    if (!params.forceRefresh && mem && now - mem.fetchedAtMs < LIVE_PRICE_TTL_MS) {
      out[ticker] = mem.payload as LiveTickerPrice;
    } else {
      toFetch.push(ticker);
    }
  }

  const CONCURRENCY = 10;
  for (let i = 0; i < toFetch.length; i += CONCURRENCY) {
    const batch = toFetch.slice(i, i + CONCURRENCY);
    const settled = await Promise.allSettled(
      batch.map(async (ticker) => {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
          ticker
        )}?interval=1d&range=5d`;
        const res = await fetchWithTimeout(
          url,
          { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
          4500
        );
        if (!res || !res.ok) return null;
        const json = (await res.json()) as {
          chart?: {
            result?: Array<{
              meta?: {
                regularMarketPrice?: number;
                previousClose?: number;
                chartPreviousClose?: number;
              };
            }>;
          };
        };
        const meta = json.chart?.result?.[0]?.meta;
        const price = toNum(meta?.regularMarketPrice);
        if (!price || price <= 0) return null;
        const prev =
          toNum(meta?.previousClose) ?? toNum(meta?.chartPreviousClose);
        const changePct =
          prev && prev > 0 ? round(((price - prev) / prev) * 100, 2) : null;
        const entry: LiveTickerPrice = {
          price: round(price, 2),
          changePct,
          updatedAt: new Date().toISOString(),
        };
        memoryCache.set(`live-usd:${ticker}`, {
          payload: entry,
          fetchedAtMs: Date.now(),
        });
        return { ticker, entry };
      })
    );

    for (const r of settled) {
      if (r.status === "fulfilled" && r.value) {
        out[r.value.ticker] = r.value.entry;
      }
    }
  }

  return out;
}
