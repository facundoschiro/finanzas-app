import assert from "node:assert/strict";
import test from "node:test";
import { calculateCedearArbitrage } from "../src/lib/investments/arbitrage-engine";
import { computePersonalFinanceBridgeMetrics } from "../src/lib/investments/finance-bridge";
import { calculateRetirementProjection } from "../src/lib/investments/retirement-engine";
import type { Transaction, Workspace } from "../src/types/finance";

test("Arbitraje compra CEDEAR: conviene ARS cuando TC implícito < MEP", () => {
  // AAPL a $30.000 ARS y AAPLD a U$S 18,50 -> TC implícito = 1.621,62 vs MEP 1.700
  const res = calculateCedearArbitrage({
    ticker: "AAPL",
    tickerUsd: "AAPLD",
    assetClass: "CEDEAR",
    side: "COMPRA",
    quoteUnitDivisor: 1,
    ratioCedear: 20,
    priceArs: 30000,
    priceUsd: 18.5,
    bidArs: 29950,
    askArs: 30000,
    bidUsd: 18.4,
    askUsd: 18.5,
    volumeArs: 5000,
    volumeUsd: 300,
    mepRate: 1700,
    cclRate: 1740,
    usaPriceUsd: 365, // paridad = 18,25 -> CCL implícito vs USA = 1.643,84
    feePct: 0.7,
    includeMepConversionFee: false,
    inputMode: "MONTO_USD",
    amount: 1000,
  });

  assert.equal(res.valid, true);
  assert.equal(res.winner, "ARS");
  assert.ok(res.impliedFx < 1700);
  assert.ok(res.savingsPct > 4);
  assert.ok(res.savingsUsd > 40);
  assert.equal(res.usaParityUsd, 18.25);
  assert.equal(res.liquidityWarnings.length, 0);
});

test("Arbitraje compra CEDEAR: conviene especie D (USD) cuando TC implícito > MEP y alerta spread ancho", () => {
  // AAPL a $32.000 ARS y AAPLD a U$S 18,00 -> TC implícito = 1.777,78 vs MEP 1.650
  const res = calculateCedearArbitrage({
    ticker: "AAPL",
    tickerUsd: "AAPLD",
    assetClass: "CEDEAR",
    side: "COMPRA",
    quoteUnitDivisor: 1,
    ratioCedear: 20,
    priceArs: 32000,
    priceUsd: 18,
    bidUsd: 17.5,
    askUsd: 18, // spread ~2,78% -> alerta
    volumeUsd: 12, // bajo volumen -> alerta
    mepRate: 1650,
    cclRate: 1740,
    feePct: 0.7,
    includeMepConversionFee: false,
    inputMode: "CANTIDAD",
    amount: 50,
  });

  assert.equal(res.valid, true);
  assert.equal(res.winner, "USD");
  assert.ok(res.impliedFx > 1650);
  assert.ok(res.savingsPct > 6);
  assert.ok(res.liquidityWarnings.length >= 2);
});

test("Arbitraje venta CEDEAR: conviene ARS cuando TC implícito > MEP", () => {
  const res = calculateCedearArbitrage({
    ticker: "SPY",
    tickerUsd: "SPYD",
    assetClass: "ETF",
    side: "VENTA",
    quoteUnitDivisor: 1,
    ratioCedear: 20,
    priceArs: 22000,
    priceUsd: 12.5, // TC implícito = 1.760 vs MEP 1.660
    mepRate: 1660,
    cclRate: 1750,
    feePct: 0.7,
    includeMepConversionFee: false,
    inputMode: "CANTIDAD",
    amount: 100,
  });

  assert.equal(res.winner, "ARS");
  assert.ok(res.totalArsRouteUsd > res.totalUsdRouteUsd);
  assert.ok(res.savingsUsd > 50);
});

test("Arbitraje Bonos y ONs respeta divisor cada 100 VN en montos y nominales", () => {
  // AL30 a $84.000 c/100 VN y AL30D a U$S 50,00 c/100 VN -> TC implícito = 1.680 vs MEP 1.650
  // En compra conviene USD (AL30D)
  const res = calculateCedearArbitrage({
    ticker: "AL30",
    tickerUsd: "AL30D",
    assetClass: "BONO",
    side: "COMPRA",
    quoteUnitDivisor: 100,
    ratioCedear: null,
    priceArs: 84000,
    priceUsd: 50,
    mepRate: 1650,
    cclRate: 1740,
    feePct: 0,
    includeMepConversionFee: false,
    inputMode: "CANTIDAD",
    amount: 1000, // 1.000 VN = 10 bloques de 100 VN -> U$S 500 en especie D vs $840.000 / 1650 = U$S 509,09 en ARS
  });

  assert.equal(res.winner, "USD");
  assert.equal(res.quantity, 1000);
  assert.equal(res.totalUsdRouteUsd, 500);
  assert.ok(Math.abs(res.totalArsRouteUsd - 840000 / 1650) < 0.05);
  assert.ok(Math.abs(res.savingsUsd - (840000 / 1650 - 500)) < 0.05);
});

