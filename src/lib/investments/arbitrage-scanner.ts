import { calculateCedearArbitrage } from "@/lib/investments/arbitrage-engine";
import { POPULAR_ASSETS_CATALOG } from "@/lib/investments/catalog";
import type { Data912Panel, Data912Row } from "@/lib/investments/market-quotes";
import type { InvestmentAsset, InvestmentSettings } from "@/types/investments";

export interface ArbitrageScanRow {
  ticker: string;
  tickerUsd: string;
  nombre: string;
  assetClass: "CEDEAR" | "ETF" | "BONO" | "ON";
  quoteUnitDivisor: number;
  ratioCedear: number | null;
  inPortfolio: boolean;
  priceArs: number;
  priceUsd: number;
  bidArs: number | null;
  askArs: number | null;
  bidUsd: number | null;
  askUsd: number | null;
  volumeArs: number | null;
  volumeUsd: number | null;
  impliedFx: number;
  buyWinner: "ARS" | "USD" | "EMPATE";
  buySavingsPct: number;
  sellWinner: "ARS" | "USD" | "EMPATE";
  sellSavingsPct: number;
  bestSavingsPct: number;
  maxSpreadPct: number | null;
}

export interface MepBondMonitorRow {
  ticker: string;
  tickerUsd: string;
  nombre: string;
  priceArs: number;
  priceUsd: number;
  bidArs: number | null;
  askArs: number | null;
  bidUsd: number | null;
  askUsd: number | null;
  /** MEP implícito usando último operado (c / cD) */
  midMepFx: number;
  /** MEP efectivo para COMPRAR dólares (Ask ARS / Bid D * (1 + comisiones)) */
  effectiveBuyMepFx: number;
  /** MEP efectivo para VENDER dólares (Bid ARS / Ask D * (1 - comisiones)) */
  effectiveSellMepFx: number;
  spreadArsPct: number | null;
  spreadUsdPct: number | null;
  volumeArs: number | null;
  volumeUsd: number | null;
  isBestForBuyingMep: boolean;
  isBestForSellingMep: boolean;
}

const DEFAULT_MEP_BOND_LIST = [
  { ticker: "AL30", nombre: "Bono AR Step-Up 2030 (Ley AR)" },
  { ticker: "GD30", nombre: "Global Step-Up 2030 (Ley NY)" },
  { ticker: "AL35", nombre: "Bono AR Step-Up 2035 (Ley AR)" },
  { ticker: "GD35", nombre: "Global Step-Up 2035 (Ley NY)" },
  { ticker: "AE38", nombre: "Bono AR Step-Up 2038 (Ley AR)" },
  { ticker: "AL41", nombre: "Bono AR Step-Up 2041 (Ley AR)" },
];

