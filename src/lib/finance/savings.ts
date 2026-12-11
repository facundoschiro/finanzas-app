import { isFreeSavingsRescueTransaction } from "@/lib/finance/deficit-compensation";
import { convertAmount, getEffectiveTransactionPeriod } from "@/lib/utils";
import type {
  Currency,
  HouseholdFundSummary,
  SavingsDistributionSlice,
  SavingsGoal,
  SavingsGoalWithMetrics,
  Transaction,
  Workspace,
  WorkspaceSavingsSummary,
} from "@/types/finance";

function roundForCurrency(amount: number, currency: Currency): number {
  if (!Number.isFinite(amount)) return 0;
  return currency === "USD" ? Number(amount.toFixed(2)) : Math.round(amount);
}

/**
 * Convierte un monto entre ARS y USD redondeando según la moneda destino
 * (2 decimales para USD, entero para ARS).
 */
export function convertGoalCurrency(
  amount: number,
  from: Currency,
  to: Currency,
  fxRate: number
): number {
  const safeRate = fxRate > 0 ? fxRate : 1;
  const converted = convertAmount(amount, from, to, safeRate);
  return roundForCurrency(converted, to);
}

/**
 * Calcula cuánto recibe cada objetivo activo según su `porcentaje_asignacion`.
 * Si la suma de porcentajes es <= 100%, respeta los % exactos (dejando el resto libre).
 * Si superara 100% por error de configuración, normaliza proporcionalmente para no exceder `amount`.
 */
export function calculateProportionalDistribution(params: {
  amount: number;
  currency: Currency;
  goals: SavingsGoal[];
  fxRate: number;
}): SavingsDistributionSlice[] {
  const { amount, currency, goals, fxRate } = params;
  const safeFx = fxRate > 0 ? fxRate : 1;
  if (!Number.isFinite(amount) || amount <= 0) return [];

  const eligible = goals.filter(
    (g) => !g.completada && (g.porcentaje_asignacion ?? 0) > 0
  );
  if (eligible.length === 0) return [];

  const sumPct = eligible.reduce(
    (acc, g) => acc + (g.porcentaje_asignacion ?? 0),
    0
  );
  if (sumPct <= 0) return [];

  const divisor = sumPct <= 100 ? 100 : sumPct;

  const slices: SavingsDistributionSlice[] = eligible.map((g) => {
    const pct = g.porcentaje_asignacion ?? 0;
    const portionInInputCurrency = (amount * pct) / divisor;
    const deltaInGoalCurrency = convertGoalCurrency(
      portionInInputCurrency,
      currency,
      g.moneda,
      safeFx
    );
    const deltaUsd = convertGoalCurrency(
      deltaInGoalCurrency,
      g.moneda,
      "USD",
      safeFx
    );
    const deltaArs = convertGoalCurrency(
      deltaInGoalCurrency,
      g.moneda,
      "ARS",
      safeFx
    );

    return {
      goalId: g.id,
      goalName: g.nombre,
      porcentaje: pct,
      deltaInGoalCurrency,
      goalCurrency: g.moneda,
      deltaUsd,
      deltaArs,
    };
  });

  // Si los porcentajes suman exactamente 100% y todos los objetivos elegibles comparten
  // la misma moneda de entrada, ajustamos cualquier centavo de redondeo en el objetivo principal.
  const allSameCurrency = eligible.every((g) => g.moneda === currency);
  if (Math.abs(sumPct - 100) < 0.001 && allSameCurrency && slices.length > 0) {
    const roundedTarget = roundForCurrency(amount, currency);
    const sumAllocated = slices.reduce(
      (acc, s) => acc + s.deltaInGoalCurrency,
      0
    );
    const diff = roundForCurrency(roundedTarget - sumAllocated, currency);
    if (Math.abs(diff) > 0) {
      let topIdx = 0;
      for (let i = 1; i < slices.length; i += 1) {
        if (slices[i].porcentaje > slices[topIdx].porcentaje) {
          topIdx = i;
        }
      }
      const nextVal = Math.max(
        0,
        roundForCurrency(slices[topIdx].deltaInGoalCurrency + diff, currency)
      );
      slices[topIdx] = {
        ...slices[topIdx],
        deltaInGoalCurrency: nextVal,
        deltaUsd: convertGoalCurrency(nextVal, currency, "USD", safeFx),
        deltaArs: convertGoalCurrency(nextVal, currency, "ARS", safeFx),
      };
    }
  }

  return slices.filter((s) => s.deltaInGoalCurrency > 0);
}

