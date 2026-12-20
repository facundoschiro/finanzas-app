import assert from "node:assert/strict";
import test from "node:test";
import { calculateEstimatedBrokerFee, DEFAULT_INVESTMENT_SETTINGS } from "../src/lib/investments/catalog";
import {
  buildPortfolioCompositionSlices,
  buildPortfolioGrowthSeries,
  computeTreemapRects,
  filterGrowthSeriesByRange,
} from "../src/lib/investments/portfolio-analytics";
import {
  calculatePortfolioSummary,
  previewTransactionImpact,
} from "../src/lib/investments/portfolio-engine";
import type { ExchangeRateType } from "../src/types/finance";
import type {
  InvestmentAsset,
  InvestmentTransaction,
  MarketQuote,
} from "../src/types/investments";

const RATES_MAP: Record<ExchangeRateType, number> = {
  CCL: 1200,
  MEP: 1180,
  CRIPTO: 1190,
  BLUE: 1210,
  OFICIAL: 1020,
};

function makeAsset(overrides: Partial<InvestmentAsset> = {}): InvestmentAsset {
  return {
    id: "asset-aapl",
    user_id: "user-1",
    ticker: "AAPL",
    ticker_usd: "AAPLD",
    ticker_usa: "AAPL",
    fci_slug: null,
    nombre: "Apple Inc.",
    asset_class: "CEDEAR",
    valuation_profile: "OPERATIVA",
    moneda_cotizacion: "ARS",
    ratio_cedear: 20,
    quote_unit_divisor: 1,
    sector: "Tecnología",
    en_watchlist: false,
    precio_manual_ars: null,
    precio_manual_usd: null,
    ...overrides,
  };
}

function makeTx(
  overrides: Partial<InvestmentTransaction> = {}
): InvestmentTransaction {
  return {
    id: "tx-1",
    user_id: "user-1",
    asset_id: "asset-aapl",
    tipo: "COMPRA",
    fecha: "2026-10-01",
    cantidad: 10,
    precio_unitario: 10000,
    moneda: "ARS",
    comision: 0,
    impuestos: 0,
    fx_rate_snapshot: 1000,
    fx_rate_tipo: "CCL",
    split_factor: null,
    broker: "IOL",
    notas: null,
    ...overrides,
  };
}