function round(n: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

function calcSpreadPct(bid: number | null, ask: number | null): number | null {
  if (!bid || !ask || bid <= 0 || ask <= 0 || ask < bid) return null;
  return round(((ask - bid) / ((ask + bid) / 2)) * 100, 2);
}

function computeTotalFeePct(settings?: Partial<InvestmentSettings>): number {
  const com = settings?.comision_broker_pct ?? 0.5;
  const der = settings?.derechos_mercado_pct ?? 0.08;
  const iva = settings?.iva_comisiones_pct ?? 21;
  return com + der + (com * iva) / 100;
}

/**
 * Escanea paneles cacheados de data912 buscando pares ARS / Especie D con precios válidos
 * y calcula el ranking de ahorro neto en COMPRA y VENTA usando el motor de arbitraje.
 */
export function buildArbitrageScanRows(params: {
  panels: Record<Data912Panel, Record<string, Data912Row>>;
  mepRate: number;
  cclRate: number;
  settings?: Partial<InvestmentSettings>;
  userAssets?: InvestmentAsset[];
  officialRatios?: Record<string, number>;
  referenceAmountUsd?: number;
}): ArbitrageScanRow[] {
  const feePct = computeTotalFeePct(params.settings);
  const amountUsd = Math.max(100, params.referenceAmountUsd ?? 1000);
  const portfolioTickers = new Set(
    (params.userAssets ?? []).map((a) => a.ticker.trim().toUpperCase())
  );
  const assetByTicker = new Map(
    (params.userAssets ?? []).map((a) => [a.ticker.trim().toUpperCase(), a])
  );
  const catalogByTicker = new Map(
    POPULAR_ASSETS_CATALOG.map((s) => [s.ticker.trim().toUpperCase(), s])
  );

  const panelSources: Array<{
    panelMap: Record<string, Data912Row>;
    defaultClass: "CEDEAR" | "ETF" | "BONO" | "ON";
    defaultDivisor: number;
  }> = [
    {
      panelMap: params.panels.arg_cedears ?? {},
      defaultClass: "CEDEAR",
      defaultDivisor: 1,
    },
    {
      panelMap: params.panels.arg_bonds ?? {},
      defaultClass: "BONO",
      defaultDivisor: 100,
    },
    {
      panelMap: params.panels.arg_corp ?? {},
      defaultClass: "ON",
      defaultDivisor: 100,
    },
  ];

  const rows: ArbitrageScanRow[] = [];
  const seen = new Set<string>();

  for (const src of panelSources) {
    for (const [symbol, arsRow] of Object.entries(src.panelMap)) {
      if (symbol.endsWith("D") || symbol.endsWith("C")) continue;
      const usdSymbol = `${symbol}D`;
      const usdRow = src.panelMap[usdSymbol];
      if (!arsRow || !usdRow) continue;
      if (!(arsRow.c > 0) || !(usdRow.c > 0)) continue;
      if (seen.has(symbol)) continue;
      seen.add(symbol);

      const userAsset = assetByTicker.get(symbol);
      const seed = catalogByTicker.get(symbol);
      const rawClass = userAsset?.asset_class ?? seed?.asset_class ?? src.defaultClass;
      const assetClass: ArbitrageScanRow["assetClass"] =
        rawClass === "ETF" || rawClass === "BONO" || rawClass === "ON"
          ? rawClass
          : "CEDEAR";
      const divisor =
        userAsset?.quote_unit_divisor ?? seed?.quote_unit_divisor ?? src.defaultDivisor;
      const ratioCedear =
        userAsset?.ratio_cedear ??
        params.officialRatios?.[symbol] ??
        seed?.ratio_cedear ??
        null;
      const nombre = userAsset?.nombre ?? seed?.nombre ?? symbol;

      const commonInput = {
        ticker: symbol,
        tickerUsd: usdSymbol,
        assetClass,
        quoteUnitDivisor: divisor,
        ratioCedear,
        priceArs: arsRow.c,
        priceUsd: usdRow.c,
        bidArs: arsRow.px_bid,
        askArs: arsRow.px_ask,
        bidUsd: usdRow.px_bid,
        askUsd: usdRow.px_ask,
        volumeArs: arsRow.v,
        volumeUsd: usdRow.v,
        mepRate: params.mepRate,
        cclRate: params.cclRate,
        feePct,
        includeMepConversionFee: false,
        inputMode: "MONTO_USD" as const,
        amount: amountUsd,
      };

      const buyRes = calculateCedearArbitrage({
        ...commonInput,
        side: "COMPRA",
        fundingSource: "SOLO_ARS",
      });
      const sellRes = calculateCedearArbitrage({
        ...commonInput,
        side: "VENTA",
        fundingSource: "SOLO_USD",
      });

      const spArs = calcSpreadPct(arsRow.px_bid, arsRow.px_ask);
      const spUsd = calcSpreadPct(usdRow.px_bid, usdRow.px_ask);
      const maxSpreadPct =
        spArs !== null && spUsd !== null
          ? Math.max(spArs, spUsd)
          : spArs ?? spUsd;

      const buySavings = buyRes.valid ? round(buyRes.savingsPct, 2) : 0;
      const sellSavings = sellRes.valid ? round(sellRes.savingsPct, 2) : 0;

      rows.push({
        ticker: symbol,
        tickerUsd: usdSymbol,
        nombre,
        assetClass,
        quoteUnitDivisor: divisor,
        ratioCedear,
        inPortfolio: portfolioTickers.has(symbol),
        priceArs: round(arsRow.c, 2),
        priceUsd: round(usdRow.c, 4),
        bidArs: arsRow.px_bid,
        askArs: arsRow.px_ask,
        bidUsd: usdRow.px_bid,
        askUsd: usdRow.px_ask,
        volumeArs: arsRow.v,
        volumeUsd: usdRow.v,
        impliedFx: round(arsRow.c / usdRow.c, 2),
        buyWinner: buyRes.winner,
        buySavingsPct: buySavings,
        sellWinner: sellRes.winner,
        sellSavingsPct: sellSavings,
        bestSavingsPct: Math.max(buySavings, sellSavings),
        maxSpreadPct,
      });
    }
  }

  return rows.sort((a, b) => b.bestSavingsPct - a.bestSavingsPct);
}

/**
 * Calcula en vivo el tipo de cambio MEP implícito neto de comisiones por bono (AL30, GD30, AL35, GD35, AE38, AL41),
 * diferenciando puntas reales de compra (Ask ARS / Bid D) vs venta (Bid ARS / Ask D).
 */
export function buildMepBondMonitorRows(params: {
  bondsPanel: Record<string, Data912Row>;
  settings?: Partial<InvestmentSettings>;
}): MepBondMonitorRow[] {
  const oneLegFeeRatio = computeTotalFeePct(params.settings) / 100;
  // Operar MEP involucra 2 patas (compra + venta), totalizando ~2x aranceles
  const roundTripMultiplierBuy = (1 + oneLegFeeRatio) / Math.max(0.5, 1 - oneLegFeeRatio);
  const roundTripMultiplierSell = Math.max(0.5, 1 - oneLegFeeRatio) / (1 + oneLegFeeRatio);

  const out: MepBondMonitorRow[] = [];

  for (const def of DEFAULT_MEP_BOND_LIST) {
    const ars = params.bondsPanel[def.ticker];
    const usd = params.bondsPanel[`${def.ticker}D`];
    if (!ars || !usd || !(ars.c > 0) || !(usd.c > 0)) continue;

    const midMepFx = ars.c / usd.c;
    const buyBaseArs = ars.px_ask && ars.px_ask > 0 ? ars.px_ask : ars.c;
    const buyBaseUsd = usd.px_bid && usd.px_bid > 0 ? usd.px_bid : usd.c;
    const effectiveBuyMepFx = (buyBaseArs / buyBaseUsd) * roundTripMultiplierBuy;

    const sellBaseArs = ars.px_bid && ars.px_bid > 0 ? ars.px_bid : ars.c;
    const sellBaseUsd = usd.px_ask && usd.px_ask > 0 ? usd.px_ask : usd.c;
    const effectiveSellMepFx = (sellBaseArs / sellBaseUsd) * roundTripMultiplierSell;

    out.push({
      ticker: def.ticker,
      tickerUsd: `${def.ticker}D`,
      nombre: def.nombre,
      priceArs: round(ars.c, 2),
      priceUsd: round(usd.c, 4),
      bidArs: ars.px_bid,
      askArs: ars.px_ask,
      bidUsd: usd.px_bid,
      askUsd: usd.px_ask,
      midMepFx: round(midMepFx, 2),
      effectiveBuyMepFx: round(effectiveBuyMepFx, 2),
      effectiveSellMepFx: round(effectiveSellMepFx, 2),
      spreadArsPct: calcSpreadPct(ars.px_bid, ars.px_ask),
      spreadUsdPct: calcSpreadPct(usd.px_bid, usd.px_ask),
      volumeArs: ars.v,
      volumeUsd: usd.v,
      isBestForBuyingMep: false,
      isBestForSellingMep: false,
    });
  }

  if (out.length > 0) {
    let minBuy = Infinity;
    let maxSell = -Infinity;
    for (const r of out) {
      if (r.effectiveBuyMepFx < minBuy) minBuy = r.effectiveBuyMepFx;
      if (r.effectiveSellMepFx > maxSell) maxSell = r.effectiveSellMepFx;
    }
    for (const r of out) {
      r.isBestForBuyingMep = Math.abs(r.effectiveBuyMepFx - minBuy) < 0.01;
      r.isBestForSellingMep = Math.abs(r.effectiveSellMepFx - maxSell) < 0.01;
    }
  }

  return out;
}
