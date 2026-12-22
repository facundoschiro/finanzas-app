import assert from "node:assert/strict";
import test from "node:test";
import {
  buildArbitrageScanRows,
  buildMepBondMonitorRows,
} from "@/lib/investments/arbitrage-scanner";
import { parseBrokerSpreadsheetRows } from "@/lib/investments/broker-import-parser";
import { DEFAULT_INVESTMENT_SETTINGS } from "@/lib/investments/catalog";
import {
  detectPortfolioRatioMismatches,
  extractBymaCedearPdfUrl,
  extractCvsaCedearXlsxUrl,
  parseBymaPdfGroupedRows,
  parseCedearRatioString,
  parseCvsaXlsxRows,
} from "@/lib/investments/cedear-ratios-parser";
import {
  buildFixedIncomeAndIncomeCalendar,
  calculateBondMetrics,
} from "@/lib/investments/fixed-income-engine";
import {
  generateFixedIncomeScheduleFromMetadata,
  PRESET_FIXED_INCOME_SCHEDULES,
} from "@/lib/investments/fixed-income-schedules";
import { evaluateOpportunityTransitions } from "@/lib/investments/opportunity-alerts";
import {
  calculateArsReturnAttribution,
  calculateTimeWeightedReturn,
  solveXirrPct,
} from "@/lib/investments/performance-metrics";
import { calculatePortfolioSummary } from "@/lib/investments/portfolio-engine";
import { computeSmartDcaPlan } from "@/lib/investments/rebalance-engine";
import {
  calculateRetirementProjection,
  simulateRetirementMonteCarlo,
} from "@/lib/investments/retirement-engine";
import {
  buildAnnualTaxReport,
  exportTaxReportToCsv,
  exportTaxReportToMarkdown,
} from "@/lib/investments/tax-report-engine";
import type { ExchangeRateType } from "@/types/finance";
import type {
  InvestmentAsset,
  InvestmentTransaction,
  MarketQuote,
  PortfolioGrowthPoint,
  SavedValuation,
} from "@/types/investments";

const RATES_MAP: Record<ExchangeRateType, number> = {
  CCL: 1200,
  MEP: 1180,
  CRIPTO: 1210,
  OFICIAL: 1020,
  BLUE: 1220,
};

function makeAsset(overrides: Partial<InvestmentAsset> & { id: string; ticker: string }): InvestmentAsset {
  return {
    user_id: "u1",
    ticker_usd: `${overrides.ticker}D`,
    ticker_usa: null,
    fci_slug: null,
    nombre: overrides.ticker,
    asset_class: "CEDEAR",
    valuation_profile: "OPERATIVA",
    moneda_cotizacion: "ARS",
    ratio_cedear: null,
    quote_unit_divisor: 1,
    sector: null,
    en_watchlist: false,
    precio_manual_ars: null,
    precio_manual_usd: null,
    ...overrides,
  };
}

function makeTx(
  overrides: Partial<InvestmentTransaction> & {
    id: string;
    asset_id: string;
    tipo: InvestmentTransaction["tipo"];
    fecha: string;
  }
): InvestmentTransaction {
  return {
    user_id: "u1",
    cantidad: 1,
    precio_unitario: 100,
    moneda: "USD",
    comision: 0,
    impuestos: 0,
    fx_rate_snapshot: 1200,
    fx_rate_tipo: "CCL",
    split_factor: null,
    broker: "IOL",
    notas: null,
    ...overrides,
  };
}

