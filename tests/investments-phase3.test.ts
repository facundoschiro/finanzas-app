import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateAltmanZScore,
  calculateBankValuation,
  calculateEtfValuation,
  calculateOperativeValuation,
  calculatePiotroskiFScore,
  calculateQualityMoatScore,
  computeLiveValuationMetrics,
  deriveAutoOperativeInputs,
  getCountryDividendTaxInfo,
} from "../src/lib/investments/valuation-engine";
import type {
  CompanyFundamentalsSnapshot,
  SavedValuation,
} from "../src/types/investments";

test("DCF 2 etapas Operativa: benchmark MELI reproduce FV, MoS, CAGR, 3 escenarios y matriz 5x5", () => {
  const res = calculateOperativeValuation({
    ticker: "MELI",
    currentPrice: 1479.13,
    revenueTTM: 38.523e9,
    cashAndEquivalents: 7.398e9,
    totalDebt: 16.184e9,
    dilutedShares: 50.6968e6,
    sector: "Consumer Cyclical",
    isFintechOrBankHybrid: true,
    ignoreNetDebt: false,
    normalizedMargin: 0.13,
    growthStage1: 0.18,
    growthStage2: 0.1,
    wacc: 0.1035,
    terminalGrowth: 0.02,
    buybackRate: 0.01,
    exitPER: 20,
    targetMoS: 0.3,
  });

  assert.equal(res.valid, true);
  assert.equal(res.projections.length, 10);
  // Benchmark exacto calculado sobre MELI TTM $38.523B
  assert.ok(Math.abs(res.fairValuePerShare - 2777.88) < 1);
  assert.ok(res.marginOfSafety > 0.45);
  assert.equal(res.meetsTargetMoS, true);
  assert.ok(Math.abs(res.projectedCAGR - 0.185) < 0.01);
  assert.equal(res.scenarios.length, 3);
  assert.ok(
    res.scenarios[0].fairValuePerShare < res.scenarios[1].fairValuePerShare &&
      res.scenarios[1].fairValuePerShare < res.scenarios[2].fairValuePerShare
  );
  assert.equal(res.sensitivity.rows.length, 5);
  assert.equal(res.sensitivity.rows[0].length, 5);
  assert.equal(res.sensitivity.rows[2][2].isBase, true);
  assert.equal(res.sensitivity.rows[2][2].fairValuePerShare, res.fairValuePerShare);
  // Debe advertir híbrido Fintech
  assert.ok(res.warnings.some((w) => w.toLowerCase().includes("fintech")));

  // Toggle ignoreNetDebt debe subir el FV porque MELI tiene deuda > caja
  const resNoNetDebt = calculateOperativeValuation({
    ticker: "MELI",
    currentPrice: 1479.13,
    revenueTTM: 38.523e9,
    cashAndEquivalents: 7.398e9,
    totalDebt: 16.184e9,
    dilutedShares: 50.6968e6,
    isFintechOrBankHybrid: true,
    ignoreNetDebt: true,
    normalizedMargin: 0.13,
    growthStage1: 0.18,
    growthStage2: 0.1,
    wacc: 0.1035,
    terminalGrowth: 0.02,
    buybackRate: 0.01,
    exitPER: 20,
    targetMoS: 0.3,
  });
  assert.ok(resNoNetDebt.fairValuePerShare > res.fairValuePerShare);
});

