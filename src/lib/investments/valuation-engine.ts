import type {
  AltmanZAssessment,
  BankScenarioSummary,
  BankValuationInputs,
  BankValuationResult,
  CompanyFundamentalsSnapshot,
  CountryDividendTaxInfo,
  EtfValuationInputs,
  EtfValuationResult,
  FairValueProfile,
  LiveTickerPrice,
  LiveValuationMetrics,
  OperativeScenarioSummary,
  OperativeValuationInputs,
  OperativeValuationResult,
  PiotroskiAssessment,
  PiotroskiCriterion,
  QualityLabel,
  QualityMoatAssessment,
  QualityPillar,
  QualityPillarStatus,
  SavedValuation,
  SensitivityMatrixCell,
  YearlyProjection,
} from "@/types/investments";

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round(n: number, decimals = 4): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function median(values: number[]): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) return null;
  const mid = Math.floor(clean.length / 2);
  return clean.length % 2 === 0
    ? (clean[mid - 1] + clean[mid]) / 2
    : clean[mid];
}

function isIncompatibleDcfSector(
  sector?: string | null,
  industry?: string | null
): { incompatible: boolean; label: string | null } {
  const text = `${sector ?? ""} ${industry ?? ""}`.toLowerCase();
  if (!text.trim()) return { incompatible: false, label: null };
  if (/\bbank|banking|banc/i.test(text)) {
    return { incompatible: true, label: "Bancos / Financiero" };
  }
  if (/\binsurance|asegurador/i.test(text)) {
    return { incompatible: true, label: "Aseguradoras" };
  }
  if (/\breit\b|real estate investment trust/i.test(text)) {
    return { incompatible: true, label: "REITs" };
  }
  return { incompatible: false, label: null };
}

interface CoreDcfOutput {
  valid: boolean;
  error: string | null;
  fairValuePerShare: number;
  enterpriseValue: number;
  equityValue: number;
  sumPV: number;
  terminalValue: number;
  pvTerminalValue: number;
  terminalValueWeight: number;
  marginOfSafety: number;
  upsidePotential: number;
  projectedRevenueYear10: number;
  projectedNetIncomeYear10: number;
  projectedSharesYear10: number;
  projectedEpsYear10: number;
  projectedPriceYear10: number;
  projectedCAGR: number;
  projections: YearlyProjection[];
}

function runCoreOperativeDcf(params: {
  currentPrice: number;
  revenueTTM: number;
  cashAndEquivalents: number;
  totalDebt: number;
  dilutedShares: number;
  ignoreNetDebt: boolean;
  normalizedMargin: number;
  normalizedNetMargin: number;
  growthStage1: number;
  growthStage2: number;
  wacc: number;
  terminalGrowth: number;
  buybackRate: number;
  exitPER: number;
}): CoreDcfOutput {
  const emptyFail = (error: string): CoreDcfOutput => ({
    valid: false,
    error,
    fairValuePerShare: 0,
    enterpriseValue: 0,
    equityValue: 0,
    sumPV: 0,
    terminalValue: 0,
    pvTerminalValue: 0,
    terminalValueWeight: 0,
    marginOfSafety: 0,
    upsidePotential: 0,
    projectedRevenueYear10: 0,
    projectedNetIncomeYear10: 0,
    projectedSharesYear10: 0,
    projectedEpsYear10: 0,
    projectedPriceYear10: 0,
    projectedCAGR: 0,
    projections: [],
  });

  if (!Number.isFinite(params.currentPrice) || params.currentPrice <= 0) {
    return emptyFail("El precio actual debe ser mayor a 0.");
  }
  if (!Number.isFinite(params.revenueTTM) || params.revenueTTM <= 0) {
    return emptyFail("Los ingresos TTM deben ser mayores a 0.");
  }
  if (!Number.isFinite(params.dilutedShares) || params.dilutedShares <= 0) {
    return emptyFail("Las acciones diluidas deben ser mayores a 0.");
  }
  if (!Number.isFinite(params.normalizedMargin) || params.normalizedMargin <= 0) {
    return emptyFail(
      "El margen normalizado debe ser mayor a 0% para proyectar flujos positivos."
    );
  }
  if (!Number.isFinite(params.wacc) || !Number.isFinite(params.terminalGrowth)) {
    return emptyFail("Ingresá un WACC y una tasa terminal válidos.");
  }
  if (params.wacc <= params.terminalGrowth) {
    return emptyFail(
      "El WACC debe ser estrictamente mayor a la tasa de crecimiento terminal (Gordon Growth)."
    );
  }
  if (!Number.isFinite(params.buybackRate) || params.buybackRate >= 1) {
    return emptyFail("La tasa de recompra anual no puede ser igual o mayor al 100%.");
  }
  if (!Number.isFinite(params.exitPER) || params.exitPER <= 0) {
    return emptyFail("El PER de salida debe ser mayor a 0.");
  }

  let rev = params.revenueTTM;
  let fcf = params.revenueTTM * params.normalizedMargin;
  let sumPV = 0;
  const projections: YearlyProjection[] = [];

  for (let t = 1; t <= 10; t++) {
    const g = t <= 5 ? params.growthStage1 : params.growthStage2;
    rev = rev * (1 + g);
    fcf = fcf * (1 + g);
    const pv = fcf / Math.pow(1 + params.wacc, t);
    sumPV += pv;
    projections.push({
      year: t,
      revenue: round(rev, 2),
      fcf: round(fcf, 2),
      presentValue: round(pv, 2),
    });
  }

  const terminalValue =
    (fcf * (1 + params.terminalGrowth)) / (params.wacc - params.terminalGrowth);
  const pvTerminalValue = terminalValue / Math.pow(1 + params.wacc, 10);
  const enterpriseValue = sumPV + pvTerminalValue;
  const terminalValueWeight =
    enterpriseValue > 0 ? pvTerminalValue / enterpriseValue : 0;

  const equityValue = params.ignoreNetDebt
    ? enterpriseValue
    : enterpriseValue + params.cashAndEquivalents - params.totalDebt;

  const fairValuePerShare = equityValue / params.dilutedShares;
  const marginOfSafety =
    fairValuePerShare > 0
      ? (fairValuePerShare - params.currentPrice) / fairValuePerShare
      : -1;
  const upsidePotential =
    (fairValuePerShare - params.currentPrice) / params.currentPrice;

  // Modelo complementario: Retorno Total Proyectado a 10 años (PER de salida + Recompras)
  const projectedRevenueYear10 =
    params.revenueTTM *
    Math.pow(1 + params.growthStage1, 5) *
    Math.pow(1 + params.growthStage2, 5);
  const projectedNetIncomeYear10 =
    projectedRevenueYear10 * params.normalizedNetMargin;
  const projectedSharesYear10 =
    params.dilutedShares * Math.pow(1 - params.buybackRate, 10);
  const projectedEpsYear10 =
    projectedSharesYear10 > 0
      ? projectedNetIncomeYear10 / projectedSharesYear10
      : 0;
  const projectedPriceYear10 = Math.max(0, projectedEpsYear10 * params.exitPER);
  const projectedCAGR =
    projectedPriceYear10 > 0
      ? Math.pow(projectedPriceYear10 / params.currentPrice, 1 / 10) - 1
      : -1;

  return {
    valid: true,
    error: null,
    fairValuePerShare: round(fairValuePerShare, 2),
    enterpriseValue: round(enterpriseValue, 2),
    equityValue: round(equityValue, 2),
    sumPV: round(sumPV, 2),
    terminalValue: round(terminalValue, 2),
    pvTerminalValue: round(pvTerminalValue, 2),
    terminalValueWeight: round(terminalValueWeight, 4),
    marginOfSafety: round(marginOfSafety, 4),
    upsidePotential: round(upsidePotential, 4),
    projectedRevenueYear10: round(projectedRevenueYear10, 2),
    projectedNetIncomeYear10: round(projectedNetIncomeYear10, 2),
    projectedSharesYear10: round(projectedSharesYear10, 2),
    projectedEpsYear10: round(projectedEpsYear10, 2),
    projectedPriceYear10: round(projectedPriceYear10, 2),
    projectedCAGR: round(projectedCAGR, 4),
    projections,
  };
}

/**
 * Motor principal para Empresas Operativas (100% alineado a fair_value_valuation_spec.md):
 * - Normalización FX obligatoria si reportCurrency !== tradingCurrency
 * - DCF en 2 etapas (años 1-5 y 6-10) con margen normalizado sobre ingresos TTM
 * - Modelo complementario de Retorno Compuesto a 10 años (PER de salida + Recompras)
 * - 3 Escenarios automáticos + Matriz de Sensibilidad 5×5 + Guardrails
 */