test("1. Compras múltiples con comisiones recalculan PPC en ARS y U$S histórico", () => {
  const aapl = makeAsset();
  const txs: InvestmentTransaction[] = [
    // Compra 1: 10 un. a $10.000 + $1.000 gastos = $101.000 a CCL $1.000 -> U$S 101
    makeTx({
      id: "tx-1",
      fecha: "2026-10-01",
      cantidad: 10,
      precio_unitario: 10000,
      comision: 800,
      impuestos: 200,
      fx_rate_snapshot: 1000,
    }),
    // Compra 2: 10 un. a $14.000 + $0 gastos = $140.000 a CCL $1.400 -> U$S 100
    makeTx({
      id: "tx-2",
      fecha: "2026-11-01",
      cantidad: 10,
      precio_unitario: 14000,
      comision: 0,
      impuestos: 0,
      fx_rate_snapshot: 1400,
    }),
  ];

  const summary = calculatePortfolioSummary({
    assets: [aapl],
    transactions: txs,
    quotesByAssetId: {
      [aapl.id]: {
        symbol: "AAPL",
        price: 15000,
        currency: "ARS",
        bid: null,
        ask: null,
        priceUsd: 12.5,
        bidUsd: null,
        askUsd: null,
        changePct: 1.5,
        volume: 1000,
        source: "DATA912",
        isSynthetic: false,
        updatedAt: "2026-12-01T15:00:00Z",
      },
    },
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  assert.equal(summary.positions.length, 1);
  const pos = summary.positions[0];
  assert.equal(pos.cantidad, 20);
  // Total invertido ARS: 101.000 + 140.000 = 241.000 -> PPC ARS = 12.050
  assert.equal(pos.costoTotalArs, 241000);
  assert.equal(pos.ppcArs, 12050);
  // Total invertido USD: 101 + 100 = 201 -> PPC USD = 10,05
  assert.ok(Math.abs(pos.costoTotalUsd - 201) < 1e-6);
  assert.ok(Math.abs(pos.ppcUsd - 10.05) < 1e-6);
  // Valuación actual: 20 * 15.000 = 300.000 ARS / 1.200 CCL = 250 USD
  assert.equal(pos.valuacionArs, 300000);
  assert.equal(pos.valuacionUsd, 250);
  assert.equal(pos.gananciaNoRealizadaUsd, 49);
});

test("2. Venta parcial usa PPP y conserva el PPC de las unidades remanentes", () => {
  const aapl = makeAsset();
  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      fecha: "2026-10-01",
      cantidad: 10,
      precio_unitario: 12000,
      fx_rate_snapshot: 1200, // U$S 10 c/u -> U$S 100
    }),
    makeTx({
      id: "tx-2",
      fecha: "2026-10-15",
      cantidad: 10,
      precio_unitario: 16800,
      fx_rate_snapshot: 1200, // U$S 14 c/u -> U$S 140 (PPC = U$S 12 / $14.400)
    }),
    makeTx({
      id: "tx-3",
      tipo: "VENTA",
      fecha: "2026-11-05",
      cantidad: 10,
      precio_unitario: 18000, // $180.000 - $1.200 gastos = $178.800 (U$S 149)
      comision: 1000,
      impuestos: 200,
      fx_rate_snapshot: 1200,
    }),
  ];

  const summary = calculatePortfolioSummary({
    assets: [aapl],
    transactions: txs,
    quotesByAssetId: {},
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const pos = summary.positions[0];
  assert.equal(pos.cantidad, 10);
  assert.equal(pos.ppcArs, 14400);
  assert.equal(pos.ppcUsd, 12);
  assert.equal(pos.costoTotalArs, 144000);
  assert.equal(pos.costoTotalUsd, 120);
  // Ganancia realizada: neto U$S 149 - costo vendido U$S 120 = U$S 29
  assert.ok(Math.abs(pos.gananciaRealizadaUsd - 29) < 1e-6);
  assert.ok(Math.abs(pos.gananciaRealizadaArs - (178800 - 144000)) < 1e-6);
});

test("3. Cierre total de posición y posterior re-entrada limpia", () => {
  const aapl = makeAsset();
  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      fecha: "2026-08-01",
      cantidad: 10,
      precio_unitario: 10000,
      fx_rate_snapshot: 1000, // $100.000 / U$S 100
    }),
    makeTx({
      id: "tx-2",
      tipo: "VENTA",
      fecha: "2026-09-01",
      cantidad: 10,
      precio_unitario: 12000,
      fx_rate_snapshot: 1000, // $120.000 / U$S 120 -> +U$S 20 realizada
    }),
    makeTx({
      id: "tx-3",
      tipo: "COMPRA",
      fecha: "2026-10-01",
      cantidad: 5,
      precio_unitario: 24000,
      fx_rate_snapshot: 1200, // $120.000 / U$S 100 -> PPC = $24.000 / U$S 20
    }),
  ];

  const summary = calculatePortfolioSummary({
    assets: [aapl],
    transactions: txs,
    quotesByAssetId: {},
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const pos = summary.positions[0];
  assert.equal(pos.cantidad, 5);
  assert.equal(pos.ppcArs, 24000);
  assert.equal(pos.ppcUsd, 20);
  assert.equal(pos.gananciaRealizadaUsd, 20);
});

test("4. Split 2:1 y Reverse Split 1:2 mantienen invariante el costo invertido", () => {
  const nvda = makeAsset({ id: "asset-nvda", ticker: "NVDA", nombre: "NVIDIA" });
  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      asset_id: "asset-nvda",
      fecha: "2026-09-01",
      cantidad: 10,
      precio_unitario: 24000,
      fx_rate_snapshot: 1200, // Total: $240.000 / U$S 200 (PPC U$S 20)
    }),
    makeTx({
      id: "tx-2",
      asset_id: "asset-nvda",
      tipo: "SPLIT",
      fecha: "2026-10-01",
      cantidad: 0,
      precio_unitario: 0,
      split_factor: 2, // Pasa a 20 un., PPC U$S 10
    }),
    makeTx({
      id: "tx-3",
      asset_id: "asset-nvda",
      tipo: "SPLIT",
      fecha: "2026-11-01",
      cantidad: 0,
      precio_unitario: 0,
      split_factor: 0.5, // Vuelve a 10 un., PPC U$S 20
    }),
  ];

  const summary = calculatePortfolioSummary({
    assets: [nvda],
    transactions: txs,
    quotesByAssetId: {},
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const pos = summary.positions[0];
  assert.equal(pos.cantidad, 10);
  assert.equal(pos.ppcUsd, 20);
  assert.equal(pos.ppcArs, 24000);
  assert.equal(pos.costoTotalUsd, 200);
  assert.equal(pos.costoTotalArs, 240000);
  assert.equal(pos.gananciaRealizadaUsd, 0);
});