test("DCF Operativa: guardrails fatales (wacc <= terminalGrowth) y warnings (descalce FX, dilución, sector Banco, VT > 75%)", () => {
  const invalid = calculateOperativeValuation({
    ticker: "TEST",
    currentPrice: 100,
    revenueTTM: 1e9,
    cashAndEquivalents: 1e8,
    totalDebt: 1e8,
    dilutedShares: 1e7,
    normalizedMargin: 0.1,
    growthStage1: 0.1,
    growthStage2: 0.05,
    wacc: 0.03,
    terminalGrowth: 0.03,
    buybackRate: 0,
    exitPER: 15,
    targetMoS: 0.2,
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error?.includes("WACC"));

  const withWarnings = calculateOperativeValuation({
    ticker: "BABA",
    currentPrice: 90,
    revenueTTM: 100e9,
    cashAndEquivalents: 10e9,
    totalDebt: 5e9,
    dilutedShares: 2.5e9,
    sector: "Banks - Regional",
    reportCurrency: "CNY",
    tradingCurrency: "USD",
    fxRateToTradingCurrency: 1, // sin convertir -> warning
    normalizedMargin: 0.15,
    growthStage1: 0.08,
    growthStage2: 0.05,
    wacc: 0.06,
    terminalGrowth: 0.04, // > 3.5% -> warning y VT > 75%
    buybackRate: -0.04, // dilución fuerte -> warning
    exitPER: 15,
    targetMoS: 0.2,
  });

  assert.equal(withWarnings.valid, true);
  assert.ok(withWarnings.warnings.some((w) => w.includes("Descalce de monedas")));
  assert.ok(withWarnings.warnings.some((w) => w.includes("75%")));
  assert.ok(withWarnings.warnings.some((w) => w.includes("tasa terminal")));
  assert.ok(withWarnings.warnings.some((w) => w.includes("Dilución")));
  assert.ok(withWarnings.warnings.some((w) => w.includes("Bancos")));
  assert.ok(withWarnings.projectedSharesYear10 > 2.5e9);
});

test("Perfil Bancos (Justified P/B = (ROE - g) / (Ke - g)) calcula Fair Value y escenarios", () => {
  // BVPS $100, ROE 15%, Ke 11%, g 3% -> Justified P/B = 0.12 / 0.08 = 1.50x -> FV = $150
  const bank = calculateBankValuation({
    ticker: "JPM",
    currentPrice: 120,
    bookValuePerShare: 100,
    sustainableRoe: 0.15,
    costOfEquity: 0.11,
    perpetualGrowth: 0.03,
    dividendYield: 0.025,
    targetMoS: 0.2,
  });

  assert.equal(bank.valid, true);
  assert.equal(bank.currentPB, 1.2);
  assert.equal(bank.justifiedPB, 1.5);
  assert.equal(bank.fairValuePerShare, 150);
  assert.equal(bank.marginOfSafety, 0.2);
  assert.equal(bank.meetsTargetMoS, true);
  assert.equal(bank.scenarios.length, 3);
  assert.ok(bank.scenarios[0].fairValuePerShare < bank.scenarios[2].fairValuePerShare);
});

test("Perfil ETF calcula earnings yield, Fair Value por P/E de referencia y fee drag", () => {
  const etf = calculateEtfValuation({
    ticker: "SPY",
    currentPrice: 600,
    currentPE: 24,
    referencePE: 20,
    dividendYield: 0.013,
    expectedEarningsGrowth: 0.075,
    expenseRatio: 0.0009,
    inflationUsd: 0.025,
    targetMoS: 0.1,
  });

  assert.equal(etf.valid, true);
  assert.equal(etf.fairValuePerShare, 500);
  assert.ok(etf.marginOfSafety < 0); // sobrevalorado respecto a P/E 20x
  assert.ok(etf.feeDrag20Y > etf.feeDrag10Y);
  assert.ok(etf.expectedNominalReturn > etf.expectedRealReturn);
});

test("Quality / Moat Score distingue empresa de alta calidad vs. alerta Trampa de Valor", () => {
  const baseSnap: CompanyFundamentalsSnapshot = {
    ticker: "MSFT",
    companyName: "Microsoft Corp.",
    exchange: "NASDAQ",
    sector: "Technology",
    industry: "Software",
    quoteType: "EQUITY",
    detectedProfile: "OPERATIVA",
    isFintechOrBankHybrid: false,
    tradingCurrency: "USD",
    reportCurrency: "USD",
    fxRateToTradingCurrency: 1,
    fxConverted: false,
    currentPrice: 400,
    dayChangePct: 0.5,
    fiftyTwoWeekLow: 350,
    fiftyTwoWeekHigh: 460,
    sparkline1Y: [360, 380, 400],
    marketCap: 3e12,
    enterpriseValue: 3e12,
    revenueTTM: 250e9,
    ebitdaTTM: 130e9,
    operatingCashFlowTTM: 120e9,
    freeCashFlowTTM: 80e9,
    cashAndEquivalents: 80e9,
    totalDebt: 50e9,
    dilutedShares: 7.45e9,
    bookValuePerShare: 36,
    priceToBook: 11,
    trailingPE: 32,
    forwardPE: 27,
    trailingEps: 12.5,
    forwardEps: 14.8,
    beta: 0.9,
    roe: 0.35,
    roa: 0.18,
    roic: 0.28,
    operatingMargin: 0.44,
    profitMargin: 0.36,
    revenueGrowthYoY: 0.15,
    earningsGrowthYoY: 0.16,
    historicalRevenueCAGR: 0.14,
    historicalBuybackRate: 0.012,
    dividendYield: 0.008,
    payoutRatio: 0.25,
    currentRatio: 1.4,
    expenseRatio: null,
    targetMeanPriceWallStreet: 480,
    history: [],
    sources: ["YAHOO"],
    fetchedAt: new Date().toISOString(),
  };

  const highQuality = calculateQualityMoatScore(baseSnap, "OPERATIVA");
  assert.equal(highQuality.label, "ALTA");
  assert.ok(highQuality.score >= 85);
  assert.equal(highQuality.isValueTrapRisk, false);
  assert.equal(highQuality.pillars.length, 4);

  const trapSnap: CompanyFundamentalsSnapshot = {
    ...baseSnap,
    ticker: "TRAP",
    revenueGrowthYoY: -0.14,
    historicalRevenueCAGR: -0.06,
    trailingEps: -2.4,
    profitMargin: -0.08,
    operatingMargin: -0.02,
    roic: -0.05,
    roe: -0.12,
    cashAndEquivalents: 5e8,
    totalDebt: 10e9,
    ebitdaTTM: 1e9,
    operatingCashFlowTTM: -3e8,
    historicalBuybackRate: -0.07,
    dividendYield: 0,
  };

  const trap = calculateQualityMoatScore(trapSnap, "OPERATIVA");
  assert.equal(trap.label, "TRAMPA");
  assert.equal(trap.isValueTrapRisk, true);
  assert.ok(trap.score < 35);
  assert.ok(trap.redFlags.length >= 3);
});

test("Piotroski F-Score (0-9) y Altman Z-Score evalúan fortaleza y omiten perfiles incompatibles", () => {
  const healthySnap: CompanyFundamentalsSnapshot = {
    ticker: "ACME",
    companyName: "Acme Quality Inc.",
    exchange: "NASDAQ",
    country: "United Kingdom",
    sector: "Industrials",
    industry: "Specialty Industrial",
    quoteType: "EQUITY",
    detectedProfile: "OPERATIVA",
    isFintechOrBankHybrid: false,
    tradingCurrency: "USD",
    reportCurrency: "USD",
    fxRateToTradingCurrency: 1,
    fxConverted: false,
    currentPrice: 100,
    dayChangePct: 0.4,
    fiftyTwoWeekLow: 80,
    fiftyTwoWeekHigh: 115,
    sparkline1Y: [85, 95, 100],
    marketCap: 20e9,
    enterpriseValue: 19e9,
    revenueTTM: 8e9,
    ebitdaTTM: 2.2e9,
    operatingCashFlowTTM: 1.9e9,
    freeCashFlowTTM: 1.5e9,
    cashAndEquivalents: 3e9,
    totalDebt: 2e9,
    dilutedShares: 200e6,
    bookValuePerShare: 30,
    priceToBook: 3.3,
    trailingPE: 16,
    forwardPE: 14,
    trailingEps: 6.25,
    forwardEps: 7.1,
    beta: 0.9,
    roe: 0.22,
    roa: 0.14,
    roic: 0.2,
    grossMargin: 0.48,
    operatingMargin: 0.25,
    profitMargin: 0.18,
    revenueGrowthYoY: 0.1,
    earningsGrowthYoY: 0.12,
    historicalRevenueCAGR: 0.09,
    historicalBuybackRate: 0.02,
    dividendYield: 0.025,
    payoutRatio: 0.35,
    currentRatio: 2.1,
    expenseRatio: null,
    targetMeanPriceWallStreet: 120,
    history: [
      {
        year: "2024",
        revenue: 7.0e9,
        grossProfit: 3.15e9, // 45%
        operatingIncome: 1.5e9,
        interestExpense: 80e6,
        netIncome: 1.0e9,
        operatingCashFlow: 1.3e9,
        freeCashFlow: 1.0e9,
        dilutedShares: 204e6,
        totalAssets: 9.0e9, // ROA 11.1%, turnover 0.78x
        currentAssets: 3.4e9,
        currentLiabilities: 1.9e9, // CR 1.79x
        longTermDebt: 2.2e9, // lev 24.4%
        totalLiabilities: 4.1e9,
        retainedEarnings: 3.5e9,
        operatingMargin: 0.214,
        netMargin: 0.143,
      },
      {
        year: "2025",
        revenue: 8.0e9,
        grossProfit: 3.84e9, // 48% (up)
        operatingIncome: 2.0e9,
        interestExpense: 70e6,
        netIncome: 1.4e9,
        operatingCashFlow: 1.9e9, // > netIncome
        freeCashFlow: 1.5e9,
        dilutedShares: 200e6, // no dilution
        totalAssets: 9.5e9, // ROA 14.7% (up), turnover 0.84x (up)
        currentAssets: 4.2e9,
        currentLiabilities: 2.0e9, // CR 2.10x (up)
        longTermDebt: 1.9e9, // lev 20% (down)
        totalLiabilities: 3.9e9,
        retainedEarnings: 4.4e9,
        operatingMargin: 0.25,
        netMargin: 0.175,
      },
    ],
    sources: ["YAHOO", "SEC_EDGAR"],
    fetchedAt: new Date().toISOString(),
  };

  const pio = calculatePiotroskiFScore(healthySnap, "OPERATIVA");
  assert.ok(pio);
  assert.equal(pio.evaluatedCount, 9);
  assert.equal(pio.score, 9);
  assert.equal(pio.label, "FUERTE");
  assert.equal(calculatePiotroskiFScore(healthySnap, "ETF"), null);

  const altman = calculateAltmanZScore(healthySnap, "OPERATIVA");
  assert.ok(altman);
  assert.equal(altman.zone, "SEGURA");
  assert.ok(altman.score > 2.99);
  // Bancos, ETFs e híbridos Fintech no deben mostrar Altman Z
  assert.equal(calculateAltmanZScore(healthySnap, "BANCO"), null);
  assert.equal(calculateAltmanZScore(healthySnap, "ETF"), null);
  assert.equal(
    calculateAltmanZScore({ ...healthySnap, isFintechOrBankHybrid: true }, "OPERATIVA"),
    null
  );
});

test("País / Withholding Tax detecta UK 0% vs EE.UU. 30% y Radar Live recalcula MoS correctamente", () => {
  const uk = getCountryDividendTaxInfo("United Kingdom");
  assert.ok(uk);
  assert.equal(uk.code, "UK");
  assert.equal(uk.withholdingPct, 0);
  assert.equal(uk.noUsWithholding, true);

  const us = getCountryDividendTaxInfo("United States");
  assert.ok(us);
  assert.equal(us.code, "US");
  assert.equal(us.withholdingPct, 30);
  assert.equal(us.noUsWithholding, false);

  const saved: SavedValuation = {
    id: "val-1",
    ticker: "UL",
    ticker_cedear: "UL",
    nombre: "Unilever PLC",
    valuation_profile: "OPERATIVA",
    ratio_cedear: 3,
    sector: "Consumer Defensive",
    pais: "United Kingdom",
    moneda_analisis: "USD",
    precio_actual_usd: 60, // snapshot viejo
    fair_value_usd: 80,
    fair_value_conservador_usd: 70,
    fair_value_optimista_usd: 92,
    fair_value_referencia_usd: 75,
    referencia_fuente: "Morningstar",
    estado_tesis: "COMPRAR",
    conviccion: "ALTA",
    moat_manual: "AMPLIO",
    es_favorito: true,
    margen_seguridad_pct: 25,
    upside_pct: 33.33,
    cagr_proyectado_pct: 12.5,
    quality_score: 82,
    quality_label: "ALTA",
    inputs_json: { targetMoS: 0.2 },
    fundamentals_snapshot_json: {},
    notas: null,
    valuated_at: new Date().toISOString(),
  };

  // Precio cae a $56 -> MoS sube a (80-56)/80 = 30%, drift = -6.67%
  const live = computeLiveValuationMetrics(saved, {
    price: 56,
    changePct: -1.2,
    updatedAt: new Date().toISOString(),
  });
  assert.equal(live.isLivePrice, true);
  assert.equal(live.effectivePriceUsd, 56);
  assert.equal(live.liveMarginOfSafetyPct, 30);
  assert.equal(live.meetsTargetMoS, true);
  assert.equal(live.valuationStatus, "INFRAVALORADA");
  assert.ok(live.priceDriftPct !== null && live.priceDriftPct < -6);
  assert.ok(live.refMarginOfSafetyPct !== null && Math.abs(live.refMarginOfSafetyPct - 25.33) < 0.1);

  // Sin precio live -> fallback al snapshot
  const fallback = computeLiveValuationMetrics(saved, null);
  assert.equal(fallback.isLivePrice, false);
  assert.equal(fallback.effectivePriceUsd, 60);
  assert.equal(fallback.liveMarginOfSafetyPct, 25);
});

test("Modo Auto calibra correctamente empresas en expansión de margen y CapEx fuerte (regresión AMZN)", () => {
  const amznLike: CompanyFundamentalsSnapshot = {
    ticker: "AMZN",
    companyName: "Amazon.com, Inc.",
    exchange: "NASDAQ",
    country: "United States",
    sector: "Consumer Cyclical",
    industry: "Internet Retail",
    quoteType: "EQUITY",
    detectedProfile: "OPERATIVA",
    isFintechOrBankHybrid: false,
    tradingCurrency: "USD",
    reportCurrency: "USD",
    fxRateToTradingCurrency: 1,
    fxConverted: false,
    currentPrice: 252.39,
    dayChangePct: 0.5,
    fiftyTwoWeekLow: 170,
    fiftyTwoWeekHigh: 260,
    sparkline1Y: [190, 220, 252],
    marketCap: 2.729e12,
    enterpriseValue: 2.92e12,
    revenueTTM: 797.455e9,
    ebitdaTTM: 183e9,
    operatingCashFlowTTM: 145e9,
    freeCashFlowTTM: -34.7e9, // boom de CapEx IA
    cashAndEquivalents: 114.226e9,
    totalDebt: 304.841e9,
    dilutedShares: 10.813e9,
    bookValuePerShare: 30,
    priceToBook: 8.4,
    trailingPE: 30,
    forwardPE: 26,
    trailingEps: 8.4,
    forwardEps: 9.7,
    beta: 1.46,
    roe: 0.24,
    roa: 0.1,
    roic: 0.17,
    operatingMargin: 0.1309,
    profitMargin: 0.169,
    revenueGrowthYoY: 0.121,
    forwardRevenueGrowth: 0.1575,
    earningsGrowthYoY: 0.2,
    historicalRevenueCAGR: 0.1114,
    historicalBuybackRate: -0.0127,
    dividendYield: 0,
    payoutRatio: 0,
    currentRatio: 1.1,
    expenseRatio: null,
    targetMeanPriceWallStreet: 326.6,
    history: [
      { year: "2021", revenue: 469.8e9, operatingIncome: 24.9e9, netIncome: 33.4e9, operatingCashFlow: 46.3e9, freeCashFlow: -14.7e9, dilutedShares: 10.3e9, operatingMargin: 0.053, netMargin: 0.071 },
      { year: "2022", revenue: 514.0e9, operatingIncome: 12.2e9, netIncome: -2.7e9, operatingCashFlow: 46.8e9, freeCashFlow: -16.9e9, dilutedShares: 10.2e9, operatingMargin: 0.0238, netMargin: -0.0053 },
      { year: "2023", revenue: 574.8e9, operatingIncome: 36.9e9, netIncome: 30.4e9, operatingCashFlow: 84.9e9, freeCashFlow: 32.2e9, dilutedShares: 10.5e9, operatingMargin: 0.0641, netMargin: 0.0529 },
      { year: "2024", revenue: 638.0e9, operatingIncome: 68.6e9, netIncome: 59.2e9, operatingCashFlow: 115.9e9, freeCashFlow: 32.9e9, dilutedShares: 10.7e9, operatingMargin: 0.1075, netMargin: 0.0929 },
      { year: "2025", revenue: 716.9e9, operatingIncome: 80.0e9, netIncome: 77.6e9, operatingCashFlow: 139.5e9, freeCashFlow: 7.7e9, dilutedShares: 10.8e9, operatingMargin: 0.1116, netMargin: 0.1083 },
    ],
    sources: ["YAHOO", "SEC_EDGAR"],
    fetchedAt: new Date().toISOString(),
  };

  const auto = deriveAutoOperativeInputs(amznLike);
  assert.ok(auto.normalizedMargin >= 0.095, `margen esperado >= 9.5%, recibido ${auto.normalizedMargin}`);
  assert.ok(auto.growthStage1 >= 0.10, `g1 esperado >= 10%, recibido ${auto.growthStage1}`);
  assert.ok(auto.growthStage2 <= auto.growthStage1);
  assert.ok(auto.wacc <= 0.10, `wacc esperado <= 10%, recibido ${auto.wacc}`);

  const res = calculateOperativeValuation(auto);
  assert.equal(res.valid, true);
  assert.ok(
    res.fairValuePerShare >= 150 && res.fairValuePerShare <= 220,
    `FV AMZN esperado en rango realista [150, 220], recibido ${res.fairValuePerShare}`
  );
});