test("1. XIRR, TWR invariante a depósitos y Atribución ARS exacta", () => {
  const simpleXirr = solveXirrPct([
    { date: "2025-01-01", amount: -1000 },
    { date: "2026-01-01", amount: 1100 },
  ]);
  assert.ok(simpleXirr !== null);
  assert.ok(Math.abs(simpleXirr - 10) < 0.05);

  const multiXirr = solveXirrPct([
    { date: "2025-01-01", amount: -1000 },
    { date: "2025-07-02", amount: -500 },
    { date: "2026-01-01", amount: 1700 },
  ]);
  assert.ok(multiXirr !== null && multiXirr > 12 && multiXirr < 20);

  // TWR: día 1 invertido 100 -> día 2 sube 20% a 120 -> día 3 entra depósito gigante +10.000
  const points: PortfolioGrowthPoint[] = [
    {
      date: "2025-01-01",
      label: "01/01",
      isToday: false,
      valuacionUsd: 100,
      valuacionArs: 100_000,
      invertidoUsd: 100,
      invertidoArs: 100_000,
      gananciaNoRealizadaUsd: 0,
      gananciaNoRealizadaArs: 0,
      gananciaRealizadaUsd: 0,
      gananciaRealizadaArs: 0,
      dividendosUsd: 0,
      dividendosArs: 0,
      retornoTotalUsd: 0,
      retornoTotalArs: 0,
      retornoPct: 0,
      events: [],
    },
    {
      date: "2025-01-15",
      label: "15/01",
      isToday: false,
      valuacionUsd: 120,
      valuacionArs: 120_000,
      invertidoUsd: 100,
      invertidoArs: 100_000,
      gananciaNoRealizadaUsd: 20,
      gananciaNoRealizadaArs: 20_000,
      gananciaRealizadaUsd: 0,
      gananciaRealizadaArs: 0,
      dividendosUsd: 0,
      dividendosArs: 0,
      retornoTotalUsd: 20,
      retornoTotalArs: 20_000,
      retornoPct: 20,
      events: [],
    },
    {
      date: "2025-02-01",
      label: "01/02",
      isToday: true,
      valuacionUsd: 10120,
      valuacionArs: 10_120_000,
      invertidoUsd: 10100,
      invertidoArs: 10_100_000,
      gananciaNoRealizadaUsd: 20,
      gananciaNoRealizadaArs: 20_000,
      gananciaRealizadaUsd: 0,
      gananciaRealizadaArs: 0,
      dividendosUsd: 0,
      dividendosArs: 0,
      retornoTotalUsd: 20,
      retornoTotalArs: 20_000,
      retornoPct: 0.2,
      events: [],
    },
  ];
  const twr = calculateTimeWeightedReturn(points);
  assert.equal(twr.portfolioTwrPct, 20);

  // Atribución ARS exacta: comprado 1.000 USD a $1.000 ($1.000.000), hoy vale 1.200 USD (+20% USD) a $1.500 (+50% FX) = $1.800.000 (+80% ARS)
  const asset = makeAsset({ id: "a1", ticker: "AAPL", moneda_cotizacion: "USD" });
  const tx = makeTx({
    id: "t1",
    asset_id: "a1",
    tipo: "COMPRA",
    fecha: "2025-01-01",
    cantidad: 10,
    precio_unitario: 100,
    moneda: "USD",
    fx_rate_snapshot: 1000,
  });
  const quote: MarketQuote = {
    symbol: "AAPL",
    price: 120,
    currency: "USD",
    bid: null,
    ask: null,
    priceUsd: 120,
    bidUsd: null,
    askUsd: null,
    changePct: 0,
    volume: null,
    source: "MANUAL",
    isSynthetic: false,
    updatedAt: "2026-01-01T00:00:00Z",
  };
  const summary = calculatePortfolioSummary({
    assets: [asset],
    transactions: [tx],
    quotesByAssetId: { a1: quote },
    ratesMap: { ...RATES_MAP, CCL: 1500 },
    referenceDollar: "CCL",
  });
  const attr = calculateArsReturnAttribution({
    summary,
    ratesMap: { ...RATES_MAP, CCL: 1500 },
    referenceDollar: "CCL",
  });
  assert.equal(attr.activeUsdEffectPct, 20);
  assert.equal(attr.fxEffectPct, 50);
  assert.equal(attr.crossEffectPct, 10);
  assert.equal(attr.totalArsReturnPct, 80);
  assert.equal(
    Math.round(attr.gainActiveArs + attr.gainFxArs + attr.gainCrossArs),
    Math.round(attr.totalGainArs)
  );
});

