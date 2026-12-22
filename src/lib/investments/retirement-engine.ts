import type {
  RetirementCompounding,
  RetirementInput,
  RetirementResult,
  RetirementSensitivityRow,
  RetirementYearPoint,
} from "@/types/investments";

function simulateCompound(params: {
  capitalInicialUsd: number;
  aporteMensualUsd: number;
  tasaRealAnualPct: number;
  anios: number;
  capitalObjetivoUsd: number;
  swrPct: number;
  capitalizacion: RetirementCompounding;
}): {
  points: RetirementYearPoint[];
  capitalFinalUsd: number;
  totalAportadoUsd: number;
  totalInteresUsd: number;
  yearsToGoal: number | null;
} {
  const cap0 = Math.max(0, Number(params.capitalInicialUsd) || 0);
  const monthlyContrib = Math.max(0, Number(params.aporteMensualUsd) || 0);
  const annualRatePct = Math.max(0, Number(params.tasaRealAnualPct) || 0);
  const years = Math.max(1, Math.min(60, Math.round(Number(params.anios) || 20)));
  const goalUsd = Math.max(0, Number(params.capitalObjetivoUsd) || 0);
  const swr = Math.max(0.1, Number(params.swrPct) || 4) / 100;
  const compounding = params.capitalizacion === "ANUAL" ? "ANUAL" : "MENSUAL";

  const maxScanYears = Math.max(years, 60);
  const points: RetirementYearPoint[] = [
    {
      year: 0,
      capitalAportadoUsd: Number(cap0.toFixed(2)),
      interesCompuestoUsd: 0,
      saldoTotalUsd: Number(cap0.toFixed(2)),
      rentaMensualEstimadaUsd: Number(((cap0 * swr) / 12).toFixed(2)),
      objetivoAlcanzado: goalUsd > 0 && cap0 >= goalUsd,
    },
  ];

  let balance = cap0;
  let contributed = cap0;
  let yearsToGoal: number | null =
    goalUsd > 0 && cap0 >= goalUsd ? 0 : null;

  let horizonBalance = cap0;
  let horizonContributed = cap0;

  if (compounding === "ANUAL") {
    const annualRate = annualRatePct / 100;
    const annualContrib = monthlyContrib * 12;

    for (let yr = 1; yr <= maxScanYears; yr++) {
      balance = balance * (1 + annualRate) + annualContrib;
      contributed += annualContrib;

      if (yearsToGoal === null && goalUsd > 0 && balance >= goalUsd) {
        yearsToGoal = yr;
      }

      if (yr <= years) {
        const interest = Math.max(0, balance - contributed);
        points.push({
          year: yr,
          capitalAportadoUsd: Number(contributed.toFixed(2)),
          interesCompuestoUsd: Number(interest.toFixed(2)),
          saldoTotalUsd: Number(balance.toFixed(2)),
          rentaMensualEstimadaUsd: Number(((balance * swr) / 12).toFixed(2)),
          objetivoAlcanzado: goalUsd > 0 && balance >= goalUsd,
        });

        if (yr === years) {
          horizonBalance = balance;
          horizonContributed = contributed;
        }
      }
    }
  } else {
    const monthlyRate =
      annualRatePct > 0 ? Math.pow(1 + annualRatePct / 100, 1 / 12) - 1 : 0;

    for (let m = 1; m <= maxScanYears * 12; m++) {
      balance = balance * (1 + monthlyRate) + monthlyContrib;
      contributed += monthlyContrib;

      if (yearsToGoal === null && goalUsd > 0 && balance >= goalUsd) {
        yearsToGoal = Number((m / 12).toFixed(1));
      }

      if (m % 12 === 0 && m / 12 <= years) {
        const yr = m / 12;
        const interest = Math.max(0, balance - contributed);
        points.push({
          year: yr,
          capitalAportadoUsd: Number(contributed.toFixed(2)),
          interesCompuestoUsd: Number(interest.toFixed(2)),
          saldoTotalUsd: Number(balance.toFixed(2)),
          rentaMensualEstimadaUsd: Number(((balance * swr) / 12).toFixed(2)),
          objetivoAlcanzado: goalUsd > 0 && balance >= goalUsd,
        });

        if (yr === years) {
          horizonBalance = balance;
          horizonContributed = contributed;
        }
      }
    }
  }

  const totalInteresUsd = Math.max(0, horizonBalance - horizonContributed);
  return {
    points,
    capitalFinalUsd: Number(horizonBalance.toFixed(2)),
    totalAportadoUsd: Number(horizonContributed.toFixed(2)),
    totalInteresUsd: Number(totalInteresUsd.toFixed(2)),
    yearsToGoal,
  };
}