test("5. Dividendos netos suman al retorno total sin alterar el PPC", () => {
  const ko = makeAsset({ id: "asset-ko", ticker: "KO", nombre: "Coca-Cola" });
  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      asset_id: "asset-ko",
      fecha: "2026-09-01",
      cantidad: 10,
      precio_unitario: 12000,
      fx_rate_snapshot: 1200, // PPC = U$S 10
    }),
    makeTx({
      id: "tx-2",
      asset_id: "asset-ko",
      tipo: "DIVIDENDO",
      fecha: "2026-10-01",
      cantidad: 0, // Monto total directo
      precio_unitario: 25,
      moneda: "USD",
      impuestos: 7.5, // Retención 30% -> neto U$S 17,50
      comision: 0,
      fx_rate_snapshot: 1200,
    }),
  ];

  const summary = calculatePortfolioSummary({
    assets: [ko],
    transactions: txs,
    quotesByAssetId: {
      [ko.id]: {
        symbol: "KO",
        price: 12000,
        currency: "ARS",
        bid: null,
        ask: null,
        priceUsd: 10,
        bidUsd: null,
        askUsd: null,
        changePct: 0,
        volume: null,
        source: "DATA912",
        isSynthetic: false,
        updatedAt: "2026-12-01T15:00:00Z",
      },
    },
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const pos = summary.positions[0];
  assert.equal(pos.ppcUsd, 10);
  assert.equal(pos.dividendosNetosUsd, 17.5);
  assert.equal(pos.gananciaNoRealizadaUsd, 0);
  assert.equal(pos.retornoTotalUsd, 17.5);
  assert.equal(summary.totalDividendosUsd, 17.5);
});

test("6. Bonos y ONs con divisor cada 100 VN calculan costo y valuación exactos", () => {
  const al30 = makeAsset({
    id: "asset-al30",
    ticker: "AL30",
    ticker_usd: "AL30D",
    ticker_usa: null,
    nombre: "Bono República Argentina 2030",
    asset_class: "BONO",
    valuation_profile: "RENTA_FIJA",
    ratio_cedear: null,
    quote_unit_divisor: 100,
  });

  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      asset_id: al30.id,
      fecha: "2026-10-01",
      cantidad: 1000, // 1.000 VN
      precio_unitario: 75000, // $75.000 cada 100 VN -> $750 c/1 VN -> $750.000
      moneda: "ARS",
      fx_rate_snapshot: 1200, // U$S 625
      fx_rate_tipo: "MEP",
    }),
  ];

  const summary = calculatePortfolioSummary({
    assets: [al30],
    transactions: txs,
    quotesByAssetId: {
      [al30.id]: {
        symbol: "AL30",
        price: 80000, // $80.000 cada 100 VN -> $800.000 total
        currency: "ARS",
        bid: 79900,
        ask: 80100,
        priceUsd: null,
        bidUsd: null,
        askUsd: null,
        changePct: 1.2,
        volume: 500000,
        source: "DATA912",
        isSynthetic: false,
        updatedAt: "2026-12-01T15:00:00Z",
      },
    },
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const pos = summary.positions[0];
  assert.equal(pos.costoTotalArs, 750000);
  assert.equal(pos.ppcArs, 750);
  assert.equal(pos.ppcCotizacionArs, 75000);
  assert.equal(pos.valuacionArs, 800000);
  assert.equal(pos.gananciaNoRealizadaArs, 50000);
});