test("2. Renta Fija: TIR (YTM), Valor Técnico, Paridad, Duration y Calendario 12M", () => {
  const al30Metrics = calculateBondMetrics({
    cleanOrMarketPricePer100Vn: 65,
    allFlows: PRESET_FIXED_INCOME_SCHEDULES.AL30.cashflows,
    periodsPerYear: 2,
    asOfDate: "2026-03-01",
  });
  assert.equal(al30Metrics.residualVnPct, 72);
  assert.ok(al30Metrics.technicalValuePer100Vn >= 72);
  assert.ok(al30Metrics.parityPct !== null && al30Metrics.parityPct < 100);
  assert.ok(al30Metrics.ytmPct !== null && al30Metrics.ytmPct > 5);
  assert.ok(
    al30Metrics.modifiedDurationYears !== null &&
      al30Metrics.modifiedDurationYears > 1
  );

  // Cronograma custom bullet 10% anual
  const customAsset = makeAsset({
    id: "on1",
    ticker: "CUSTOMO",
    asset_class: "ON",
    moneda_cotizacion: "USD",
    quote_unit_divisor: 100,
    fixed_income_meta: {
      fechaEmision: "2026-01-15",
      fechaVencimiento: "2028-01-15",
      cuponAnualPct: 10,
      frecuenciaCupon: "SEMESTRAL",
      tipoAmortizacion: "BULLET",
      monedaPago: "USD",
    },
  });
  const customFlows = generateFixedIncomeScheduleFromMetadata(
    customAsset.fixed_income_meta!,
    "2026-03-01"
  );
  assert.ok(customFlows.length >= 4);
  assert.equal(customFlows[customFlows.length - 1].amortizationPer100Vn, 100);

  const summary = calculatePortfolioSummary({
    assets: [customAsset],
    transactions: [
      makeTx({
        id: "tx-on",
        asset_id: "on1",
        tipo: "COMPRA",
        fecha: "2026-02-01",
        cantidad: 1000,
        precio_unitario: 100,
        moneda: "USD",
      }),
    ],
    quotesByAssetId: {
      on1: {
        symbol: "CUSTOMO",
        price: 100,
        currency: "USD",
        bid: null,
        ask: null,
        priceUsd: 100,
        bidUsd: null,
        askUsd: null,
        changePct: 0,
        volume: null,
        source: "MANUAL",
        isSynthetic: false,
        updatedAt: "2026-03-01T00:00:00Z",
      },
    },
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });
  const cal = buildFixedIncomeAndIncomeCalendar({
    summary,
    valuations: [],
    referenceFxRate: 1200,
    asOfDate: "2026-03-01",
  });
  assert.equal(cal.bonds.length, 1);
  // 1000 VN al 10% anual semestral -> 2 cupones de USD 50 = USD 100 en 12M
  assert.equal(cal.total12mCouponsAndAmortUsd, 100);
});