export interface MonteCarloPercentilePoint {
  year: number;
  p10Usd: number;
  p25Usd: number;
  p50Usd: number;
  p75Usd: number;
  p90Usd: number;
  capitalAportadoUsd: number;
}

export interface MonteCarloSimulationResult {
  simulations: number;
  seed: number;
  volatilidadAnualPct: number;
  capitalObjetivoUsd: number;
  successGoalAtRetirementPct: number;
  drawdownSurvivalPct: number;
  medianFinalUsd: number;
  p10FinalUsd: number;
  p90FinalUsd: number;
  points: MonteCarloPercentilePoint[];
}

export function calculateRetirementProjection(
  input: RetirementInput
): RetirementResult {
  const swrPct = Math.max(0.5, Math.min(15, Number(input.swrPct) || 4));
  const gastoMensual = Math.max(0, Number(input.gastoMensualObjetivoUsd) || 0);
  const ingresoPasivoExtra = Math.max(
    0,
    Number(input.ingresoPasivoExtraUsd) || 0
  );
  const gastoNetoMensual = Math.max(0, gastoMensual - ingresoPasivoExtra);
  const capitalizacion: RetirementCompounding =
    input.capitalizacion === "ANUAL" ? "ANUAL" : "MENSUAL";
  const capitalObjetivoUsd =
    gastoNetoMensual > 0
      ? Number(((gastoNetoMensual * 12) / (swrPct / 100)).toFixed(2))
      : 0;

  const base = simulateCompound({
    capitalInicialUsd: input.capitalInicialUsd,
    aporteMensualUsd: input.aporteMensualUsd,
    tasaRealAnualPct: input.tasaRealAnualPct,
    anios: input.anios,
    capitalObjetivoUsd,
    swrPct,
    capitalizacion,
  });

  const rentaMensualFinalUsd = Number(
    ((base.capitalFinalUsd * (swrPct / 100)) / 12 + ingresoPasivoExtra).toFixed(2)
  );
  const coveragePct =
    gastoMensual > 0
      ? Number(((rentaMensualFinalUsd / gastoMensual) * 100).toFixed(1))
      : 0;
  const pctInteresSobreFinal =
    base.capitalFinalUsd > 0
      ? Number(((base.totalInteresUsd / base.capitalFinalUsd) * 100).toFixed(1))
      : 0;

  const baseRate = Math.max(0, Number(input.tasaRealAnualPct) || 0);
  const conservativeRate = Math.max(0.5, Number((baseRate - 2).toFixed(2)));
  const optimisticRate = Math.min(30, Number((baseRate + 2).toFixed(2)));

  const buildRow = (
    label: RetirementSensitivityRow["label"],
    rate: number
  ): RetirementSensitivityRow => {
    const sim =
      rate === baseRate
        ? base
        : simulateCompound({
            capitalInicialUsd: input.capitalInicialUsd,
            aporteMensualUsd: input.aporteMensualUsd,
            tasaRealAnualPct: rate,
            anios: input.anios,
            capitalObjetivoUsd,
            swrPct,
            capitalizacion,
          });
    return {
      label,
      tasaRealAnualPct: rate,
      capitalFinalUsd: sim.capitalFinalUsd,
      rentaMensualFinalUsd: Number(
        ((sim.capitalFinalUsd * (swrPct / 100)) / 12).toFixed(2)
      ),
      yearsToGoal: sim.yearsToGoal,
    };
  };

  const sensitivity: RetirementSensitivityRow[] = [
    buildRow("Conservador", conservativeRate),
    buildRow("Base", baseRate),
    buildRow("Optimista", optimisticRate),
  ];

  return {
    capitalFinalUsd: base.capitalFinalUsd,
    totalAportadoUsd: base.totalAportadoUsd,
    totalInteresUsd: base.totalInteresUsd,
    pctInteresSobreFinal,
    capitalObjetivoUsd,
    rentaMensualFinalUsd,
    coveragePct,
    yearsToGoal: base.yearsToGoal,
    reachesGoalInHorizon:
      base.yearsToGoal !== null && base.yearsToGoal <= input.anios,
    points: base.points,
    sensitivity,
  };
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Simulación estocástica Monte Carlo determinística por semilla (por defecto 1.000 trayectorias)
 * para medir riesgo de secuencia de retornos, bandas P10/P50/P90 y tasa de éxito del retiro.
 */
export function simulateRetirementMonteCarlo(
  input: RetirementInput,
  options?: {
    simulations?: number;
    seed?: number;
    drawdownYears?: number;
  }
): MonteCarloSimulationResult {
  const simulations = Math.max(
    100,
    Math.min(2000, Math.round(options?.simulations ?? 1000))
  );
  const seed = options?.seed ?? 20261221;
  const drawdownYears = Math.max(10, Math.min(50, options?.drawdownYears ?? 30));

  const anios = Math.max(1, Math.min(60, Math.round(input.anios || 20)));
  const swrPct = Math.max(0.5, Math.min(15, Number(input.swrPct) || 4));
  const capitalInicial = Math.max(0, Number(input.capitalInicialUsd) || 0);
  const aporteMensual = Math.max(0, Number(input.aporteMensualUsd) || 0);
  const gastoMensual = Math.max(0, Number(input.gastoMensualObjetivoUsd) || 0);
  const ingresoPasivoExtra = Math.max(
    0,
    Number(input.ingresoPasivoExtraUsd) || 0
  );
  const gastoNetoMensual = Math.max(0, gastoMensual - ingresoPasivoExtra);
  const capitalObjetivoUsd =
    gastoNetoMensual > 0
      ? Number(((gastoNetoMensual * 12) / (swrPct / 100)).toFixed(2))
      : 0;

  const muAnnual = (Number(input.tasaRealAnualPct) || 0) / 100;
  const sigmaAnnual = Math.max(
    0,
    Math.min(0.8, (Number(input.volatilidadAnualPct ?? 15) || 0) / 100)
  );
  const dt = 1 / 12;
  const driftMonthly = (muAnnual - 0.5 * sigmaAnnual * sigmaAnnual) * dt;
  const volMonthly = sigmaAnnual * Math.sqrt(dt);

  const rng = createMulberry32(seed);
  const yearlySamples: number[][] = Array.from({ length: anios + 1 }, () => []);
  let reachedGoalCount = 0;
  let survivedDrawdownCount = 0;

  for (let sim = 0; sim < simulations; sim++) {
    let balance = capitalInicial;
    yearlySamples[0].push(balance);

    // Fase 1: Acumulación mensual
    for (let y = 1; y <= anios; y++) {
      for (let m = 0; m < 12; m++) {
        const z = volMonthly > 0 ? nextStandardNormal(rng) : 0;
        const rFactor = Math.exp(driftMonthly + volMonthly * z);
        balance = Math.max(0, (balance + aporteMensual) * rFactor);
      }
      yearlySamples[y].push(balance);
    }

    if (capitalObjetivoUsd <= 0 || balance >= capitalObjetivoUsd) {
      reachedGoalCount++;
    }

    // Fase 2: Retiro sostenible (drawdown real mensual descontando renta pasiva extra)
    if (gastoNetoMensual <= 0) {
      survivedDrawdownCount++;
    } else {
      let retBalance = balance;
      let depleted = false;
      const drawdownMonths = drawdownYears * 12;
      for (let m = 0; m < drawdownMonths; m++) {
        const z = volMonthly > 0 ? nextStandardNormal(rng) : 0;
        const rFactor = Math.exp(driftMonthly + volMonthly * z);
        retBalance = retBalance * rFactor - gastoNetoMensual;
        if (retBalance <= 0) {
          depleted = true;
          break;
        }
      }
      if (!depleted) {
        survivedDrawdownCount++;
      }
    }
  }

  const points: MonteCarloPercentilePoint[] = yearlySamples.map((arr, year) => {
    const sorted = [...arr].sort((a, b) => a - b);
    return {
      year,
      p10Usd: Number(percentile(sorted, 0.1).toFixed(2)),
      p25Usd: Number(percentile(sorted, 0.25).toFixed(2)),
      p50Usd: Number(percentile(sorted, 0.5).toFixed(2)),
      p75Usd: Number(percentile(sorted, 0.75).toFixed(2)),
      p90Usd: Number(percentile(sorted, 0.9).toFixed(2)),
      capitalAportadoUsd: Number(
        (capitalInicial + aporteMensual * 12 * year).toFixed(2)
      ),
    };
  });

  const finalPt = points[points.length - 1];

  return {
    simulations,
    seed,
    volatilidadAnualPct: Number((sigmaAnnual * 100).toFixed(2)),
    capitalObjetivoUsd,
    successGoalAtRetirementPct: Number(
      ((reachedGoalCount / simulations) * 100).toFixed(1)
    ),
    drawdownSurvivalPct: Number(
      ((survivedDrawdownCount / simulations) * 100).toFixed(1)
    ),
    medianFinalUsd: finalPt?.p50Usd ?? 0,
    p10FinalUsd: finalPt?.p10Usd ?? 0,
    p90FinalUsd: finalPt?.p90Usd ?? 0,
    points,
  };
}