test("7. Cripto valúa en USD directo y convierte a ARS usando dólar CRIPTO", () => {
  const btc = makeAsset({
    id: "asset-btc",
    ticker: "BTC",
    ticker_usd: null,
    ticker_usa: null,
    nombre: "Bitcoin",
    asset_class: "CRIPTO",
    valuation_profile: "CRIPTO",
    moneda_cotizacion: "USD",
    ratio_cedear: null,
    quote_unit_divisor: 1,
  });

  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      asset_id: btc.id,
      fecha: "2026-10-01",
      cantidad: 0.05,
      precio_unitario: 80000, // U$S 4.000
      moneda: "USD",
      fx_rate_snapshot: 1190,
      fx_rate_tipo: "CRIPTO",
    }),
  ];

  const quote: MarketQuote = {
    symbol: "BTC",
    price: 100000,
    currency: "USD",
    bid: null,
    ask: null,
    priceUsd: 100000,
    bidUsd: null,
    askUsd: null,
    changePct: 2.1,
    volume: 10000,
    source: "BINANCE",
    isSynthetic: false,
    updatedAt: "2026-12-01T15:00:00Z",
  };

  const summary = calculatePortfolioSummary({
    assets: [btc],
    transactions: txs,
    quotesByAssetId: { [btc.id]: quote },
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const pos = summary.positions[0];
  assert.equal(pos.valuacionUsd, 5000);
  assert.equal(pos.valuacionArs, 5000 * 1190);
  assert.equal(pos.gananciaNoRealizadaUsd, 1000);
  assert.equal(pos.gananciaNoRealizadaPct, 25);
});

test("8. Distribución por clase, previewTransactionImpact y cálculo de comisiones IOL Gold", () => {
  const fee = calculateEstimatedBrokerFee(100000, DEFAULT_INVESTMENT_SETTINGS, "CEDEAR");
  // 0.50% + 0.08% = 0.58% -> + 21% IVA = 0.7018% = $701.80
  assert.equal(fee.totalGastos, 701.8);
  assert.equal(fee.effectiveRatePct, 0.7018);

  const spy = makeAsset({
    id: "asset-spy",
    ticker: "SPY",
    asset_class: "ETF",
    valuation_profile: "ETF",
  });

  const existing: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      asset_id: spy.id,
      cantidad: 10,
      precio_unitario: 24000,
      fx_rate_snapshot: 1200, // PPC U$S 20
    }),
  ];

  const preview = previewTransactionImpact({
    quoteUnitDivisor: 1,
    existingTransactions: existing,
    draftTx: {
      tipo: "COMPRA",
      fecha: "2026-12-01",
      cantidad: 10,
      precio_unitario: 36000,
      moneda: "ARS",
      comision: 0,
      impuestos: 0,
      fx_rate_snapshot: 1200, // U$S 30
      fx_rate_tipo: "CCL",
      split_factor: null,
      broker: "IOL",
      notas: null,
    },
  });

  assert.equal(preview.currentCantidad, 10);
  assert.equal(preview.nextCantidad, 20);
  assert.equal(preview.currentPpcUsd, 20);
  assert.equal(preview.nextPpcUsd, 25);
  assert.equal(preview.nextPpcArs, 30000);
});