test("3. Rebalanceo y Smart DCA 100% Bimonetario (consistencia ARS vs USD)", () => {
  const spy = makeAsset({
    id: "s1",
    ticker: "SPY",
    asset_class: "ETF",
    moneda_cotizacion: "ARS",
  });
  const al30 = makeAsset({
    id: "b1",
    ticker: "AL30",
    asset_class: "BONO",
    moneda_cotizacion: "USD",
    quote_unit_divisor: 100,
  });
  const summary = calculatePortfolioSummary({
    assets: [spy, al30],
    transactions: [
      makeTx({
        id: "t-spy",
        asset_id: "s1",
        tipo: "COMPRA",
        fecha: "2026-01-10",
        cantidad: 10,
        precio_unitario: 60_000,
        moneda: "ARS",
        fx_rate_snapshot: 1200,
      }),
      makeTx({
        id: "t-b1",
        asset_id: "b1",
        tipo: "COMPRA",
        fecha: "2026-01-10",
        cantidad: 100,
        precio_unitario: 60,
        moneda: "USD",
        fx_rate_snapshot: 1200,
      }),
    ],
    quotesByAssetId: {
      s1: {
        symbol: "SPY",
        price: 60_000,
        currency: "ARS",
        bid: null,
        ask: null,
        priceUsd: 50,
        bidUsd: null,
        askUsd: null,
        changePct: 0,
        volume: null,
        source: "MANUAL",
        isSynthetic: false,
        updatedAt: "2026-02-01T00:00:00Z",
      },
      b1: {
        symbol: "AL30",
        price: 60,
        currency: "USD",
        bid: null,
        ask: null,
        priceUsd: 60,
        bidUsd: null,
        askUsd: null,
        changePct: 0,
        volume: null,
        source: "MANUAL",
        isSynthetic: false,
        updatedAt: "2026-02-01T00:00:00Z",
      },
    },
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const planUsd = computeSmartDcaPlan({
    mode: "BY_CLASS",
    rebalanceStrategy: "FLOW_ONLY",
    contributionAmount: 500,
    contributionCurrency: "USD",
    referenceFxRate: 1200,
    mepRate: 1180,
    cclRate: 1200,
    settings: DEFAULT_INVESTMENT_SETTINGS,
    targets: { ETF: 80, BONO: 20 },
    summary,
    assets: [spy, al30],
    quotes: {},
    valuations: [],
  });

  const planArs = computeSmartDcaPlan({
    mode: "BY_CLASS",
    rebalanceStrategy: "FLOW_ONLY",
    contributionAmount: 600_000,
    contributionCurrency: "ARS",
    referenceFxRate: 1200,
    mepRate: 1180,
    cclRate: 1200,
    settings: DEFAULT_INVESTMENT_SETTINGS,
    targets: { ETF: 80, BONO: 20 },
    summary,
    assets: [spy, al30],
    quotes: {},
    valuations: [],
  });

  assert.equal(planUsd.contribution.usd, 500);
  assert.equal(planUsd.contribution.ars, 600_000);
  assert.equal(planArs.contribution.usd, 500);
  assert.equal(planArs.contribution.ars, 600_000);
  assert.ok(planUsd.orders.every((o) => o.action === "COMPRA"));
  assert.equal(planUsd.orders[0].ticker, "SPY");
  assert.equal(planArs.orders[0].grossAmount.usd, planUsd.orders[0].grossAmount.usd);
});

test("4. Escáner de Arbitraje Multi-Ticker y Monitor Bonos MEP", () => {
  const panels = {
    arg_cedears: {
      AAPL: { symbol: "AAPL", c: 12_000, px_bid: 11_950, px_ask: 12_050, pct_change: 0.5, v: 500_000 },
      AAPLD: { symbol: "AAPLD", c: 10.6, px_bid: 10.55, px_ask: 10.65, pct_change: 0.2, v: 20_000 },
    },
    arg_stocks: {},
    arg_bonds: {
      AL30: { symbol: "AL30", c: 76_000, px_bid: 75_900, px_ask: 76_100, pct_change: 0.3, v: 1_000_000 },
      AL30D: { symbol: "AL30D", c: 64.5, px_bid: 64.4, px_ask: 64.6, pct_change: 0.1, v: 800_000 },
      GD30: { symbol: "GD30", c: 79_000, px_bid: 78_900, px_ask: 79_200, pct_change: 0.2, v: 500_000 },
      GD30D: { symbol: "GD30D", c: 66.0, px_bid: 65.8, px_ask: 66.2, pct_change: 0.2, v: 300_000 },
    },
    arg_notes: {},
    arg_corp: {},
  };

  const scan = buildArbitrageScanRows({
    panels,
    mepRate: 1180,
    cclRate: 1200,
    settings: DEFAULT_INVESTMENT_SETTINGS,
  });
  assert.ok(scan.some((r) => r.ticker === "AAPL" && r.impliedFx > 1100));

  const mepRows = buildMepBondMonitorRows({
    bondsPanel: panels.arg_bonds,
    settings: DEFAULT_INVESTMENT_SETTINGS,
  });
  assert.equal(mepRows.length, 2);
  assert.ok(mepRows.some((b) => b.isBestForBuyingMep));
  assert.ok(mepRows.some((b) => b.isBestForSellingMep));
});

test("5. Importador de Brokers: parsing IOL y detección de duplicados", () => {
  const existingAsset = makeAsset({ id: "a1", ticker: "AAPL" });
  const existingTx = makeTx({
    id: "tx-dup",
    asset_id: "a1",
    tipo: "COMPRA",
    fecha: "2026-02-10",
    cantidad: 5,
    precio_unitario: 15000,
    moneda: "ARS",
  });

  const result = parseBrokerSpreadsheetRows({
    brokerHint: "IOL",
    existingAssets: [existingAsset],
    existingTransactions: [existingTx],
    rows: [
      ["Fecha Concertacion", "Tipo Operacion", "Especie", "Cantidad", "Precio", "Moneda", "Comision"],
      ["10/02/2026", "Compra", "AAPL", "5", "$ 15.000,00", "ARS", "75"],
      ["12/02/2026", "Compra", "AL30D", "100", "65,50", "USD", "0,5"],
    ],
  });

  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].isDuplicate, true);
  assert.equal(result.rows[1].isDuplicate, false);
  assert.equal(result.rows[1].normalizedTicker, "AL30");
  assert.equal(result.rows[1].moneda, "USD");
  assert.equal(result.rows[1].quote_unit_divisor, 100);
});

