import assert from "node:assert/strict";
import test from "node:test";
import { calculateEstimatedBrokerFee, DEFAULT_INVESTMENT_SETTINGS } from "../src/lib/investments/catalog";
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