/**
 * Resume el patrimonio ahorrado, la asignación en cajitas, el saldo libre por asignar,
 * el ritmo mensual y el tiempo estimado restante para cada objetivo del espacio activo.
 */
export function calculateWorkspaceSavingsSummary(params: {
  workspace: Workspace;
  transactions: Transaction[];
  goals: SavingsGoal[];
  currentFxRate: number;
  currentPeriod: string;
  householdFund?: HouseholdFundSummary;
}): WorkspaceSavingsSummary {
  const {
    workspace,
    transactions,
    goals,
    currentFxRate,
    currentPeriod,
    householdFund,
  } = params;
  const safeFx = currentFxRate > 0 ? currentFxRate : 1;

  const wsGoals = goals.filter((g) => g.workspace_id === workspace.id);
  const wsTransactions = transactions.filter(
    (t) => t.workspace_id === workspace.id
  );

  const goalsUsedUsdRaw = wsGoals.reduce((acc, g) => {
    const used = g.monto_usado ?? 0;
    return acc + convertAmount(used, g.moneda, "USD", safeFx);
  }, 0);

  let freeSavingsRescuedUsdRaw = 0;
  let ahorroHistoricoUsd = 0;
  let ahorroHistoricoArs = 0;
  let patrimonioAhorradoUsd = 0;
  let patrimonioAhorradoArs = 0;

  let ahorroMesActualUsdRaw = 0;
  let ingresosMesActualUsdRaw = 0;
  const savingsByPeriodUsd = new Map<string, number>();

  for (const tx of wsTransactions) {
    const txFx = tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : safeFx;
    const txUsd = tx.moneda === "USD" ? tx.monto : tx.monto / txFx;
    const txPeriod = getEffectiveTransactionPeriod(tx);

    if (tx.tipo === "AHORRO") {
      ahorroHistoricoUsd += txUsd;
      savingsByPeriodUsd.set(
        txPeriod,
        (savingsByPeriodUsd.get(txPeriod) ?? 0) + txUsd
      );
      if (txPeriod === currentPeriod) {
        ahorroMesActualUsdRaw += txUsd;
      }
    } else if (tx.tipo === "INGRESO") {
      if (isFreeSavingsRescueTransaction(tx)) {
        freeSavingsRescuedUsdRaw += txUsd;
      }
      if (txPeriod === currentPeriod) {
        ingresosMesActualUsdRaw += txUsd;
      }
    }
  }

  const totalUsadoUsd = roundForCurrency(
    goalsUsedUsdRaw + freeSavingsRescuedUsdRaw,
    "USD"
  );
  const totalUsadoArs = Math.round(totalUsadoUsd * safeFx);

  ahorroHistoricoUsd = roundForCurrency(ahorroHistoricoUsd, "USD");

  if (workspace.tipo === "SHARED") {
    patrimonioAhorradoUsd = roundForCurrency(
      householdFund?.pozoAcumuladoUsd ?? 0,
      "USD"
    );
    patrimonioAhorradoArs = Math.round(householdFund?.pozoAcumuladoArs ?? 0);
    ahorroHistoricoUsd = roundForCurrency(
      patrimonioAhorradoUsd + totalUsadoUsd,
      "USD"
    );
    ahorroHistoricoArs = Math.round(patrimonioAhorradoArs + totalUsadoArs);
  } else {
    ahorroHistoricoArs = Math.round(ahorroHistoricoUsd * safeFx);
    patrimonioAhorradoUsd = Math.max(
      0,
      roundForCurrency(ahorroHistoricoUsd - totalUsadoUsd, "USD")
    );
    patrimonioAhorradoArs = Math.round(patrimonioAhorradoUsd * safeFx);
  }

  const ahorroMesActualUsd = roundForCurrency(ahorroMesActualUsdRaw, "USD");
  const ahorroMesActualArs = Math.round(ahorroMesActualUsd * safeFx);

  const ahorroObjetivoMesUsd = roundForCurrency(
    ingresosMesActualUsdRaw * (workspace.pct_ahorro / 100),
    "USD"
  );
  const ahorroObjetivoMesArs = Math.round(ahorroObjetivoMesUsd * safeFx);

  let promedioAhorroMensualUsd = ahorroObjetivoMesUsd;
  if (savingsByPeriodUsd.size > 0) {
    const sumPeriods = Array.from(savingsByPeriodUsd.values()).reduce(
      (acc, v) => acc + v,
      0
    );
    promedioAhorroMensualUsd = roundForCurrency(
      sumPeriods / savingsByPeriodUsd.size,
      "USD"
    );
  }

  const baseMonthlyUsd =
    promedioAhorroMensualUsd > 0 ? promedioAhorroMensualUsd : ahorroObjetivoMesUsd;

  const goalsWithMetrics: SavingsGoalWithMetrics[] = wsGoals.map((goal) => {
    const tipoMeta = goal.tipo_meta ?? "OBJETIVO_FIJO";
    const hasFixedTarget =
      tipoMeta !== "LARGO_PLAZO" &&
      goal.monto_objetivo !== null &&
      goal.monto_objetivo > 0;
    const hasOptionalTarget =
      goal.monto_objetivo !== null && goal.monto_objetivo > 0;
    const showProgress =
      hasFixedTarget || (tipoMeta === "LARGO_PLAZO" && hasOptionalTarget);

    const pctProgreso =
      showProgress && goal.monto_objetivo
        ? Math.min(
            100,
            Math.round((goal.monto_asignado / goal.monto_objetivo) * 100)
          )
        : null;

    const faltante =
      showProgress && goal.monto_objetivo
        ? Math.max(
            0,
            roundForCurrency(goal.monto_objetivo - goal.monto_asignado, goal.moneda)
          )
        : null;

    const activePct = !goal.completada ? (goal.porcentaje_asignacion ?? 0) : 0;
    const aporteMensualEstimado =
      activePct > 0 && baseMonthlyUsd > 0
        ? convertGoalCurrency(
            baseMonthlyUsd * (activePct / 100),
            "USD",
            goal.moneda,
            safeFx
          )
        : 0;

    const mesesEstimadosRestantes =
      faltante !== null && faltante > 0 && aporteMensualEstimado > 0
        ? Math.ceil(faltante / aporteMensualEstimado)
        : null;

    const valorUsd = convertGoalCurrency(
      goal.monto_asignado,
      goal.moneda,
      "USD",
      safeFx
    );
    const valorArs = convertGoalCurrency(
      goal.monto_asignado,
      goal.moneda,
      "ARS",
      safeFx
    );

    return {
      goal,
      pctProgreso,
      faltante,
      aporteMensualEstimado,
      mesesEstimadosRestantes,
      valorUsd,
      valorArs,
    };
  });

  const totalAsignadoUsd = roundForCurrency(
    goalsWithMetrics.reduce((acc, g) => acc + g.valorUsd, 0),
    "USD"
  );
  const totalAsignadoArs = Math.round(
    goalsWithMetrics.reduce((acc, g) => acc + g.valorArs, 0)
  );

  const libreSinAsignarUsd = roundForCurrency(
    patrimonioAhorradoUsd - totalAsignadoUsd,
    "USD"
  );
  const libreSinAsignarArs = Math.round(patrimonioAhorradoArs - totalAsignadoArs);

  const porcentajeTotalAsignado = Number(
    wsGoals
      .filter((g) => !g.completada)
      .reduce((acc, g) => acc + (g.porcentaje_asignacion ?? 0), 0)
      .toFixed(2)
  );

  return {
    ahorroHistoricoUsd,
    ahorroHistoricoArs,
    totalUsadoUsd,
    totalUsadoArs,
    patrimonioAhorradoUsd,
    patrimonioAhorradoArs,
    totalAsignadoUsd,
    totalAsignadoArs,
    libreSinAsignarUsd,
    libreSinAsignarArs,
    porcentajeTotalAsignado,
    ahorroMesActualUsd,
    ahorroMesActualArs,
    ahorroObjetivoMesUsd,
    ahorroObjetivoMesArs,
    promedioAhorroMensualUsd,
    goalsWithMetrics,
  };
}