test("6. Reporte Impositivo 31/12 excluye movimientos posteriores y separa fuentes", () => {
  const aapl = makeAsset({ id: "a1", ticker: "AAPL", asset_class: "CEDEAR" });
  const al30 = makeAsset({
    id: "b1",
    ticker: "AL30",
    asset_class: "BONO",
    quote_unit_divisor: 100,
  });

  const txs: InvestmentTransaction[] = [
    makeTx({
      id: "t1",
      asset_id: "a1",
      tipo: "COMPRA",
      fecha: "2025-05-10",
      cantidad: 10,
      precio_unitario: 10000,
      moneda: "ARS",
    }),
    makeTx({
      id: "t2",
      asset_id: "a1",
      tipo: "VENTA",
      fecha: "2025-11-20",
      cantidad: 4,
      precio_unitario: 14000,
      moneda: "ARS",
      comision: 200,
    }),
    makeTx({
      id: "t3",
      asset_id: "b1",
      tipo: "COMPRA",
      fecha: "2025-08-01",
      cantidad: 100,
      precio_unitario: 60,
      moneda: "USD",
      fx_rate_snapshot: 1200,
    }),
    // Operación del año SIGUIENTE (debe excluirse del corte 2025)
    makeTx({
      id: "t4",
      asset_id: "a1",
      tipo: "COMPRA",
      fecha: "2026-01-15",
      cantidad: 50,
      precio_unitario: 16000,
      moneda: "ARS",
    }),
  ];

  const report = buildAnnualTaxReport({
    year: 2025,
    assets: [aapl, al30],
    transactions: txs,
    quotesByAssetId: {},
    referenceFxRate: 1200,
  });

  const aaplHolding = report.holdingsDec31.find((h) => h.ticker === "AAPL");
  assert.ok(aaplHolding);
  assert.equal(aaplHolding.cantidadDec31, 6);
  assert.equal(aaplHolding.bbppStatus, "GRAVADO_CEDEAR_EXTERIOR");

  const al30Holding = report.holdingsDec31.find((h) => h.ticker === "AL30");
  assert.ok(al30Holding);
  assert.equal(al30Holding.bbppStatus, "EXENTO_SOBERANO");

  assert.equal(report.realizedSales.length, 1);
  // 4 * (14000 - 10000) - 200 = 15800 ARS
  assert.equal(report.realizedSales[0].resultadoArs, 15800);
  assert.ok(exportTaxReportToCsv(report).includes("AAPL"));
  assert.ok(exportTaxReportToMarkdown(report).includes("2025-12-31"));
});