test("Arbitraje CEDEAR: paridad teórica con canje CCL/MEP, equivalencia EEUU y selector de moneda disponible", () => {
  // Caso exacto del Excel del asesor: MCD ratio 24, EEUU 283.35, CCL 1758.13, MEP 1657.23
  // Puntas: ARS 16720 vs USD 10.91 -> equivalencia EEUU: 228.24 (ARS) vs 246.81 (USD)
  const bothCurrencies = calculateCedearArbitrage({
    ticker: "MCD",
    tickerUsd: "MCDD",
    assetClass: "CEDEAR",
    side: "COMPRA",
    quoteUnitDivisor: 1,
    ratioCedear: 24,
    priceArs: 16720,
    priceUsd: 10.91,
    mepRate: 1657.23,
    cclRate: 1758.13,
    usaPriceUsd: 283.35,
    feePct: 0.6,
    includeMepConversionFee: false,
    fundingSource: "AMBAS",
    inputMode: "MONTO_USD",
    amount: 1000,
  });

  assert.equal(bothCurrencies.winner, "ARS");
  assert.equal(bothCurrencies.requiresCurrencyConversion, false);
  assert.ok(Math.abs((bothCurrencies.cclMepRatio ?? 0) - 1.0609) < 0.001);
  assert.ok(Math.abs((bothCurrencies.theoreticalArsPrice ?? 0) - 20756.94) < 1);
  assert.ok(Math.abs((bothCurrencies.theoreticalUsdPrice ?? 0) - 12.53) < 0.02);
  assert.ok(Math.abs((bothCurrencies.impliedUsaFromArs ?? 0) - 228.24) < 0.05);
  assert.ok(Math.abs((bothCurrencies.impliedUsaFromUsd ?? 0) - 246.81) < 0.05);

  // Si solo tenés U$S y la ventaja en ARS es chica (0,5%) < comisión conversión MEP (2*0,6% = 1,2%),
  // conviene comprar directo en USD sin cambiar moneda
  const smallEdgeOnlyUsd = calculateCedearArbitrage({
    ticker: "AAPL",
    tickerUsd: "AAPLD",
    assetClass: "CEDEAR",
    side: "COMPRA",
    quoteUnitDivisor: 1,
    ratioCedear: 20,
    priceArs: 16490,
    priceUsd: 10, // TC implícito 1649 vs MEP 1657 -> solo 0,48% más barato en ARS
    mepRate: 1657,
    cclRate: 1750,
    feePct: 0.6,
    includeMepConversionFee: false,
    fundingSource: "SOLO_USD",
    inputMode: "MONTO_USD",
    amount: 1000,
  });

  assert.equal(smallEdgeOnlyUsd.mepConversionFeePct, 1.2);
  assert.equal(smallEdgeOnlyUsd.winner, "USD");
  assert.equal(smallEdgeOnlyUsd.requiresCurrencyConversion, false);
});

test("Planilla de retiro: interés compuesto, objetivo FIRE (SWR 4%) y sensibilidad 3 escenarios", () => {
  const zeroRate = calculateRetirementProjection({
    capitalInicialUsd: 10000,
    aporteMensualUsd: 500,
    tasaRealAnualPct: 0,
    anios: 10,
    gastoMensualObjetivoUsd: 1000,
    swrPct: 4,
  });

  // 10.000 + 500 * 120 = 70.000 USD sin interés
  assert.equal(zeroRate.capitalFinalUsd, 70000);
  assert.equal(zeroRate.totalAportadoUsd, 70000);
  assert.equal(zeroRate.totalInteresUsd, 0);
  // Capital FIRE para U$S 1.000/mes al 4% = 12.000 / 0.04 = U$S 300.000
  assert.equal(zeroRate.capitalObjetivoUsd, 300000);

  const realGrowth = calculateRetirementProjection({
    capitalInicialUsd: 20000,
    aporteMensualUsd: 1000,
    tasaRealAnualPct: 7,
    anios: 20,
    gastoMensualObjetivoUsd: 1500, // FIRE = 450.000
    swrPct: 4,
  });

  assert.equal(realGrowth.capitalObjetivoUsd, 450000);
  assert.ok(realGrowth.capitalFinalUsd > 500000);
  assert.ok(realGrowth.totalInteresUsd > realGrowth.totalAportadoUsd);
  assert.ok(realGrowth.yearsToGoal !== null && realGrowth.yearsToGoal < 20);
  assert.equal(realGrowth.reachesGoalInHorizon, true);
  assert.equal(realGrowth.sensitivity.length, 3);
  assert.ok(
    realGrowth.sensitivity[0].capitalFinalUsd <
      realGrowth.sensitivity[1].capitalFinalUsd &&
      realGrowth.sensitivity[1].capitalFinalUsd <
        realGrowth.sensitivity[2].capitalFinalUsd
  );
});

