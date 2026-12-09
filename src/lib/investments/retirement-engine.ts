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

export function calculateRetirementProjection(
  input: RetirementInput
): RetirementResult {
  const swrPct = Math.max(0.5, Math.min(15, Number(input.swrPct) || 4));
  const gastoMensual = Math.max(0, Number(input.gastoMensualObjetivoUsd) || 0);
  const capitalizacion: RetirementCompounding =
    input.capitalizacion === "ANUAL" ? "ANUAL" : "MENSUAL";
  const capitalObjetivoUsd =
    gastoMensual > 0 ? Number(((gastoMensual * 12) / (swrPct / 100)).toFixed(2)) : 0;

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
    ((base.capitalFinalUsd * (swrPct / 100)) / 12).toFixed(2)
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