test("7. Retiro Monte Carlo determinístico + ingresoPasivoExtraUsd + Alertas sin spam", () => {
  const withoutExtra = calculateRetirementProjection({
    capitalInicialUsd: 50000,
    aporteMensualUsd: 1000,
    tasaRealAnualPct: 7,
    anios: 20,
    gastoMensualObjetivoUsd: 2000,
    swrPct: 4,
  });
  const withExtra = calculateRetirementProjection({
    capitalInicialUsd: 50000,
    aporteMensualUsd: 1000,
    tasaRealAnualPct: 7,
    anios: 20,
    gastoMensualObjetivoUsd: 2000,
    swrPct: 4,
    ingresoPasivoExtraUsd: 500,
  });
  assert.ok(withExtra.capitalObjetivoUsd < withoutExtra.capitalObjetivoUsd);
  assert.equal(withExtra.capitalObjetivoUsd, 450_000);

  const mc1 = simulateRetirementMonteCarlo({
    capitalInicialUsd: 50000,
    aporteMensualUsd: 1000,
    tasaRealAnualPct: 7,
    anios: 20,
    gastoMensualObjetivoUsd: 2000,
    swrPct: 4,
    volatilidadAnualPct: 16,
  });
  const mc2 = simulateRetirementMonteCarlo({
    capitalInicialUsd: 50000,
    aporteMensualUsd: 1000,
    tasaRealAnualPct: 7,
    anios: 20,
    gastoMensualObjetivoUsd: 2000,
    swrPct: 4,
    volatilidadAnualPct: 16,
  });
  assert.equal(mc1.simulations, 1000);
  assert.equal(mc1.medianFinalUsd, mc2.medianFinalUsd);
  for (const pt of mc1.points) {
    assert.ok(pt.p10Usd <= pt.p50Usd && pt.p50Usd <= pt.p90Usd);
  }

  // Alertas: deduplicación Fair Value
  const val: SavedValuation = {
    id: "v1",
    ticker: "MSFT",
    ticker_cedear: "MSFT",
    nombre: "Microsoft",
    valuation_profile: "OPERATIVA",
    ratio_cedear: 30,
    sector: "Technology",
    pais: "USA",
    moneda_analisis: "USD",
    precio_actual_usd: 350,
    fair_value_usd: 500,
    fair_value_conservador_usd: 420,
    fair_value_optimista_usd: 580,
    estado_tesis: "COMPRAR",
    es_favorito: true,
    margen_seguridad_pct: 30,
    upside_pct: 42,
    cagr_proyectado_pct: 12,
    quality_score: 90,
    quality_label: "ALTA",
    inputs_json: { targetMarginOfSafetyPct: 20 },
    fundamentals_snapshot_json: {},
    notas: null,
    valuated_at: "2026-03-01T00:00:00Z",
  };
  const emptySummary = calculatePortfolioSummary({
    assets: [],
    transactions: [],
    quotesByAssetId: {},
    ratesMap: RATES_MAP,
    referenceDollar: "CCL",
  });

  const firstRun = evaluateOpportunityTransitions({
    featuredWatchlist: [],
    valuations: [val],
    summary: emptySummary,
    livePricesByTicker: {
      MSFT: { price: 350, changePct: 0, updatedAt: "2026-03-01T00:00:00Z" },
    },
    previousStateByKey: new Map(),
    cclRate: 1200,
  });
  assert.equal(firstRun[0].changedSinceLast, true);

  const prevState = new Map([
    [
      firstRun[0].alertKey,
      {
        alert_key: firstRun[0].alertKey,
        status_snapshot: firstRun[0].statusSnapshot,
        last_price_usd: firstRun[0].priceUsd,
      },
    ],
  ]);
  const secondRun = evaluateOpportunityTransitions({
    featuredWatchlist: [],
    valuations: [val],
    summary: emptySummary,
    livePricesByTicker: {
      MSFT: { price: 350, changePct: 0, updatedAt: "2026-03-01T00:00:00Z" },
    },
    previousStateByKey: prevState,
    cclRate: 1200,
  });
  assert.equal(secondRun[0].changedSinceLast, false);
});