export function calculateOperativeValuation(
  inputs: OperativeValuationInputs
): OperativeValuationResult {
  const warnings: string[] = [];

  // Paso 1: Normalización FX
  const reportCurrency = (inputs.reportCurrency || "USD").toUpperCase();
  const tradingCurrency = (inputs.tradingCurrency || "USD").toUpperCase();
  const fxFactor =
    reportCurrency !== tradingCurrency &&
    inputs.fxRateToTradingCurrency &&
    inputs.fxRateToTradingCurrency > 0
      ? inputs.fxRateToTradingCurrency
      : 1;

  if (reportCurrency !== tradingCurrency && fxFactor === 1) {
    warnings.push(
      `Descalce de monedas detectado: el balance está en ${reportCurrency} y la acción cotiza en ${tradingCurrency}. Verificá la conversión FX antes de decidir.`
    );
  }

  const revenueTTM = inputs.revenueTTM * fxFactor;
  const cashAndEquivalents = Math.max(0, inputs.cashAndEquivalents) * fxFactor;
  const totalDebt = Math.max(0, inputs.totalDebt) * fxFactor;
  const ignoreNetDebt = Boolean(inputs.ignoreNetDebt);
  const normalizedNetMargin =
    inputs.normalizedNetMargin !== undefined && inputs.normalizedNetMargin > 0
      ? inputs.normalizedNetMargin
      : inputs.normalizedMargin;

  // Sector incompatible / Fintech warnings
  const sectorCheck = isIncompatibleDcfSector(inputs.sector, inputs.industry);
  if (sectorCheck.incompatible) {
    warnings.push(
      `Sector ${sectorCheck.label}: el DCF tradicional por WACC puede distorsionar la valuación. Considerá cambiar al perfil «Banco / Financiera» (P/B + ROE).`
    );
  }
  if (inputs.isFintechOrBankHybrid) {
    warnings.push(
      ignoreNetDebt
        ? "Modo Híbrido Fintech activo: se omitió caja/deuda neta para evitar distorsiones por saldos de clientes o cartera de créditos."
        : "Empresa híbrida con negocio Fintech/Crédito: el efectivo puede incluir saldos de clientes y la deuda fondear cartera crediticia. Probá el toggle «Ignorar caja/deuda neta» para comparar."
    );
  }

  const base = runCoreOperativeDcf({
    currentPrice: inputs.currentPrice,
    revenueTTM,
    cashAndEquivalents,
    totalDebt,
    dilutedShares: inputs.dilutedShares,
    ignoreNetDebt,
    normalizedMargin: inputs.normalizedMargin,
    normalizedNetMargin,
    growthStage1: inputs.growthStage1,
    growthStage2: inputs.growthStage2,
    wacc: inputs.wacc,
    terminalGrowth: inputs.terminalGrowth,
    buybackRate: inputs.buybackRate,
    exitPER: inputs.exitPER,
  });

  if (!base.valid) {
    return {
      valid: false,
      error: base.error,
      fairValuePerShare: 0,
      overvaluedThreshold: 0,
      enterpriseValue: 0,
      equityValue: 0,
      sumPV: 0,
      terminalValue: 0,
      pvTerminalValue: 0,
      terminalValueWeight: 0,
      marginOfSafety: 0,
      upsidePotential: 0,
      meetsTargetMoS: false,
      projectedRevenueYear10: 0,
      projectedNetIncomeYear10: 0,
      projectedSharesYear10: 0,
      projectedEpsYear10: 0,
      projectedPriceYear10: 0,
      projectedCAGR: 0,
      projections: [],
      scenarios: [],
      sensitivity: { waccValues: [], growthValues: [], rows: [] },
      warnings,
    };
  }

  if (base.terminalValueWeight > 0.75) {
    warnings.push(
      `Más del 75% de la valoración (${(base.terminalValueWeight * 100).toFixed(0)}%) depende del Valor Terminal perpetuo. Revisá WACC y tasa terminal con cautela.`
    );
  }
  if (inputs.terminalGrowth > 0.035) {
    warnings.push(
      `La tasa terminal (${(inputs.terminalGrowth * 100).toFixed(1)}%) supera el crecimiento nominal histórico de largo plazo (~3,5%).`
    );
  }
  if (inputs.buybackRate < -0.02) {
    warnings.push(
      `Dilución proyectada de ${Math.abs(inputs.buybackRate * 100).toFixed(1)}% anual: emitir acciones reduce el EPS futuro y el retorno por acción.`
    );
  }
  if (base.equityValue <= 0) {
    warnings.push(
      "La deuda neta supera el Enterprise Value estimado: el valor del patrimonio da negativo bajo estos supuestos."
    );
  }

  // Paso 5a: 3 Escenarios automáticos (Conservador, Base, Optimista)
  const scenarioSpecs: Array<{
    label: OperativeScenarioSummary["label"];
    dGrowth1: number;
    dWacc: number;
    dMargin: number;
  }> = [
    { label: "Conservador", dGrowth1: -0.03, dWacc: 0.01, dMargin: -0.015 },
    { label: "Base", dGrowth1: 0, dWacc: 0, dMargin: 0 },
    { label: "Optimista", dGrowth1: 0.02, dWacc: -0.01, dMargin: 0.015 },
  ];

  const scenarios: OperativeScenarioSummary[] = scenarioSpecs.map((spec) => {
    if (spec.label === "Base") {
      return {
        label: "Base",
        growthStage1: round(inputs.growthStage1, 4),
        wacc: round(inputs.wacc, 4),
        normalizedMargin: round(inputs.normalizedMargin, 4),
        fairValuePerShare: base.fairValuePerShare,
        marginOfSafety: base.marginOfSafety,
        upsidePotential: base.upsidePotential,
        projectedCAGR: base.projectedCAGR,
        valid: true,
      };
    }

    const g1 = Math.max(-0.05, inputs.growthStage1 + spec.dGrowth1);
    const w = Math.max(inputs.terminalGrowth + 0.005, inputs.wacc + spec.dWacc);
    const m = Math.max(0.01, inputs.normalizedMargin + spec.dMargin);
    const netM = Math.max(0.01, normalizedNetMargin + spec.dMargin);

    const run = runCoreOperativeDcf({
      currentPrice: inputs.currentPrice,
      revenueTTM,
      cashAndEquivalents,
      totalDebt,
      dilutedShares: inputs.dilutedShares,
      ignoreNetDebt,
      normalizedMargin: m,
      normalizedNetMargin: netM,
      growthStage1: g1,
      growthStage2: inputs.growthStage2,
      wacc: w,
      terminalGrowth: inputs.terminalGrowth,
      buybackRate: inputs.buybackRate,
      exitPER: inputs.exitPER,
    });

    return {
      label: spec.label,
      growthStage1: round(g1, 4),
      wacc: round(w, 4),
      normalizedMargin: round(m, 4),
      fairValuePerShare: run.valid ? run.fairValuePerShare : 0,
      marginOfSafety: run.valid ? run.marginOfSafety : -1,
      upsidePotential: run.valid ? run.upsidePotential : -1,
      projectedCAGR: run.valid ? run.projectedCAGR : -1,
      valid: run.valid,
    };
  });

  // Paso 5b: Matriz de Sensibilidad 5×5 (WACC ±0.5%/±1% vs growthStage1 ±2%/±4%)
  const waccOffsets = [-0.01, -0.005, 0, 0.005, 0.01];
  const growthOffsets = [-0.04, -0.02, 0, 0.02, 0.04];
  const waccValues = waccOffsets.map((d) => round(Math.max(0.01, inputs.wacc + d), 4));
  const growthValues = growthOffsets.map((d) => round(inputs.growthStage1 + d, 4));

  const rows: SensitivityMatrixCell[][] = waccValues.map((w, rIdx) =>
    growthValues.map((g1, cIdx) => {
      const isBase = rIdx === 2 && cIdx === 2;
      if (isBase) {
        return {
          wacc: w,
          growthStage1: g1,
          fairValuePerShare: base.fairValuePerShare,
          marginOfSafety: base.marginOfSafety,
          isBase: true,
        };
      }
      if (w <= inputs.terminalGrowth) {
        return {
          wacc: w,
          growthStage1: g1,
          fairValuePerShare: null,
          marginOfSafety: null,
          isBase: false,
        };
      }
      const cellRun = runCoreOperativeDcf({
        currentPrice: inputs.currentPrice,
        revenueTTM,
        cashAndEquivalents,
        totalDebt,
        dilutedShares: inputs.dilutedShares,
        ignoreNetDebt,
        normalizedMargin: inputs.normalizedMargin,
        normalizedNetMargin,
        growthStage1: g1,
        growthStage2: inputs.growthStage2,
        wacc: w,
        terminalGrowth: inputs.terminalGrowth,
        buybackRate: inputs.buybackRate,
        exitPER: inputs.exitPER,
      });
      return {
        wacc: w,
        growthStage1: g1,
        fairValuePerShare: cellRun.valid ? cellRun.fairValuePerShare : null,
        marginOfSafety: cellRun.valid ? cellRun.marginOfSafety : null,
        isBase: false,
      };
    })
  );

  return {
    valid: true,
    error: null,
    fairValuePerShare: base.fairValuePerShare,
    overvaluedThreshold: round(Math.max(0, base.fairValuePerShare * 1.25), 2),
    enterpriseValue: base.enterpriseValue,
    equityValue: base.equityValue,
    sumPV: base.sumPV,
    terminalValue: base.terminalValue,
    pvTerminalValue: base.pvTerminalValue,
    terminalValueWeight: base.terminalValueWeight,
    marginOfSafety: base.marginOfSafety,
    upsidePotential: base.upsidePotential,
    meetsTargetMoS: base.marginOfSafety >= inputs.targetMoS,
    projectedRevenueYear10: base.projectedRevenueYear10,
    projectedNetIncomeYear10: base.projectedNetIncomeYear10,
    projectedSharesYear10: base.projectedSharesYear10,
    projectedEpsYear10: base.projectedEpsYear10,
    projectedPriceYear10: base.projectedPriceYear10,
    projectedCAGR: base.projectedCAGR,
    projections: base.projections,
    scenarios,
    sensitivity: {
      waccValues,
      growthValues,
      rows,
    },
    warnings,
  };
}