test("9. Evolución del portfolio coincide exactamente en 'Hoy' con calculatePortfolioSummary e integra histórico y splits", () => {
  const aapl = makeAsset({ id: "asset-aapl", ticker: "AAPL", sector: "Tecnología" });
  const spy = makeAsset({
    id: "asset-spy",
    ticker: "SPY",
    nombre: "SPDR S&P 500",
    asset_class: "ETF",
    valuation_profile: "ETF",
    sector: "Índice USA",
  });

  const txs: InvestmentTransaction[] = [
    // Compra inicial AAPL: 10 un. a U$S 10 (ARS 10.000, FX 1000) -> inv U$S 100
    makeTx({
      id: "tx-1",
      asset_id: aapl.id,
      fecha: "2026-06-01",
      cantidad: 10,
      precio_unitario: 10000,
      fx_rate_snapshot: 1000,
    }),
    // Split 2:1 en AAPL -> pasa a 20 un., PPC U$S 5
    makeTx({
      id: "tx-2",
      asset_id: aapl.id,
      tipo: "SPLIT",
      fecha: "2026-08-01",
      cantidad: 0,
      precio_unitario: 0,
      split_factor: 2,
    }),
    // Compra SPY: 5 un. a U$S 20 (ARS 24.000, FX 1200) -> inv U$S 100
    makeTx({
      id: "tx-3",
      asset_id: spy.id,
      fecha: "2026-09-01",
      cantidad: 5,
      precio_unitario: 24000,
      fx_rate_snapshot: 1200,
    }),
    // Dividendo AAPL: U$S 12 neto
    makeTx({
      id: "tx-4",
      asset_id: aapl.id,
      tipo: "DIVIDENDO",
      fecha: "2026-10-15",
      cantidad: 0,
      precio_unitario: 12,
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
  ];

  const quotes: Record<string, MarketQuote> = {
    [aapl.id]: {
      symbol: "AAPL",
      price: 9000, // 9000 / 1200 = U$S 7.50 -> 20 * 7.50 = U$S 150
      currency: "ARS",
      bid: null,
      ask: null,
      priceUsd: 7.5,
      bidUsd: null,
      askUsd: null,
      changePct: 1,
      volume: 100,
      source: "DATA912",
      isSynthetic: false,
      updatedAt: "2026-12-11T15:00:00Z",
    },
    [spy.id]: {
      symbol: "SPY",
      price: 30000, // 30000 / 1200 = U$S 25 -> 5 * 25 = U$S 125
      currency: "ARS",
      bid: null,
      ask: null,
      priceUsd: 25,
      bidUsd: null,
      askUsd: null,
      changePct: 0.5,
      volume: 100,
      source: "DATA912",
      isSynthetic: false,
      updatedAt: "2026-12-11T15:00:00Z",
    },
  };

  const summary = calculatePortfolioSummary({
    assets: [aapl, spy],
    transactions: txs,
    quotesByAssetId: quotes,
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  // Yahoo ya viene ajustado por el split 2:1 de agosto:
  // En julio, precio ajustado = U$S 6 -> sin ajustar (pre-split) = U$S 12 * 10 un = U$S 120
  const growth = buildPortfolioGrowthSeries({
    assets: [aapl, spy],
    transactions: txs,
    quotesByAssetId: quotes,
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
    historicalPricesByAssetId: {
      [aapl.id]: {
        currency: "USD",
        source: "YAHOO",
        splitAdjusted: true,
        points: [
          { date: "2026-07-01", price: 6 },
          { date: "2026-08-15", price: 6.5 },
          { date: "2026-12-10", price: 7.4 },
        ],
      },
      // Serie descalibrada para SPY (10x off): debe descartarse por sanity guard
      [spy.id]: {
        currency: "USD",
        source: "YAHOO",
        splitAdjusted: true,
        points: [{ date: "2026-12-10", price: 250 }],
      },
    },
    todayIso: "2026-12-11",
  });

  assert.equal(growth.hasMarketHistory, true);
  assert.ok(growth.points.length >= 5);

  // Verificar des-ajuste del split en julio (10 un. * (6 * 2) = U$S 120)
  const julyPoint = growth.points.find((p) => p.date === "2026-07-01");
  assert.ok(julyPoint);
  assert.ok(Math.abs(julyPoint.valuacionUsd - 120) < 1e-6);

  // Verificar paridad exacta en el punto final "Hoy"
  const lastPoint = growth.points[growth.points.length - 1];
  assert.equal(lastPoint.isToday, true);
  assert.equal(lastPoint.label, "Hoy");
  assert.ok(Math.abs(lastPoint.valuacionUsd - summary.totalValuacionUsd) < 1e-6);
  assert.ok(Math.abs(lastPoint.valuacionArs - summary.totalValuacionArs) < 1e-6);
  assert.ok(Math.abs(lastPoint.invertidoUsd - summary.totalInvertidoUsd) < 1e-6);
  assert.ok(Math.abs(lastPoint.retornoTotalUsd - summary.totalRetornoUsd) < 1e-6);

  // Verificar filtro de rango temporal
  const ranged3M = filterGrowthSeriesByRange({
    points: growth.points,
    range: "3M",
    todayIso: "2026-12-11",
  });
  assert.ok(ranged3M.length >= 2);
  assert.equal(ranged3M[ranged3M.length - 1].date, "2026-12-11");
});

test("10. Composición por activo/clase/sector con agrupación 'Otros' y Treemap conserva 100% del área", () => {
  const tickers = ["AAPL", "MSFT", "NVDA", "SPY", "MELI", "GOOGL", "AMZN", "KO", "BTC"];
  const assets: InvestmentAsset[] = tickers.map((tk, idx) =>
    makeAsset({
      id: `asset-${tk}`,
      ticker: tk,
      nombre: `Asset ${tk}`,
      asset_class: tk === "BTC" ? "CRIPTO" : tk === "SPY" ? "ETF" : "CEDEAR",
      sector: idx < 3 ? "Tecnología" : idx < 6 ? "Índices / Growth" : "Otros",
    })
  );

  const txs: InvestmentTransaction[] = assets.map((a, idx) =>
    makeTx({
      id: `tx-${a.id}`,
      asset_id: a.id,
      fecha: "2026-11-01",
      cantidad: 10 - idx,
      precio_unitario: 12000,
      fx_rate_snapshot: 1200,
    })
  );

  const summary = calculatePortfolioSummary({
    assets,
    transactions: txs,
    quotesByAssetId: {},
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const byAsset = buildPortfolioCompositionSlices({
    positions: summary.positions,
    groupBy: "ASSET",
    currency: "USD",
    maxSlices: 7,
  });

  assert.equal(byAsset.length, 7);
  assert.equal(byAsset[6].key, "__OTHER__");
  assert.equal(byAsset[6].count, 3);
  const weightSum = byAsset.reduce((s, r) => s + r.weightPct, 0);
  assert.ok(Math.abs(weightSum - 100) < 1e-6);

  const byClass = buildPortfolioCompositionSlices({
    positions: summary.positions,
    groupBy: "CLASS",
    currency: "USD",
  });
  assert.equal(byClass.length, 3);

  const bySector = buildPortfolioCompositionSlices({
    positions: summary.positions,
    groupBy: "SECTOR",
    currency: "USD",
  });
  assert.equal(bySector.length, 3);

  // Squarified treemap conserva área exacta 100 x 100 = 10000
  const rects = computeTreemapRects(
    byAsset.map((s) => ({ key: s.key, value: s.value })),
    1.35
  );
  assert.equal(rects.length, byAsset.length);
  const totalArea = rects.reduce((s, r) => s + r.width * r.height, 0);
  assert.ok(Math.abs(totalArea - 10000) < 1e-3);
  for (const r of rects) {
    assert.ok(r.x >= -1e-6 && r.y >= -1e-6);
    assert.ok(r.x + r.width <= 100 + 1e-4);
    assert.ok(r.y + r.height <= 100 + 1e-4);
  }
});

test("11. Simulación DCA pasiva: 100% SPY y Global (50% SPY / 20% IWM / 20% VEA / 10% IEMG) replican aportes y ventas", () => {
  const aapl = makeAsset({ id: "asset-aapl", ticker: "AAPL" });
  const meli = makeAsset({ id: "asset-meli", ticker: "MELI", nombre: "MercadoLibre" });

  // Compra 1: U$S 1.000 el 2026-06-01
  // Compra 2: U$S 1.000 el 2026-09-01
  // Rotación mismo día (2026-10-01): vende U$S 500 de AAPL y compra U$S 500 de MELI -> flujo neto 0 (no duplica capital en benchmark!)
  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-b1",
      asset_id: aapl.id,
      fecha: "2026-06-01",
      cantidad: 100,
      precio_unitario: 10,
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
    makeTx({
      id: "tx-b2",
      asset_id: aapl.id,
      fecha: "2026-09-01",
      cantidad: 100,
      precio_unitario: 10,
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
    makeTx({
      id: "tx-rot-sell",
      asset_id: aapl.id,
      tipo: "VENTA",
      fecha: "2026-10-01",
      cantidad: 50,
      precio_unitario: 10, // U$S 500
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
    makeTx({
      id: "tx-rot-buy",
      asset_id: meli.id,
      tipo: "COMPRA",
      fecha: "2026-10-01",
      cantidad: 25,
      precio_unitario: 20, // U$S 500
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
  ];

  // Hoy (2026-12-11): AAPL a U$S 12 (150 * 12 = 1800), MELI a U$S 24 (25 * 24 = 600)
  // Cartera usuario: invertido U$S 2.000, valuación U$S 2.400 (+U$S 400 / +20%)
  const quotes: Record<string, MarketQuote> = {
    [aapl.id]: {
      symbol: "AAPL",
      price: 12,
      currency: "USD",
      bid: null,
      ask: null,
      priceUsd: 12,
      bidUsd: null,
      askUsd: null,
      changePct: 0,
      volume: null,
      source: "MANUAL",
      isSynthetic: false,
      updatedAt: "2026-12-11T15:00:00Z",
    },
    [meli.id]: {
      symbol: "MELI",
      price: 24,
      currency: "USD",
      bid: null,
      ask: null,
      priceUsd: 24,
      bidUsd: null,
      askUsd: null,
      changePct: 0,
      volume: null,
      source: "MANUAL",
      isSynthetic: false,
      updatedAt: "2026-12-11T15:00:00Z",
    },
  };

  // Precios Total Return de los 4 ETFs:
  // SPY: 100 (jun) -> 125 (sep) -> 150 (hoy)
  //   DCA 100% SPY:
  //     jun: 1000 / 100 = 10 sh.
  //     sep: 1000 / 125 = 8 sh. -> total 18 sh. * 150 = U$S 2.700 (+U$S 700 / +35%)
  // IWM: 100 (jun) -> 100 (sep) -> 110 (hoy) => 200/100 + 200/100 = 4 sh. * 110 = U$S 440
  // VEA: 50 (jun) -> 50 (sep) -> 55 (hoy) => 200/50 + 200/50 = 8 sh. * 55 = U$S 440
  // IEMG: 50 (jun) -> 50 (sep) -> 60 (hoy) => 100/50 + 100/50 = 4 sh. * 60 = U$S 240
  //   DCA Global:
  //     SPY 50%: (500/100 + 500/125) = 9 sh. * 150 = U$S 1.350
  //     Total Global = 1350 + 440 + 440 + 240 = U$S 2.470 (+U$S 470 / +23.5%)
  const growth = buildPortfolioGrowthSeries({
    assets: [aapl, meli],
    transactions: txs,
    quotesByAssetId: quotes,
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
    benchmarkPricesBySymbol: {
      SPY: [
        { date: "2026-06-01", price: 100 },
        { date: "2026-09-01", price: 125 },
        { date: "2026-12-11", price: 150 },
      ],
      IWM: [
        { date: "2026-06-01", price: 100 },
        { date: "2026-09-01", price: 100 },
        { date: "2026-12-11", price: 110 },
      ],
      VEA: [
        { date: "2026-06-01", price: 50 },
        { date: "2026-09-01", price: 50 },
        { date: "2026-12-11", price: 55 },
      ],
      IEMG: [
        { date: "2026-06-01", price: 50 },
        { date: "2026-09-01", price: 50 },
        { date: "2026-12-11", price: 60 },
      ],
      // BTC: 50.000 (jun: 1000/50000 = 0.02 BTC) -> 100.000 (sep: 1000/100000 = 0.01 BTC) -> total 0.03 BTC
      // Hoy: 120.000 -> 0.03 * 120.000 = U$S 3.600 (+U$S 1.600 / +80%)
      BTC: [
        { date: "2026-06-01", price: 50000 },
        { date: "2026-09-01", price: 100000 },
        { date: "2026-12-11", price: 120000 },
      ],
    },
    todayIso: "2026-12-11",
  });

  const spy = growth.benchmarkSummaries.SPY;
  const global = growth.benchmarkSummaries.GLOBAL;
  const btc = growth.benchmarkSummaries.BTC;

  assert.equal(spy.available, true);
  assert.equal(global.available, true);
  assert.equal(btc.available, true);

  // Confirmar que la rotación del mismo día NO duplicó el capital invertido
  assert.ok(Math.abs(spy.invertidoUsd - 2000) < 1e-6);
  assert.ok(Math.abs(global.invertidoUsd - 2000) < 1e-6);
  assert.ok(Math.abs(btc.invertidoUsd - 2000) < 1e-6);

  // Confirmar valuaciones y retornos exactos de SPY (100%)
  assert.ok(Math.abs(spy.valuacionUsd - 2700) < 1e-6);
  assert.ok(Math.abs(spy.retornoTotalUsd - 700) < 1e-6);
  assert.ok(Math.abs(spy.retornoPct - 35) < 1e-6);
  // Usuario ganó +400 (+20%) vs SPY +700 (+35%) -> alpha = -300 USD / -15 pp
  assert.ok(Math.abs(spy.alphaUsd - -300) < 1e-6);
  assert.ok(Math.abs(spy.alphaPctPoints - -15) < 1e-6);

  // Confirmar valuación y unidades exactas de Bitcoin (100% BTC)
  assert.ok(Math.abs(btc.valuacionUsd - 3600) < 1e-6);
  assert.ok(Math.abs(btc.retornoTotalUsd - 1600) < 1e-6);
  assert.ok(Math.abs(btc.retornoPct - 80) < 1e-6);
  assert.ok(Math.abs(btc.alphaUsd - -1200) < 1e-6);
  assert.ok(Math.abs(btc.constituents[0].units - 0.03) < 1e-8);

  // Confirmar valuaciones exactas de Global (50/20/20/10) y sus 4 ETFs
  assert.ok(Math.abs(global.valuacionUsd - 2470) < 1e-6);
  assert.ok(Math.abs(global.retornoTotalUsd - 470) < 1e-6);
  assert.ok(Math.abs(global.retornoPct - 23.5) < 1e-6);
  assert.ok(Math.abs(global.alphaUsd - -70) < 1e-6);
  assert.equal(global.constituents.length, 4);
  const spyConst = global.constituents.find((c) => c.symbol === "SPY")!;
  const iwmConst = global.constituents.find((c) => c.symbol === "IWM")!;
  const veaConst = global.constituents.find((c) => c.symbol === "VEA")!;
  const iemgConst = global.constituents.find((c) => c.symbol === "IEMG")!;
  assert.ok(Math.abs(spyConst.valuacionUsd - 1350) < 1e-6);
  assert.ok(Math.abs(iwmConst.valuacionUsd - 440) < 1e-6);
  assert.ok(Math.abs(veaConst.valuacionUsd - 440) < 1e-6);
  assert.ok(Math.abs(iemgConst.valuacionUsd - 240) < 1e-6);
});

test("12. Benchmark DCA maneja retiros (VENTA) reduciendo proporcionalmente unidades y registrando ganancia realizada", () => {
  const aapl = makeAsset({ id: "asset-aapl", ticker: "AAPL" });

  // Compra U$S 1.000 el 2026-06-01 (SPY a 100 -> 10 sh.)
  // Vende U$S 750 el 2026-09-01 (SPY a 150 -> benchmark vale 1500 -> vende 50% = 5 sh. -> costo vendido 500 -> realizada +250, quedan 5 sh. costo 500)
  // Hoy 2026-12-11 (SPY a 160 -> 5 * 160 = U$S 800, no realizada +300, realizada +250 -> retorno total +550)
  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "tx-1",
      asset_id: aapl.id,
      fecha: "2026-06-01",
      cantidad: 100,
      precio_unitario: 10,
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
    makeTx({
      id: "tx-2",
      asset_id: aapl.id,
      tipo: "VENTA",
      fecha: "2026-09-01",
      cantidad: 50,
      precio_unitario: 15, // U$S 750
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
  ];

  const growth = buildPortfolioGrowthSeries({
    assets: [aapl],
    transactions: txs,
    quotesByAssetId: {},
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
    benchmarkPricesBySymbol: {
      SPY: [
        { date: "2026-06-01", price: 100 },
        { date: "2026-09-01", price: 150 },
        { date: "2026-12-11", price: 160 },
      ],
    },
    todayIso: "2026-12-11",
  });

  const spy = growth.benchmarkSummaries.SPY;
  assert.equal(spy.available, true);
  assert.equal(growth.benchmarkSummaries.GLOBAL.available, false);
  assert.ok(Math.abs(spy.valuacionUsd - 800) < 1e-6);
  assert.ok(Math.abs(spy.invertidoUsd - 500) < 1e-6);
  assert.ok(Math.abs(spy.gananciaRealizadaUsd - 250) < 1e-6);
  assert.ok(Math.abs(spy.retornoTotalUsd - 550) < 1e-6);
});