test("8. Parser de ratios oficiales CEDEAR (BYMA PDF + Caja de Valores Excel) y detección de desvíos", () => {
  assert.deepEqual(parseCedearRatioString("60:1"), {
    value: 60,
    normalizedLabel: "60:1",
  });
  assert.deepEqual(parseCedearRatioString(" 20 : 1 "), {
    value: 20,
    normalizedLabel: "20:1",
  });
  assert.deepEqual(parseCedearRatioString("1:3"), {
    value: 0.3333,
    normalizedLabel: "1:3",
  });
  assert.equal(parseCedearRatioString("sin ratio"), null);
  assert.equal(parseCedearRatioString("0:1"), null);

  const bymaHtml = `
    <a href="https://cdn.prod.website-files.com/abc/674f_BYMA-COM-17710-Modificacion-de-unidad-minima-de-negociacion-CEDEAR.pdf">Com</a>
    <a href="https://cdn.prod.website-files.com/abc/6b0dd19e_BYMA-CEDEARs-2026_11_30.pdf">Listado</a>
  `;
  assert.equal(
    extractBymaCedearPdfUrl(bymaHtml),
    "https://cdn.prod.website-files.com/abc/6b0dd19e_BYMA-CEDEARs-2026_11_30.pdf"
  );

  const cvsaHtml = `<a href="/uploads/CEDEARS 22-12.xlsx">Descargar Excel</a>`;
  assert.equal(
    extractCvsaCedearXlsxUrl(cvsaHtml),
    "https://cajadevalores.com.ar/uploads/CEDEARS%2022-12.xlsx"
  );

  const pdfParsed = parseBymaPdfGroupedRows([
    [{ x: 342, s: "BYMA" }, { x: 401, s: "Cotiza" }],
    [{ x: 115, s: "SPDR S&P 500" }, { x: 347, s: "SPY" }, { x: 396, s: "NYSE Arca" }, { x: 473, s: "60:1" }],
    [{ x: 115, s: "Apple Inc." }, { x: 344, s: "AAPL" }, { x: 398, s: "NASDAQ" }, { x: 473, s: "20:1" }],
    [{ x: 115, s: "Ambev S.A." }, { x: 344, s: "ABEV" }, { x: 398, s: "NASDAQ" }, { x: 476, s: "1:3" }],
    [{ x: 344, s: "MSFT" }, { x: 398, s: "NASDAQ" }, { x: 473, s: "30:1" }],
  ]);
  assert.equal(pdfParsed.ratios.SPY, 60);
  assert.equal(pdfParsed.ratios.AAPL, 20);
  assert.equal(pdfParsed.ratios.ABEV, 0.3333);
  assert.equal(pdfParsed.rawLabels.ABEV, "1:3");
  assert.equal(pdfParsed.ratios.MSFT, 30);

  const xlsxParsed = parseCvsaXlsxRows([
    ["Tabla N°1:"],
    ["CEDEAR de ETF", "Símbolo BYMA", "Ticker en Mercado de Origen", "Ratio CEDEARs/valor subyacente"],
    ["SPDR S&P 500", "SPY", "SPY", "60:1"],
    ["INVESCO QQQ TRUST", "QQQ", "QQQ", "20:1"],
    ["ETF SPDR GOLD TRUST", "GLD", "GLD", "50:1"],
  ]);
  assert.equal(xlsxParsed.ratios.SPY, 60);
  assert.equal(xlsxParsed.ratios.QQQ, 20);
  assert.equal(xlsxParsed.ratios.GLD, 50);

  const mismatches = detectPortfolioRatioMismatches(
    [
      makeAsset({ id: "a-spy", ticker: "SPY", asset_class: "ETF", ratio_cedear: 20 }),
      makeAsset({ id: "a-aapl", ticker: "AAPL", asset_class: "CEDEAR", ratio_cedear: 20 }),
      makeAsset({ id: "a-al30", ticker: "AL30", asset_class: "BONO", ratio_cedear: null }),
      makeAsset({ id: "a-btc", ticker: "BTC", asset_class: "CRIPTO", ratio_cedear: null }),
    ],
    { SPY: 60, AAPL: 20, AL30: 1 },
    { SPY: "60:1", AAPL: "20:1" }
  );
  assert.equal(mismatches.length, 1);
  assert.equal(mismatches[0].ticker, "SPY");
  assert.equal(mismatches[0].currentRatio, 20);
  assert.equal(mismatches[0].officialRatio, 60);
  assert.equal(mismatches[0].officialLabel, "60:1");
});