/**
 * Motor para Bancos y Financieras: Justified P/B = (ROE - g) / (Ke - g)
 */
export function calculateBankValuation(
  inputs: BankValuationInputs
): BankValuationResult {
  const warnings: string[] = [];
  const fail = (error: string): BankValuationResult => ({
    valid: false,
    error,
    currentPB: 0,
    justifiedPB: 0,
    fairValuePerShare: 0,
    overvaluedThreshold: 0,
    marginOfSafety: 0,
    upsidePotential: 0,
    meetsTargetMoS: false,
    expectedAnnualReturn: 0,
    scenarios: [],
    warnings,
  });

  if (!Number.isFinite(inputs.currentPrice) || inputs.currentPrice <= 0) {
    return fail("El precio actual debe ser mayor a 0.");
  }
  if (!Number.isFinite(inputs.bookValuePerShare) || inputs.bookValuePerShare <= 0) {
    return fail("El Valor Libros por acción (Book Value) debe ser mayor a 0.");
  }
  if (!Number.isFinite(inputs.sustainableRoe) || inputs.sustainableRoe <= 0) {
    return fail("El ROE sostenible debe ser mayor a 0%.");
  }
  if (inputs.costOfEquity <= inputs.perpetualGrowth) {
    return fail(
      "El costo de capital (Ke) debe ser mayor que el crecimiento perpetuo (g)."
    );
  }

  const currentPB = inputs.currentPrice / inputs.bookValuePerShare;
  const justifiedPB = Math.max(
    0.2,
    (inputs.sustainableRoe - inputs.perpetualGrowth) /
      (inputs.costOfEquity - inputs.perpetualGrowth)
  );
  const fairValuePerShare = inputs.bookValuePerShare * justifiedPB;
  const marginOfSafety =
    fairValuePerShare > 0
      ? (fairValuePerShare - inputs.currentPrice) / fairValuePerShare
      : -1;
  const upsidePotential =
    (fairValuePerShare - inputs.currentPrice) / inputs.currentPrice;

  // Retorno anual estimado a 5 años: crecimiento implícito + convergencia P/B + dividendo
  const pbConvergenceAnnual =
    currentPB > 0 ? Math.pow(justifiedPB / currentPB, 1 / 5) - 1 : 0;
  const retainedGrowth = Math.max(
    0,
    inputs.sustainableRoe - Math.max(0, inputs.dividendYield) * currentPB
  );
  const expectedAnnualReturn =
    Math.min(retainedGrowth, inputs.sustainableRoe) * 0.6 +
    Math.max(0, inputs.dividendYield) +
    pbConvergenceAnnual;

  if (inputs.sustainableRoe > 0.25) {
    warnings.push(
      `ROE sostenible muy elevado (${(inputs.sustainableRoe * 100).toFixed(1)}%). En bancos tradicionales el ROE de ciclo completo suele ubicarse entre 10% y 18%.`
    );
  }
  if (inputs.perpetualGrowth > 0.05) {
    warnings.push(
      `Crecimiento perpetuo (${(inputs.perpetualGrowth * 100).toFixed(1)}%) agresivo para un banco maduro.`
    );
  }

  const specs: Array<{
    label: BankScenarioSummary["label"];
    dRoe: number;
    dKe: number;
  }> = [
    { label: "Conservador", dRoe: -0.02, dKe: 0.01 },
    { label: "Base", dRoe: 0, dKe: 0 },
    { label: "Optimista", dRoe: 0.015, dKe: -0.0075 },
  ];

  const scenarios: BankScenarioSummary[] = specs.map((s) => {
    const roe = Math.max(0.02, inputs.sustainableRoe + s.dRoe);
    const ke = Math.max(inputs.perpetualGrowth + 0.01, inputs.costOfEquity + s.dKe);
    const pb = Math.max(
      0.2,
      (roe - inputs.perpetualGrowth) / (ke - inputs.perpetualGrowth)
    );
    const fv = inputs.bookValuePerShare * pb;
    const mos = fv > 0 ? (fv - inputs.currentPrice) / fv : -1;
    return {
      label: s.label,
      roe: round(roe, 4),
      costOfEquity: round(ke, 4),
      justifiedPB: round(pb, 2),
      fairValuePerShare: round(fv, 2),
      marginOfSafety: round(mos, 4),
      valid: true,
    };
  });

  return {
    valid: true,
    error: null,
    currentPB: round(currentPB, 2),
    justifiedPB: round(justifiedPB, 2),
    fairValuePerShare: round(fairValuePerShare, 2),
    overvaluedThreshold: round(fairValuePerShare * 1.25, 2),
    marginOfSafety: round(marginOfSafety, 4),
    upsidePotential: round(upsidePotential, 4),
    meetsTargetMoS: marginOfSafety >= inputs.targetMoS,
    expectedAnnualReturn: round(expectedAnnualReturn, 4),
    scenarios,
    warnings,
  };
}

/**
 * Motor para ETFs (SPY, QQQ, DIA, EWZ, XLE...):
 * Valuación por P/E vs. P/E histórico de referencia, earnings yield y retorno real esperado.
 */
export function calculateEtfValuation(
  inputs: EtfValuationInputs
): EtfValuationResult {
  const warnings: string[] = [];
  const fail = (error: string): EtfValuationResult => ({
    valid: false,
    error,
    earningsYield: 0,
    fairValuePerShare: 0,
    overvaluedThreshold: 0,
    marginOfSafety: 0,
    upsidePotential: 0,
    meetsTargetMoS: false,
    expectedNominalReturn: 0,
    expectedRealReturn: 0,
    feeDrag10Y: 0,
    feeDrag20Y: 0,
    warnings,
  });

  if (!Number.isFinite(inputs.currentPrice) || inputs.currentPrice <= 0) {
    return fail("El precio actual del ETF debe ser mayor a 0.");
  }
  if (!Number.isFinite(inputs.currentPE) || inputs.currentPE <= 0) {
    return fail("El P/E actual del índice debe ser mayor a 0.");
  }
  if (!Number.isFinite(inputs.referencePE) || inputs.referencePE <= 0) {
    return fail("El P/E histórico de referencia debe ser mayor a 0.");
  }

  const earningsYield = 1 / inputs.currentPE;
  const fairValuePerShare =
    inputs.currentPrice * (inputs.referencePE / inputs.currentPE);
  const marginOfSafety =
    fairValuePerShare > 0
      ? (fairValuePerShare - inputs.currentPrice) / fairValuePerShare
      : -1;
  const upsidePotential =
    (fairValuePerShare - inputs.currentPrice) / inputs.currentPrice;

  // Bogle / Gordon para ETFs: Dividendo + crecimiento de ganancias + convergencia de múltiplo (10 años) - Expense Ratio
  const peConvergenceAnnual =
    Math.pow(inputs.referencePE / inputs.currentPE, 1 / 10) - 1;
  const expectedNominalReturn =
    Math.max(0, inputs.dividendYield) +
    inputs.expectedEarningsGrowth +
    peConvergenceAnnual -
    Math.max(0, inputs.expenseRatio);
  const expectedRealReturn =
    (1 + expectedNominalReturn) / (1 + Math.max(0, inputs.inflationUsd)) - 1;

  const exp = Math.max(0, inputs.expenseRatio);
  const feeDrag10Y = 1 - Math.pow(1 - exp, 10);
  const feeDrag20Y = 1 - Math.pow(1 - exp, 20);

  if (exp >= 0.006) {
    warnings.push(
      `Expense ratio alto (${(exp * 100).toFixed(2)}% anual): en 20 años te come el ${(feeDrag20Y * 100).toFixed(1)}% del capital compuesto.`
    );
  }
  if (inputs.currentPE > inputs.referencePE * 1.25) {
    warnings.push(
      `El índice cotiza ${(((inputs.currentPE / inputs.referencePE) - 1) * 100).toFixed(0)}% por encima de su P/E de referencia: riesgo de compresión de múltiplos.`
    );
  }

  return {
    valid: true,
    error: null,
    earningsYield: round(earningsYield, 4),
    fairValuePerShare: round(fairValuePerShare, 2),
    overvaluedThreshold: round(fairValuePerShare * 1.2, 2),
    marginOfSafety: round(marginOfSafety, 4),
    upsidePotential: round(upsidePotential, 4),
    meetsTargetMoS: marginOfSafety >= inputs.targetMoS,
    expectedNominalReturn: round(expectedNominalReturn, 4),
    expectedRealReturn: round(expectedRealReturn, 4),
    feeDrag10Y: round(feeDrag10Y, 4),
    feeDrag20Y: round(feeDrag20Y, 4),
    warnings,
  };
}