test("Planilla de retiro: capitalización anual vs. mensual coincide con fórmulas exactas", () => {
  const annual = calculateRetirementProjection({
    capitalInicialUsd: 0,
    aporteMensualUsd: 750,
    tasaRealAnualPct: 7,
    anios: 35,
    gastoMensualObjetivoUsd: 2000,
    swrPct: 4,
    capitalizacion: "ANUAL",
  });

  const monthly = calculateRetirementProjection({
    capitalInicialUsd: 0,
    aporteMensualUsd: 750,
    tasaRealAnualPct: 7,
    anios: 35,
    gastoMensualObjetivoUsd: 2000,
    swrPct: 4,
    capitalizacion: "MENSUAL",
  });

  assert.equal(annual.totalAportadoUsd, 315000);
  assert.equal(monthly.totalAportadoUsd, 315000);
  // Anual: 9000 * ((1.07^35 - 1) / 0.07) = 1.244.131,90
  assert.ok(Math.abs(annual.capitalFinalUsd - 1244131.9) < 0.5);
  // Mensual TEA efectiva: ~1.283.560
  assert.ok(Math.abs(monthly.capitalFinalUsd - 1283560) < 5);
  assert.ok(monthly.capitalFinalUsd > annual.capitalFinalUsd);
});

test("Puente solo lectura Finanzas toma solo espacio PERSONAL y promedia meses activos", () => {
  const workspaces: Workspace[] = [
    {
      id: "ws-personal",
      nombre: "Mi Espacio Personal",
      tipo: "PERSONAL",
      moneda_principal: "ARS",
      tipo_dolar_referencia: "MEP",
      telegram_chat_id: null,
      invite_code: null,
      pct_ahorro: 20,
      pct_necesarios: 50,
      pct_evitables: 30,
      porcentaje_aporte_default: 100,
    },
    {
      id: "ws-shared",
      nombre: "Fondo Común",
      tipo: "SHARED",
      moneda_principal: "ARS",
      tipo_dolar_referencia: "MEP",
      telegram_chat_id: null,
      invite_code: null,
      pct_ahorro: 20,
      pct_necesarios: 55,
      pct_evitables: 25,
      porcentaje_aporte_default: 50,
    },
  ];

  const baseTx: Omit<Transaction, "id" | "workspace_id" | "tipo" | "monto" | "moneda" | "fecha"> = {
    created_by_user_id: "u1",
    paid_by_user_id: "u1",
    descripcion: "Movimiento",
    fx_rate_snapshot: 1000,
    es_fijo: false,
    es_necesario: true,
    category_id: null,
    metodo_pago: "TRANSFERENCIA",
    estado: "CONFIRMADO",
    origen_fondos: null,
    modo_reintegro: "NO_APLICA",
    estado_reintegro: "NO_APLICA",
    linked_transaction_id: null,
  };

  const transactions: Transaction[] = [
    // Mes 1 (2026-11): ingreso 2000 USD, gasto 1200 USD, ahorro 400 USD
    { ...baseTx, id: "t1", workspace_id: "ws-personal", tipo: "INGRESO", monto: 2000000, moneda: "ARS", fecha: "2026-11-05" },
    { ...baseTx, id: "t2", workspace_id: "ws-personal", tipo: "EGRESO", monto: 1200000, moneda: "ARS", fecha: "2026-11-10" },
    { ...baseTx, id: "t3", workspace_id: "ws-personal", tipo: "AHORRO", monto: 400, moneda: "USD", fecha: "2026-11-12" },
    // Mes 2 (2026-12): ingreso 2200 USD, gasto 1400 USD, ahorro 600 USD
    { ...baseTx, id: "t4", workspace_id: "ws-personal", tipo: "INGRESO", monto: 2200000, moneda: "ARS", fecha: "2026-12-05" },
    { ...baseTx, id: "t5", workspace_id: "ws-personal", tipo: "EGRESO", monto: 1400000, moneda: "ARS", fecha: "2026-12-10" },
    { ...baseTx, id: "t6", workspace_id: "ws-personal", tipo: "AHORRO", monto: 600, moneda: "USD", fecha: "2026-12-12" },
    // Movimiento en SHARED (DEBE SER IGNORADO)
    { ...baseTx, id: "t7", workspace_id: "ws-shared", tipo: "EGRESO", monto: 9000000, moneda: "ARS", fecha: "2026-12-15" },
  ];

  const metrics = computePersonalFinanceBridgeMetrics({
    workspaces,
    transactions,
    plans: [],
    installments: [],
    categories: [],
    currentFxRate: 1000,
    windowMonths: 6,
    referencePeriod: "2026-12",
  });

  assert.ok(metrics);
  assert.equal(metrics.monthsWithData, 2);
  assert.equal(metrics.avgMonthlyExpenseUsd, 1300);
  assert.equal(metrics.avgMonthlySavingsUsd, 500);
  assert.equal(metrics.avgMonthlyIncomeUsd, 2100);
});