/**
 * Quality / Moat Score (0–100) en 4 preguntas claras + Semáforo Anti-Trampa de Valor.
 */
export function calculateQualityMoatScore(
  snapshot: CompanyFundamentalsSnapshot,
  profile: FairValueProfile
): QualityMoatAssessment {
  const redFlags: string[] = [];

  if (profile === "ETF") {
    const exp = snapshot.expenseRatio ?? 0.001;
    const div = snapshot.dividendYield ?? 0;
    const pe = snapshot.trailingPE ?? 20;

    const p1Score = pe > 0 && pe <= 22 ? 22 : pe <= 28 ? 16 : 10;
    const p2Score = exp <= 0.0015 ? 25 : exp <= 0.0045 ? 19 : 11;
    const p3Score = 22; // Diversificación inherente del índice
    const p4Score = div >= 0.02 ? 22 : div >= 0.01 ? 18 : 14;

    if (exp >= 0.0075) {
      redFlags.push(`Costo anual elevado (${(exp * 100).toFixed(2)}%).`);
    }
    if (pe > 35) {
      redFlags.push(`Múltiplo P/E muy exigente (${pe.toFixed(1)}x).`);
    }

    const total = clamp(p1Score + p2Score + p3Score + p4Score, 0, 100);
    const label: QualityLabel =
      redFlags.length >= 2 || total < 45
        ? "TRAMPA"
        : total >= 70
          ? "ALTA"
          : "ACEPTABLE";

    return {
      score: total,
      label,
      headline:
        label === "ALTA"
          ? "ETF eficiente y diversificado"
          : label === "ACEPTABLE"
            ? "ETF razonable — revisar costo y valuación"
            : "Revisar costos o sobrevaluación del índice",
      pillars: [
        {
          id: "CRECIMIENTO",
          question: "¿Valuación razonable?",
          verdict: pe <= 22 ? "Sí, múltiplo sano" : pe <= 28 ? "Exigente" : "Caro",
          detail: `P/E actual ${pe.toFixed(1)}x`,
          status: pe <= 22 ? "BUENO" : pe <= 28 ? "REGULAR" : "MALO",
          score: p1Score,
          maxScore: 25,
        },
        {
          id: "RENTABILIDAD",
          question: "¿Comisión baja?",
          verdict:
            exp <= 0.0015 ? "Ultra bajo costo" : exp <= 0.0045 ? "Aceptable" : "Caro",
          detail: `Expense ratio ${(exp * 100).toFixed(2)}% anual`,
          status: exp <= 0.0015 ? "BUENO" : exp <= 0.0045 ? "REGULAR" : "MALO",
          score: p2Score,
          maxScore: 25,
        },
        {
          id: "SOLIDEZ",
          question: "¿Diversificación?",
          verdict: "Índice diversificado",
          detail: snapshot.sector || "Canasta de empresas",
          status: "BUENO",
          score: p3Score,
          maxScore: 25,
        },
        {
          id: "RETORNO",
          question: "¿Paga dividendos?",
          verdict: div >= 0.015 ? "Sí, distribuye renta" : "Foco en apreciación",
          detail: `Dividend yield ${(div * 100).toFixed(2)}%`,
          status: div >= 0.015 ? "BUENO" : "REGULAR",
          score: p4Score,
          maxScore: 25,
        },
      ],
      redFlags,
      isValueTrapRisk: label === "TRAMPA",
    };
  }

  // 1) ¿CRECE? (0-25)
  const revCagr = snapshot.historicalRevenueCAGR;
  const revYoY = snapshot.revenueGrowthYoY;
  const growthRef = revCagr ?? revYoY;
  let growthScore = 12;
  let growthStatus: QualityPillarStatus = "REGULAR";
  let growthVerdict = "Crecimiento moderado";

  if (growthRef !== null) {
    if (growthRef >= 0.12) {
      growthScore = 24;
      growthStatus = "BUENO";
      growthVerdict = "Sí, crece con fuerza";
    } else if (growthRef >= 0.06) {
      growthScore = 19;
      growthStatus = "BUENO";
      growthVerdict = "Sí, crecimiento sano";
    } else if (growthRef >= 0.01) {
      growthScore = 13;
      growthStatus = "REGULAR";
      growthVerdict = "Crecimiento lento";
    } else {
      growthScore = 4;
      growthStatus = "MALO";
      growthVerdict = "No crece / se contrae";
      redFlags.push(
        `Ingresos estancados o en caída (${(growthRef * 100).toFixed(1)}% anual).`
      );
    }
  }
  if (revYoY !== null && revYoY < -0.05) {
    growthScore = Math.max(2, growthScore - 4);
    redFlags.push(
      `Caída interanual de ingresos reciente (${(revYoY * 100).toFixed(1)}%).`
    );
  }
  const growthDetail = [
    revCagr !== null ? `CAGR ventas ${(revCagr * 100).toFixed(1)}%` : null,
    revYoY !== null ? `YoY ${(revYoY * 100).toFixed(1)}%` : null,
  ]
    .filter(Boolean)
    .join(" · ") || "Sin serie histórica suficiente";

  // 2) ¿ES RENTABLE? (0-25)
  const roicOrRoe = profile === "BANCO" ? snapshot.roe : snapshot.roic ?? snapshot.roe;
  const opMargin = snapshot.operatingMargin;
  const netMargin = snapshot.profitMargin;
  let profScore = 12;
  let profStatus: QualityPillarStatus = "REGULAR";
  let profVerdict = "Rentabilidad aceptable";

  if (roicOrRoe !== null) {
    if (profile === "BANCO") {
      if (roicOrRoe >= 0.14) {
        profScore = 24;
        profStatus = "BUENO";
        profVerdict = "Sí, ROE sólido";
      } else if (roicOrRoe >= 0.09) {
        profScore = 17;
        profStatus = "REGULAR";
        profVerdict = "Rentabilidad media";
      } else {
        profScore = 6;
        profStatus = "MALO";
        profVerdict = "Rentabilidad débil";
        redFlags.push(`ROE bajo para el sector (${(roicOrRoe * 100).toFixed(1)}%).`);
      }
    } else {
      if (roicOrRoe >= 0.15 && (opMargin === null || opMargin >= 0.12)) {
        profScore = 24;
        profStatus = "BUENO";
        profVerdict = "Sí, con ventaja";
      } else if (roicOrRoe >= 0.10 && (netMargin === null || netMargin > 0.04)) {
        profScore = 18;
        profStatus = "BUENO";
        profVerdict = "Sí, rentable";
      } else if (roicOrRoe > 0.04) {
        profScore = 12;
        profStatus = "REGULAR";
        profVerdict = "Márgenes ajustados";
      } else {
        profScore = 4;
        profStatus = "MALO";
        profVerdict = "Baja rentabilidad";
      }
    }
  }
  if (
    (snapshot.trailingEps !== null && snapshot.trailingEps <= 0) ||
    (netMargin !== null && netMargin < 0)
  ) {
    profScore = Math.min(profScore, 5);
    profStatus = "MALO";
    profVerdict = "Con pérdidas netas";
    redFlags.push("La empresa registra ganancias netas negativas (EPS ≤ 0).");
  }
  const profDetail = [
    roicOrRoe !== null
      ? `${profile === "BANCO" || snapshot.roic === null ? "ROE" : "ROIC"} ${(roicOrRoe * 100).toFixed(1)}%`
      : null,
    netMargin !== null ? `margen neto ${(netMargin * 100).toFixed(1)}%` : null,
  ]
    .filter(Boolean)
    .join(" · ") || "Sin datos de rentabilidad";

  // 3) ¿ES SÓLIDA? (0-25)
  let solidScore = 15;
  let solidStatus: QualityPillarStatus = "REGULAR";
  let solidVerdict = "Balance razonable";
  let solidDetail = "Revisar balance completo";

  if (profile === "BANCO" || snapshot.isFintechOrBankHybrid) {
    const ocf = snapshot.operatingCashFlowTTM;
    const roePos = (snapshot.roe ?? 0) > 0.08;
    if ((ocf === null || ocf > 0) && roePos) {
      solidScore = 20;
      solidStatus = "BUENO";
      solidVerdict = snapshot.isFintechOrBankHybrid
        ? "Caja operativa fuerte"
        : "Solvencia sana";
    } else {
      solidScore = 11;
      solidStatus = "REGULAR";
      solidVerdict = "Con reparos";
    }
    solidDetail = snapshot.isFintechOrBankHybrid
      ? "Híbrido Fintech/crédito (deuda ligada a cartera)"
      : snapshot.priceToBook !== null
        ? `P/B actual ${snapshot.priceToBook.toFixed(2)}x`
        : "Evaluar capital regulatorio";
  } else {
    const cash = snapshot.cashAndEquivalents ?? 0;
    const debt = snapshot.totalDebt ?? 0;
    const netDebt = debt - cash;
    const ebitda = snapshot.ebitdaTTM;
    const netDebtToEbitda =
      ebitda && ebitda > 0 ? netDebt / ebitda : netDebt <= 0 ? 0 : null;
    const ocf = snapshot.operatingCashFlowTTM;

    if (netDebt <= 0) {
      solidScore = 25;
      solidStatus = "BUENO";
      solidVerdict = "Caja neta positiva";
      solidDetail = "Más caja que deuda financiera";
    } else if (netDebtToEbitda !== null && netDebtToEbitda <= 1.8) {
      solidScore = 22;
      solidStatus = "BUENO";
      solidVerdict = "Deuda muy manejable";
      solidDetail = `Deuda Neta / EBITDA ${netDebtToEbitda.toFixed(1)}x`;
    } else if (netDebtToEbitda !== null && netDebtToEbitda <= 3.5) {
      solidScore = 14;
      solidStatus = "REGULAR";
      solidVerdict = "Con reparos";
      solidDetail = `Deuda Neta / EBITDA ${netDebtToEbitda.toFixed(1)}x`;
    } else if (netDebtToEbitda !== null) {
      solidScore = 5;
      solidStatus = "MALO";
      solidVerdict = "Endeudamiento alto";
      solidDetail = `Deuda Neta / EBITDA ${netDebtToEbitda.toFixed(1)}x`;
      redFlags.push(
        `Apalancamiento elevado (Deuda Neta / EBITDA de ${netDebtToEbitda.toFixed(1)}x).`
      );
    }

    if (ocf !== null && ocf < 0) {
      solidScore = Math.max(2, solidScore - 8);
      solidStatus = "MALO";
      redFlags.push("Flujo de caja operativo negativo (quema caja).");
    }
  }

  // 4) ¿RETRIBUYE AL ACCIONISTA? (0-25)
  const buyback = snapshot.historicalBuybackRate ?? 0;
  const divYield = snapshot.dividendYield ?? 0;
  const shareholderYield = buyback + divYield;
  let retScore = 14;
  let retStatus: QualityPillarStatus = "REGULAR";
  let retVerdict = "Reinvierte capital";

  if (buyback < -0.03) {
    retScore = 5;
    retStatus = "MALO";
    retVerdict = "Diluye accionistas";
    redFlags.push(
      `Dilución fuerte de acciones (${Math.abs(buyback * 100).toFixed(1)}% anual).`
    );
  } else if (shareholderYield >= 0.03) {
    retScore = 23;
    retStatus = "BUENO";
    retVerdict = buyback >= 0.01 ? "Sí, vía recompras/div." : "Sí, vía dividendos";
  } else if (shareholderYield >= 0.005 || buyback >= -0.005) {
    retScore = 17;
    retStatus = "BUENO";
    retVerdict = buyback >= 0 ? "Sin dilución" : "Reinvierte en crecer";
  } else {
    retScore = 11;
    retStatus = "REGULAR";
    retVerdict = "Leve dilución";
  }
  const retDetail = [
    buyback !== 0
      ? buyback > 0
        ? `Recompra ${(buyback * 100).toFixed(1)}%/año`
        : `Dilución ${Math.abs(buyback * 100).toFixed(1)}%/año`
      : "Acciones estables",
    divYield > 0 ? `div. ${(divYield * 100).toFixed(1)}%` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const totalScore = clamp(
    Math.round(growthScore + profScore + solidScore + retScore),
    0,
    100
  );
  const isValueTrapRisk = totalScore < 45 || redFlags.length >= 2;
  const label: QualityLabel = isValueTrapRisk
    ? "TRAMPA"
    : totalScore >= 70 && redFlags.length === 0
      ? "ALTA"
      : "ACEPTABLE";

  const headline =
    label === "ALTA"
      ? "Negocio de alta calidad (moat consistente)"
      : label === "ACEPTABLE"
        ? "Calidad aceptable — monitorear alertas"
        : "Alerta Anti-Trampa de Valor: revisar deterioro antes de comprar";

  const pillars: QualityPillar[] = [
    {
      id: "CRECIMIENTO",
      question: "¿Crece?",
      verdict: growthVerdict,
      detail: growthDetail,
      status: growthStatus,
      score: growthScore,
      maxScore: 25,
    },
    {
      id: "RENTABILIDAD",
      question: "¿Es rentable?",
      verdict: profVerdict,
      detail: profDetail,
      status: profStatus,
      score: profScore,
      maxScore: 25,
    },
    {
      id: "SOLIDEZ",
      question: "¿Es sólida?",
      verdict: solidVerdict,
      detail: solidDetail,
      status: solidStatus,
      score: solidScore,
      maxScore: 25,
    },
    {
      id: "RETORNO",
      question: "¿Retribuye al accionista?",
      verdict: retVerdict,
      detail: retDetail,
      status: retStatus,
      score: retScore,
      maxScore: 25,
    },
  ];

  return {
    score: totalScore,
    label,
    headline,
    pillars,
    redFlags,
    isValueTrapRisk,
  };
}

const EMERGING_MARKET_COUNTRIES_RE =
  /\b(brazil|brasil|argentina|uruguay|china|hong kong|cayman|mexico|m[eé]xico|chile|colombia|peru|per[uú]|india|south africa|turkey|indonesia|poland|thailand|vietnam)\b/i;

/**
 * Heurísticas Modo Auto calibradas con criterios institucionales:
 * - Margen normalizado: prioriza rentabilidad estructural reciente (últimos 3 años + TTM NOPAT)
 *   para no quedar anclado en pisos antiguos (ej. 2022) ni en CapEx extraordinario de expansión.
 * - Crecimiento etapa 1: combina consenso forward + CAGR histórico + YoY con desaceleración progresiva.
 * - WACC: CAPM con Beta ajustado de Blume + prima país emergente si aplica + ponderación de deuda.
 */
export function deriveAutoOperativeInputs(
  snapshot: CompanyFundamentalsSnapshot
): OperativeValuationInputs {
  const recentHistory = [...snapshot.history]
    .sort((a, b) => a.year.localeCompare(b.year))
    .slice(-3);

  const histNopatMargins: number[] = [];
  const histFcfMargins: number[] = [];

  for (const h of recentHistory) {
    if (h.operatingMargin !== null && h.operatingMargin > 0.02) {
      histNopatMargins.push(h.operatingMargin * 0.82);
    } else if (h.netMargin !== null && h.netMargin > 0.02) {
      histNopatMargins.push(h.netMargin);
    }
    if (
      h.freeCashFlow !== null &&
      h.revenue &&
      h.revenue > 0 &&
      !snapshot.isFintechOrBankHybrid
    ) {
      const fcfM = h.freeCashFlow / h.revenue;
      if (fcfM > 0.02 && fcfM < 0.65) {
        histFcfMargins.push(fcfM);
      }
    }
  }

  const ttmNopat =
    snapshot.operatingMargin !== null && snapshot.operatingMargin > 0.02
      ? snapshot.operatingMargin * 0.82
      : snapshot.profitMargin !== null && snapshot.profitMargin > 0.02
        ? snapshot.profitMargin
        : 0.12;

  const medNopat = median(histNopatMargins);
  const medFcf = median(histFcfMargins);

  // Si hay expansión estructural reciente (TTM > mediana 3a), ponderar más el presente (75/25);
  // si hay contracción o ciclo alto, equilibrar 50/50 con el historial reciente.
  let baseMargin =
    medNopat !== null
      ? ttmNopat > medNopat
        ? ttmNopat * 0.75 + medNopat * 0.25
        : ttmNopat * 0.5 + medNopat * 0.5
      : ttmNopat;

  // Solo promediar con FCF histórico cuando refleja generación de caja estable (no CapEx excepcional de expansión)
  if (medFcf !== null && medFcf >= baseMargin * 0.75) {
    baseMargin = baseMargin * 0.5 + Math.min(medFcf, baseMargin * 1.15) * 0.5;
  }

  const normalizedMargin = round(clamp(baseMargin, 0.05, 0.5), 4);

  // Crecimiento observado combinando forward analistas + CAGR histórico + YoY reciente
  const fwdG =
    snapshot.forwardRevenueGrowth !== undefined &&
    snapshot.forwardRevenueGrowth !== null &&
    Number.isFinite(snapshot.forwardRevenueGrowth)
      ? snapshot.forwardRevenueGrowth
      : null;
  const cagrG =
    snapshot.historicalRevenueCAGR !== null &&
    Number.isFinite(snapshot.historicalRevenueCAGR)
      ? snapshot.historicalRevenueCAGR
      : null;
  const yoyG =
    snapshot.revenueGrowthYoY !== null &&
    Number.isFinite(snapshot.revenueGrowthYoY)
      ? snapshot.revenueGrowthYoY
      : null;

  let observedGrowth = 0.08;
  if (fwdG !== null && cagrG !== null && yoyG !== null) {
    observedGrowth = fwdG * 0.45 + cagrG * 0.35 + yoyG * 0.2;
  } else if (fwdG !== null && cagrG !== null) {
    observedGrowth = fwdG * 0.55 + cagrG * 0.45;
  } else if (fwdG !== null && yoyG !== null) {
    observedGrowth = fwdG * 0.6 + yoyG * 0.4;
  } else {
    const avail = [fwdG, cagrG, yoyG].filter((v): v is number => v !== null);
    if (avail.length > 0) {
      observedGrowth = avail.reduce((a, b) => a + b, 0) / avail.length;
    }
  }

  // Reversión a la media progresiva (suave para crecimientos moderados, más estricta en hipercrecimiento)
  const taperedGrowth =
    observedGrowth <= 0.12
      ? observedGrowth * 0.85
      : observedGrowth <= 0.22
        ? 0.102 + (observedGrowth - 0.12) * 0.55
        : 0.157 + (observedGrowth - 0.22) * 0.3;

  const growthStage1 = round(clamp(taperedGrowth, 0.025, 0.2), 4);
  const growthStage2 = round(
    Math.min(growthStage1, clamp(growthStage1 * 0.58, 0.025, 0.095)),
    4
  );

  // WACC vía CAPM con Beta ajustado de Blume + prima país emergente + peso de deuda
  const rawBeta = clamp(snapshot.beta ?? 1.05, 0.55, 1.85);
  const adjustedBeta = (2 / 3) * rawBeta + (1 / 3) * 1.0;
  const isEmergingMarket =
    Boolean(
      snapshot.country && EMERGING_MARKET_COUNTRIES_RE.test(snapshot.country)
    ) || snapshot.isFintechOrBankHybrid;
  const countryRiskPremium = isEmergingMarket ? 0.02 : 0;
  const costOfEquity = clamp(
    0.042 + adjustedBeta * 0.045 + countryRiskPremium,
    0.075,
    0.135
  );
  const marketCap =
    snapshot.marketCap ??
    (snapshot.dilutedShares && snapshot.currentPrice
      ? snapshot.dilutedShares * snapshot.currentPrice
      : 0);
  const totalDebtVal = Math.max(0, snapshot.totalDebt ?? 0);
  const debtWeight =
    marketCap + totalDebtVal > 0
      ? clamp(totalDebtVal / (marketCap + totalDebtVal), 0, 0.3)
      : 0;
  const wacc = round(
    clamp(costOfEquity * (1 - debtWeight) + 0.045 * debtWeight, 0.078, 0.128),
    4
  );

  // Recompra/dilución histórica acotada [-0.05, 0.05]
  const buybackRate = round(
    clamp(snapshot.historicalBuybackRate ?? 0, -0.05, 0.05),
    4
  );

  // PER de salida orientativo acorde al perfil de crecimiento
  const exitPER =
    growthStage1 >= 0.12
      ? 22
      : growthStage1 >= 0.07
        ? 18
        : 15;

  // Target MoS: 20% maduras / baja beta, 30% emergentes, alto beta o híbridas
  const targetMoS =
    rawBeta >= 1.35 || isEmergingMarket ? 0.3 : 0.2;

  return {
    ticker: snapshot.ticker,
    currentPrice: snapshot.currentPrice,
    revenueTTM: snapshot.revenueTTM ?? 0,
    cashAndEquivalents: snapshot.cashAndEquivalents ?? 0,
    totalDebt: snapshot.totalDebt ?? 0,
    dilutedShares: snapshot.dilutedShares ?? 0,
    sector: snapshot.sector,
    industry: snapshot.industry,
    reportCurrency: snapshot.reportCurrency,
    tradingCurrency: snapshot.tradingCurrency,
    fxRateToTradingCurrency: snapshot.fxConverted
      ? 1
      : snapshot.fxRateToTradingCurrency,
    isFintechOrBankHybrid: snapshot.isFintechOrBankHybrid,
    ignoreNetDebt: false,
    normalizedMargin,
    growthStage1,
    growthStage2,
    wacc,
    terminalGrowth: 0.03,
    buybackRate,
    exitPER,
    targetMoS,
  };
}

export function deriveAutoBankInputs(
  snapshot: CompanyFundamentalsSnapshot
): BankValuationInputs {
  const beta = clamp(snapshot.beta ?? 1.1, 0.65, 1.8);
  const costOfEquity = round(clamp(0.043 + beta * 0.055, 0.085, 0.145), 4);
  const sustainableRoe = round(clamp(snapshot.roe ?? 0.13, 0.05, 0.26), 4);
  const bookValue =
    snapshot.bookValuePerShare ??
    (snapshot.priceToBook && snapshot.priceToBook > 0
      ? round(snapshot.currentPrice / snapshot.priceToBook, 2)
      : round(snapshot.currentPrice * 0.65, 2));

  return {
    ticker: snapshot.ticker,
    currentPrice: snapshot.currentPrice,
    bookValuePerShare: bookValue,
    sustainableRoe,
    costOfEquity,
    perpetualGrowth: 0.03,
    dividendYield: round(clamp(snapshot.dividendYield ?? 0.02, 0, 0.12), 4),
    targetMoS: 0.2,
  };
}

export function deriveAutoEtfInputs(
  snapshot: CompanyFundamentalsSnapshot
): EtfValuationInputs {
  const currentPE = round(clamp(snapshot.trailingPE ?? 21, 5, 60), 2);
  const tickerUpper = snapshot.ticker.toUpperCase();
  const referencePE =
    tickerUpper === "QQQ"
      ? 25
      : tickerUpper === "EWZ"
        ? 10
        : tickerUpper === "XLE" || tickerUpper === "XLF"
          ? 14
          : 19;

  return {
    ticker: snapshot.ticker,
    currentPrice: snapshot.currentPrice,
    currentPE,
    referencePE,
    dividendYield: round(clamp(snapshot.dividendYield ?? 0.013, 0, 0.12), 4),
    expectedEarningsGrowth: tickerUpper === "QQQ" ? 0.10 : 0.075,
    expenseRatio: round(clamp(snapshot.expenseRatio ?? 0.0009, 0, 0.025), 4),
    inflationUsd: 0.025,
    targetMoS: 0.1,
  };
}

/**
 * Piotroski F-Score (0–9): mide fortaleza financiera con 9 criterios binarios
 * agrupados en Rentabilidad, Solvencia/Liquidez y Eficiencia Operativa.
 * Se omite en ETFs y requiere al menos 5 criterios evaluables.
 */
export function calculatePiotroskiFScore(
  snapshot: CompanyFundamentalsSnapshot,
  profile: FairValueProfile
): PiotroskiAssessment | null {
  if (profile === "ETF") return null;

  const sortedHist = [...snapshot.history].sort((a, b) =>
    a.year.localeCompare(b.year)
  );
  const curr = sortedHist.length >= 1 ? sortedHist[sortedHist.length - 1] : null;
  const prev = sortedHist.length >= 2 ? sortedHist[sortedHist.length - 2] : null;

  const currRoa =
    curr?.netIncome !== null &&
    curr?.netIncome !== undefined &&
    curr?.totalAssets &&
    curr.totalAssets > 0
      ? curr.netIncome / curr.totalAssets
      : snapshot.roa;

  const prevRoa =
    prev?.netIncome !== null &&
    prev?.netIncome !== undefined &&
    prev?.totalAssets &&
    prev.totalAssets > 0
      ? prev.netIncome / prev.totalAssets
      : null;

  const ocf = curr?.operatingCashFlow ?? snapshot.operatingCashFlowTTM;
  const netInc =
    curr?.netIncome ??
    (snapshot.revenueTTM && snapshot.profitMargin !== null
      ? snapshot.revenueTTM * snapshot.profitMargin
      : null);

  const currLeverage =
    curr?.longTermDebt !== null &&
    curr?.longTermDebt !== undefined &&
    curr?.totalAssets &&
    curr.totalAssets > 0
      ? curr.longTermDebt / curr.totalAssets
      : null;
  const prevLeverage =
    prev?.longTermDebt !== null &&
    prev?.longTermDebt !== undefined &&
    prev?.totalAssets &&
    prev.totalAssets > 0
      ? prev.longTermDebt / prev.totalAssets
      : null;

  const currLiq =
    curr?.currentAssets !== null &&
    curr?.currentAssets !== undefined &&
    curr?.currentLiabilities &&
    curr.currentLiabilities > 0
      ? curr.currentAssets / curr.currentLiabilities
      : null;
  const prevLiq =
    prev?.currentAssets !== null &&
    prev?.currentAssets !== undefined &&
    prev?.currentLiabilities &&
    prev.currentLiabilities > 0
      ? prev.currentAssets / prev.currentLiabilities
      : null;

  const currGrossMargin =
    curr?.grossProfit !== null &&
    curr?.grossProfit !== undefined &&
    curr?.revenue &&
    curr.revenue > 0
      ? curr.grossProfit / curr.revenue
      : null;
  const prevGrossMargin =
    prev?.grossProfit !== null &&
    prev?.grossProfit !== undefined &&
    prev?.revenue &&
    prev.revenue > 0
      ? prev.grossProfit / prev.revenue
      : null;

  const currTurnover =
    curr?.revenue && curr?.totalAssets && curr.totalAssets > 0
      ? curr.revenue / curr.totalAssets
      : null;
  const prevTurnover =
    prev?.revenue && prev?.totalAssets && prev.totalAssets > 0
      ? prev.revenue / prev.totalAssets
      : null;

  const criteria: PiotroskiCriterion[] = [
    {
      id: "ROA_POS",
      label: "ROA positivo",
      group: "RENTABILIDAD",
      passed: currRoa !== null ? currRoa > 0 : null,
      detail:
        currRoa !== null
          ? `ROA ${(currRoa * 100).toFixed(1)}%`
          : "Sin datos de activos/utilidad",
    },
    {
      id: "OCF_POS",
      label: "Caja operativa positiva",
      group: "RENTABILIDAD",
      passed: ocf !== null ? ocf > 0 : null,
      detail:
        ocf !== null
          ? ocf > 0
            ? "Flujo operativo positivo"
            : "Flujo operativo negativo"
          : "Sin datos de OCF",
    },
    {
      id: "ROA_UP",
      label: "ROA mejora interanual",
      group: "RENTABILIDAD",
      passed:
        currRoa !== null && prevRoa !== null ? currRoa > prevRoa : null,
      detail:
        currRoa !== null && prevRoa !== null
          ? `${(prevRoa * 100).toFixed(1)}% → ${(currRoa * 100).toFixed(1)}%`
          : "Requiere 2 años de balance",
    },
    {
      id: "ACCRUALS",
      label: "Calidad ganancias (OCF > Beneficio)",
      group: "RENTABILIDAD",
      passed: ocf !== null && netInc !== null ? ocf > netInc : null,
      detail:
        ocf !== null && netInc !== null
          ? ocf > netInc
            ? "Ganancias respaldadas por caja"
            : "Beneficio contable supera la caja"
          : "Sin datos comparables",
    },
    {
      id: "LEVERAGE_DOWN",
      label: "Menor apalancamiento LP",
      group: "SOLVENCIA",
      passed:
        currLeverage !== null && prevLeverage !== null
          ? currLeverage <= prevLeverage + 0.002
          : null,
      detail:
        currLeverage !== null && prevLeverage !== null
          ? `Deuda LP/Activos ${(prevLeverage * 100).toFixed(1)}% → ${(currLeverage * 100).toFixed(1)}%`
          : "Sin serie deuda LP/activos",
    },
    {
      id: "LIQUIDITY_UP",
      label: "Liquidez corriente mejora",
      group: "SOLVENCIA",
      passed: currLiq !== null && prevLiq !== null ? currLiq > prevLiq : null,
      detail:
        currLiq !== null && prevLiq !== null
          ? `${prevLiq.toFixed(2)}x → ${currLiq.toFixed(2)}x`
          : "Sin serie de activo/pasivo cte.",
    },
    {
      id: "NO_DILUTION",
      label: "Sin dilución de acciones",
      group: "SOLVENCIA",
      passed:
        curr?.dilutedShares && prev?.dilutedShares
          ? curr.dilutedShares <= prev.dilutedShares * 1.01
          : snapshot.historicalBuybackRate !== null
            ? snapshot.historicalBuybackRate >= -0.01
            : null,
      detail:
        curr?.dilutedShares && prev?.dilutedShares
          ? curr.dilutedShares <= prev.dilutedShares * 1.01
            ? "Acciones estables o recompras"
            : "Emitió acciones en el último año"
          : snapshot.historicalBuybackRate !== null
            ? `Recompra hist. ${(snapshot.historicalBuybackRate * 100).toFixed(1)}%/año`
            : "Sin serie de acciones diluidas",
    },
    {
      id: "GROSS_MARGIN_UP",
      label: "Margen bruto mejora",
      group: "EFICIENCIA",
      passed:
        currGrossMargin !== null && prevGrossMargin !== null
          ? currGrossMargin > prevGrossMargin
          : null,
      detail:
        currGrossMargin !== null && prevGrossMargin !== null
          ? `${(prevGrossMargin * 100).toFixed(1)}% → ${(currGrossMargin * 100).toFixed(1)}%`
          : "Sin serie de ganancia bruta",
    },
    {
      id: "TURNOVER_UP",
      label: "Rotación de activos mejora",
      group: "EFICIENCIA",
      passed:
        currTurnover !== null && prevTurnover !== null
          ? currTurnover > prevTurnover
          : null,
      detail:
        currTurnover !== null && prevTurnover !== null
          ? `${prevTurnover.toFixed(2)}x → ${currTurnover.toFixed(2)}x`
          : "Sin serie ventas/activos",
    },
  ];

  const evaluated = criteria.filter((c) => c.passed !== null);
  if (evaluated.length < 4) return null;

  const score = evaluated.filter((c) => c.passed === true).length;
  const ratio = score / evaluated.length;
  const label: PiotroskiAssessment["label"] =
    ratio >= 0.72 ? "FUERTE" : ratio >= 0.45 ? "MODERADA" : "DEBIL";

  return {
    score,
    evaluatedCount: evaluated.length,
    maxScore: 9,
    label,
    criteria,
  };
}

/**
 * Altman Z-Score clásico para empresas operativas no financieras.
 * Se omite en Bancos, ETFs e híbridos Fintech porque sus balances distorsionan el índice.
 */
export function calculateAltmanZScore(
  snapshot: CompanyFundamentalsSnapshot,
  profile: FairValueProfile
): AltmanZAssessment | null {
  if (profile !== "OPERATIVA" || snapshot.isFintechOrBankHybrid) return null;

  const sortedHist = [...snapshot.history].sort((a, b) =>
    a.year.localeCompare(b.year)
  );
  const latest = [...sortedHist]
    .reverse()
    .find(
      (h) =>
        h.totalAssets &&
        h.totalAssets > 0 &&
        h.currentAssets !== null &&
        h.currentAssets !== undefined &&
        h.currentLiabilities !== null &&
        h.currentLiabilities !== undefined &&
        h.totalLiabilities &&
        h.totalLiabilities > 0 &&
        h.retainedEarnings !== null &&
        h.retainedEarnings !== undefined &&
        h.operatingIncome !== null &&
        h.revenue &&
        h.revenue > 0
    );

  if (!latest || !snapshot.marketCap || snapshot.marketCap <= 0) {
    return null;
  }

  const ta = latest.totalAssets!;
  const wc = (latest.currentAssets ?? 0) - (latest.currentLiabilities ?? 0);
  const re = latest.retainedEarnings ?? 0;
  const ebit = latest.operatingIncome ?? 0;
  const tl = latest.totalLiabilities!;
  const rev = latest.revenue!;

  const z =
    1.2 * (wc / ta) +
    1.4 * (re / ta) +
    3.3 * (ebit / ta) +
    0.6 * (snapshot.marketCap / tl) +
    1.0 * (rev / ta);

  if (!Number.isFinite(z)) return null;

  const score = round(z, 2);
  const zone: AltmanZAssessment["zone"] =
    score > 2.99 ? "SEGURA" : score >= 1.81 ? "GRIS" : "RIESGO";

  const detail =
    zone === "SEGURA"
      ? "Zona segura (> 2,99): muy baja probabilidad de estrés financiero"
      : zone === "GRIS"
        ? "Zona gris (1,81 – 2,99): monitorear deuda y generación de caja"
        : "Zona de riesgo (< 1,81): balance exigido o apalancamiento alto";

  return { score, zone, detail };
}

const COUNTRY_TAX_DIRECTORY: Array<{
  matches: RegExp;
  info: Omit<CountryDividendTaxInfo, "country">;
}> = [
  {
    matches: /^(united states|usa|us|estados unidos)$/i,
    info: {
      code: "US",
      label: "Estados Unidos",
      withholdingPct: 30,
      noUsWithholding: false,
      note: "Retención 30% sobre dividendos (withholding tax EE.UU.)",
    },
  },
  {
    matches: /^(united kingdom|uk|gb|great britain|reino unido)$/i,
    info: {
      code: "UK",
      label: "Reino Unido",
      withholdingPct: 0,
      noUsWithholding: true,
      note: "0% retención en origen sobre dividendos (sin withholding tax de EE.UU.)",
    },
  },
  {
    matches: /^(brazil|brasil|br)$/i,
    info: {
      code: "BR",
      label: "Brasil",
      withholdingPct: 0,
      noUsWithholding: true,
      note: "0% retención en dividendos ordinarios (15% en JCP)",
    },
  },
  {
    matches: /^(argentina|ar)$/i,
    info: {
      code: "AR",
      label: "Argentina",
      withholdingPct: 7,
      noUsWithholding: true,
      note: "Sin withholding tax EE.UU. (retención local 7% sobre dividendos)",
    },
  },
  {
    matches: /^(uruguay|uy)$/i,
    info: {
      code: "UY",
      label: "Uruguay",
      withholdingPct: 7,
      noUsWithholding: true,
      note: "Sin withholding tax EE.UU. (retención origen 7%)",
    },
  },
  {
    matches: /^(ireland|irlanda|ie)$/i,
    info: {
      code: "IE",
      label: "Irlanda",
      withholdingPct: 25,
      noUsWithholding: false,
      note: "Domicilio Irlanda (hasta 25% retención en acciones; ETFs UCITS 15%)",
    },
  },
  {
    matches: /^(china|cn|hong kong|hk|cayman islands|ky)$/i,
    info: {
      code: "CN",
      label: "China / HK",
      withholdingPct: 10,
      noUsWithholding: true,
      note: "ADR China/HK: retención típica 0%–10% (sin 30% EE.UU.)",
    },
  },
  {
    matches: /^(germany|alemania|de)$/i,
    info: {
      code: "DE",
      label: "Alemania",
      withholdingPct: 26.4,
      noUsWithholding: false,
      note: "Retención Alemania ~26,4% sobre dividendos",
    },
  },
  {
    matches: /^(netherlands|pa[ií]ses bajos|holanda|nl)$/i,
    info: {
      code: "NL",
      label: "Países Bajos",
      withholdingPct: 15,
      noUsWithholding: false,
      note: "Retención Países Bajos 15% sobre dividendos",
    },
  },
  {
    matches: /^(switzerland|suiza|ch)$/i,
    info: {
      code: "CH",
      label: "Suiza",
      withholdingPct: 35,
      noUsWithholding: false,
      note: "Retención Suiza 35% sobre dividendos",
    },
  },
  {
    matches: /^(canada|canad[aá]|ca)$/i,
    info: {
      code: "CA",
      label: "Canadá",
      withholdingPct: 25,
      noUsWithholding: false,
      note: "Retención Canadá 25% sobre dividendos",
    },
  },
  {
    matches: /^(taiwan|tw)$/i,
    info: {
      code: "TW",
      label: "Taiwán",
      withholdingPct: 21,
      noUsWithholding: false,
      note: "Retención Taiwán 21% sobre dividendos",
    },
  },
  {
    matches: /^(japan|jap[oó]n|jp)$/i,
    info: {
      code: "JP",
      label: "Japón",
      withholdingPct: 15.3,
      noUsWithholding: false,
      note: "Retención Japón ~15,3% sobre dividendos",
    },
  },
  {
    matches: /^(france|francia|fr)$/i,
    info: {
      code: "FR",
      label: "Francia",
      withholdingPct: 25,
      noUsWithholding: false,
      note: "Retención Francia 25% sobre dividendos",
    },
  },
  {
    matches: /^(spain|espa[nñ]a|es)$/i,
    info: {
      code: "ES",
      label: "España",
      withholdingPct: 19,
      noUsWithholding: false,
      note: "Retención España 19% sobre dividendos",
    },
  },
  {
    matches: /^(mexico|m[eé]xico|mx)$/i,
    info: {
      code: "MX",
      label: "México",
      withholdingPct: 10,
      noUsWithholding: true,
      note: "Retención México 10% sobre dividendos",
    },
  },
];

export function getCountryDividendTaxInfo(
  country?: string | null
): CountryDividendTaxInfo | null {
  const raw = country?.trim();
  if (!raw) return null;
  const hit = COUNTRY_TAX_DIRECTORY.find((entry) => entry.matches.test(raw));
  if (hit) {
    return { country: raw, ...hit.info };
  }
  const code = raw.slice(0, 2).toUpperCase();
  return {
    country: raw,
    code,
    label: raw,
    withholdingPct: null,
    noUsWithholding: false,
    note: `País de origen: ${raw}`,
  };
}

/**
 * Recalcula Margen de Seguridad, Upside y Estado de una valuación guardada
 * contra el precio USD live actual (Radar estilo RGG PLUS).
 */
export function computeLiveValuationMetrics(
  valuation: SavedValuation,
  liveQuote?: LiveTickerPrice | null
): LiveValuationMetrics {
  const hasLive = Boolean(liveQuote && liveQuote.price > 0);
  const effectivePriceUsd = hasLive
    ? liveQuote!.price
    : valuation.precio_actual_usd;

  const fv = valuation.fair_value_usd;
  const liveMarginOfSafetyPct =
    fv > 0 && effectivePriceUsd > 0
      ? round(((fv - effectivePriceUsd) / fv) * 100, 2)
      : valuation.margen_seguridad_pct;
  const liveUpsidePct =
    effectivePriceUsd > 0
      ? round(((fv - effectivePriceUsd) / effectivePriceUsd) * 100, 2)
      : valuation.upside_pct;

  const priceDriftPct =
    hasLive && valuation.precio_actual_usd > 0
      ? round(
          ((effectivePriceUsd - valuation.precio_actual_usd) /
            valuation.precio_actual_usd) *
            100,
          2
        )
      : null;

  const refFv = valuation.fair_value_referencia_usd ?? null;
  const refMarginOfSafetyPct =
    refFv && refFv > 0 && effectivePriceUsd > 0
      ? round(((refFv - effectivePriceUsd) / refFv) * 100, 2)
      : null;

  const rawTargetMoS = Number(
    (valuation.inputs_json as { targetMoS?: unknown } | undefined)?.targetMoS
  );
  const targetMoSPct =
    Number.isFinite(rawTargetMoS) && rawTargetMoS >= 0
      ? round(rawTargetMoS <= 1 ? rawTargetMoS * 100 : rawTargetMoS, 1)
      : valuation.valuation_profile === "ETF"
        ? 10
        : 20;

  const valuationStatus: LiveValuationMetrics["valuationStatus"] =
    liveMarginOfSafetyPct >= 5
      ? "INFRAVALORADA"
      : liveMarginOfSafetyPct <= -5
        ? "SOBREVALORADA"
        : "JUSTA";

  return {
    effectivePriceUsd: round(effectivePriceUsd, 2),
    isLivePrice: hasLive,
    dayChangePct: hasLive ? liveQuote!.changePct : null,
    priceDriftPct,
    liveMarginOfSafetyPct,
    liveUpsidePct,
    refMarginOfSafetyPct,
    targetMoSPct,
    meetsTargetMoS: liveMarginOfSafetyPct >= targetMoSPct,
    valuationStatus,
  };
}
