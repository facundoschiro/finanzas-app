import { toArs, toUsd } from "@/lib/finance/budget";
import {
  addMonthsToPeriod,
  formatPeriodLabel,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  Category,
  HistoricalValuationMode,
  InflationRate,
  Installment,
  InstallmentPlan,
  Matrix2x2Breakdown,
  Transaction,
  Workspace,
} from "@/types/finance";

export interface HistoricalMonthPoint {
  periodo: string;
  label: string;
  ingresos: number;
  egresos: number;
  ahorro: number;
  saldoNeto: number;
  tasaAhorroPct: number;
  ipcMensualPct: number;
  factorAjusteIpc: number;
  matrix2x2: Matrix2x2Breakdown;
}

export interface HistoricalCategoryTotal {
  categoryId: string;
  nombre: string;
  color: string;
  total: number;
  totalUsd: number;
  pctDelGasto: number;
}

export interface HistoricalAnalyticsResult {
  valuationMode: HistoricalValuationMode;
  displayCurrency: "ARS" | "USD";
  startPeriod: string;
  endPeriod: string;
  inflacionAcumuladaPct: number;
  months: HistoricalMonthPoint[];
  totals: {
    ingresos: number;
    egresos: number;
    ahorro: number;
    tasaAhorroPromedioPct: number;
    saldoNeto: number;
    evitablesTotal: number;
    evitablesPctDelGasto: number;
    evitablesUsd: number;
  };
  quadrantTotals: Matrix2x2Breakdown;
  categoryTotals: HistoricalCategoryTotal[];
}

export function enumeratePeriodsBetween(startPeriod: string, endPeriod: string): string[] {
  if (!startPeriod || !endPeriod || startPeriod > endPeriod) return [];
  const result: string[] = [];
  let cursor = startPeriod;
  let guard = 0;
  while (cursor <= endPeriod && guard < 120) {
    result.push(cursor);
    if (cursor === endPeriod) break;
    cursor = addMonthsToPeriod(cursor, 1);
    guard += 1;
  }
  return result;
}

export function buildCumulativeInflationFactors(params: {
  periods: string[];
  inflationRates: InflationRate[];
  fallbackMonthlyPct?: number;
}): Map<string, number> {
  const { periods, inflationRates, fallbackMonthlyPct = 2.5 } = params;
  const ipcMap = new Map(inflationRates.map((r) => [r.periodo, r.ipc_mensual_pct]));
  const factors = new Map<string, number>();

  if (periods.length === 0) return factors;

  let cumulativeFactor = 1;
  factors.set(periods[periods.length - 1], 1);

  for (let i = periods.length - 2; i >= 0; i--) {
    const nextPeriod = periods[i + 1];
    const nextIpc = ipcMap.get(nextPeriod) ?? fallbackMonthlyPct;
    cumulativeFactor = cumulativeFactor * (1 + Math.max(-20, nextIpc) / 100);
    factors.set(periods[i], cumulativeFactor);
  }

  return factors;
}

export function calculateHistoricalAnalytics(params: {
  workspace: Workspace;
  transactions: Transaction[];
  plans: InstallmentPlan[];
  installments: Installment[];
  categories: Category[];
  statementOverrides?: CardStatementOverride[];
  inflationRates: InflationRate[];
  startPeriod: string;
  endPeriod: string;
  valuationMode: HistoricalValuationMode;
  currentFxRate: number;
}): HistoricalAnalyticsResult {
  const {
    workspace,
    transactions,
    plans,
    installments,
    categories,
    statementOverrides = [],
    inflationRates,
    startPeriod,
    endPeriod,
    valuationMode,
    currentFxRate,
  } = params;

  const periods = enumeratePeriodsBetween(startPeriod, endPeriod);
  const ipcMap = new Map(inflationRates.map((r) => [r.periodo, r.ipc_mensual_pct]));
  const factorsMap = buildCumulativeInflationFactors({ periods, inflationRates });
  const planMap = new Map(
    plans.filter((p) => p.workspace_id === workspace.id).map((p) => [p.id, p])
  );
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const convertValue = (
    amount: number,
    moneda: "ARS" | "USD",
    fxSnapshot: number,
    period: string
  ): { val: number; usd: number } => {
    const safeRate = fxSnapshot > 0 ? fxSnapshot : currentFxRate;
    const usd = toUsd(amount, moneda, safeRate);
    if (valuationMode === "USD_CONSTANTE") {
      return { val: usd, usd };
    }
    const arsNominal = toArs(amount, moneda, safeRate);
    if (valuationMode === "ARS_REAL_HOY") {
      const factor = factorsMap.get(period) ?? 1;
      return { val: arsNominal * factor, usd };
    }
    return { val: arsNominal, usd };
  };

  type Bucket = {
    ingresos: number;
    egresos: number;
    ahorro: number;
    matrix2x2: Matrix2x2Breakdown;
  };
  const buckets = new Map<string, Bucket>();
  for (const p of periods) {
    buckets.set(p, {
      ingresos: 0,
      egresos: 0,
      ahorro: 0,
      matrix2x2: {
        fijoNecesario: 0,
        fijoEvitable: 0,
        variableNecesario: 0,
        variableEvitable: 0,
      },
    });
  }

  const categoryAgg = new Map<
    string,
    { nombre: string; color: string; total: number; totalUsd: number }
  >();
  let evitablesUsd = 0;

  const addToCategory = (
    categoryId: string | null,
    val: number,
    usd: number
  ) => {
    const key = categoryId ?? "general";
    const cat = categoryId ? catMap.get(categoryId) : null;
    const prev = categoryAgg.get(key) ?? {
      nombre: cat?.nombre ?? "General / Otros",
      color: cat?.color ?? "#64748b",
      total: 0,
      totalUsd: 0,
    };
    prev.total += val;
    prev.totalUsd += usd;
    categoryAgg.set(key, prev);
  };

  for (const tx of transactions) {
    if (tx.workspace_id !== workspace.id) continue;
    const p = getEffectiveTransactionPeriod(tx);
    const bucket = buckets.get(p);
    if (!bucket) continue;

    const { val, usd } = convertValue(tx.monto, tx.moneda, tx.fx_rate_snapshot, p);
    if (tx.tipo === "INGRESO") {
      bucket.ingresos += val;
    } else if (tx.tipo === "AHORRO") {
      bucket.ahorro += val;
    } else {
      bucket.egresos += val;
      if (tx.es_necesario) {
        if (tx.es_fijo) bucket.matrix2x2.fijoNecesario += val;
        else bucket.matrix2x2.variableNecesario += val;
      } else {
        evitablesUsd += usd;
        if (tx.es_fijo) bucket.matrix2x2.fijoEvitable += val;
        else bucket.matrix2x2.variableEvitable += val;
      }
      addToCategory(tx.category_id, val, usd);
    }
  }

  for (const inst of installments) {
    const plan = planMap.get(inst.plan_id);
    if (!plan) continue;
    const bucket = buckets.get(inst.periodo_resumen);
    if (!bucket) continue;

    const rate =
      inst.estado === "PAGADA" && inst.fx_rate_snapshot
        ? inst.fx_rate_snapshot
        : currentFxRate;
    const { val, usd } = convertValue(
      inst.monto_cuota,
      plan.moneda,
      rate,
      inst.periodo_resumen
    );
    bucket.egresos += val;
    if (plan.es_necesario) {
      bucket.matrix2x2.variableNecesario += val;
    } else {
      evitablesUsd += usd;
      bucket.matrix2x2.variableEvitable += val;
    }
    addToCategory(plan.category_id, val, usd);
  }

  for (const ov of statementOverrides) {
    if (ov.workspace_id !== workspace.id || ov.impuestos_resumen_ars <= 0) continue;
    const bucket = buckets.get(ov.periodo);
    if (!bucket) continue;
    const { val, usd } = convertValue(
      ov.impuestos_resumen_ars,
      "ARS",
      currentFxRate,
      ov.periodo
    );
    bucket.egresos += val;
    bucket.matrix2x2.fijoNecesario += val;
    addToCategory(null, val, usd);
  }

  let totalIngresos = 0;
  let totalEgresos = 0;
  let totalAhorro = 0;
  const quadrantTotals: Matrix2x2Breakdown = {
    fijoNecesario: 0,
    fijoEvitable: 0,
    variableNecesario: 0,
    variableEvitable: 0,
  };

  const roundVal = (n: number) =>
    valuationMode === "USD_CONSTANTE" ? Number(n.toFixed(2)) : Math.round(n);

  const months: HistoricalMonthPoint[] = periods.map((p) => {
    const b = buckets.get(p)!;
    totalIngresos += b.ingresos;
    totalEgresos += b.egresos;
    totalAhorro += b.ahorro;

    quadrantTotals.fijoNecesario += b.matrix2x2.fijoNecesario;
    quadrantTotals.fijoEvitable += b.matrix2x2.fijoEvitable;
    quadrantTotals.variableNecesario += b.matrix2x2.variableNecesario;
    quadrantTotals.variableEvitable += b.matrix2x2.variableEvitable;

    return {
      periodo: p,
      label: formatPeriodLabel(p),
      ingresos: roundVal(b.ingresos),
      egresos: roundVal(b.egresos),
      ahorro: roundVal(b.ahorro),
      saldoNeto: roundVal(b.ingresos - b.egresos - b.ahorro),
      tasaAhorroPct:
        b.ingresos > 0 ? Number(((b.ahorro / b.ingresos) * 100).toFixed(1)) : 0,
      ipcMensualPct: ipcMap.get(p) ?? 2.5,
      factorAjusteIpc: Number((factorsMap.get(p) ?? 1).toFixed(4)),
      matrix2x2: {
        fijoNecesario: roundVal(b.matrix2x2.fijoNecesario),
        fijoEvitable: roundVal(b.matrix2x2.fijoEvitable),
        variableNecesario: roundVal(b.matrix2x2.variableNecesario),
        variableEvitable: roundVal(b.matrix2x2.variableEvitable),
      },
    };
  });

  const evitablesTotal =
    quadrantTotals.fijoEvitable + quadrantTotals.variableEvitable;
  const firstFactor = periods.length > 0 ? (factorsMap.get(periods[0]) ?? 1) : 1;
  const inflacionAcumuladaPct = Number(((firstFactor - 1) * 100).toFixed(1));

  const categoryTotals: HistoricalCategoryTotal[] = Array.from(
    categoryAgg.entries()
  )
    .map(([categoryId, data]) => ({
      categoryId,
      nombre: data.nombre,
      color: data.color,
      total: roundVal(data.total),
      totalUsd: Number(data.totalUsd.toFixed(2)),
      pctDelGasto:
        totalEgresos > 0
          ? Number(((data.total / totalEgresos) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.total - a.total);

  return {
    valuationMode,
    displayCurrency: valuationMode === "USD_CONSTANTE" ? "USD" : "ARS",
    startPeriod,
    endPeriod,
    inflacionAcumuladaPct,
    months,
    totals: {
      ingresos: roundVal(totalIngresos),
      egresos: roundVal(totalEgresos),
      ahorro: roundVal(totalAhorro),
      tasaAhorroPromedioPct:
        totalIngresos > 0
          ? Number(((totalAhorro / totalIngresos) * 100).toFixed(1))
          : 0,
      saldoNeto: roundVal(totalIngresos - totalEgresos - totalAhorro),
      evitablesTotal: roundVal(evitablesTotal),
      evitablesPctDelGasto:
        totalEgresos > 0
          ? Number(((evitablesTotal / totalEgresos) * 100).toFixed(1))
          : 0,
      evitablesUsd: Number(evitablesUsd.toFixed(2)),
    },
    quadrantTotals: {
      fijoNecesario: roundVal(quadrantTotals.fijoNecesario),
      fijoEvitable: roundVal(quadrantTotals.fijoEvitable),
      variableNecesario: roundVal(quadrantTotals.variableNecesario),
      variableEvitable: roundVal(quadrantTotals.variableEvitable),
    },
    categoryTotals,
  };
}

export interface ItemInflationEvolutionResult {
  hasComparison: boolean;
  firstPeriod: string | null;
  lastPeriod: string | null;
  firstArsNominal: number;
  lastArsNominal: number;
  firstArsRealHoy: number;
  firstUsd: number;
  lastUsd: number;
  variacionNominalPct: number;
  variacionRealIpcPct: number;
  variacionUsdPct: number;
  inflacionPeriodoPct: number;
  series: Array<{
    periodo: string;
    label: string;
    arsNominal: number;
    arsRealHoy: number;
    usd: number;
    count: number;
  }>;
}

export function calculateItemInflationEvolution(params: {
  workspace: Workspace;
  transactions: Transaction[];
  plans: InstallmentPlan[];
  installments: Installment[];
  inflationRates: InflationRate[];
  startPeriod: string;
  endPeriod: string;
  currentFxRate: number;
  categoryId?: string | null;
  searchQuery?: string;
}): ItemInflationEvolutionResult {
  const {
    workspace,
    transactions,
    plans,
    installments,
    inflationRates,
    startPeriod,
    endPeriod,
    currentFxRate,
    categoryId,
    searchQuery,
  } = params;

  const q = (searchQuery ?? "").trim().toLowerCase();
  const periods = enumeratePeriodsBetween(startPeriod, endPeriod);
  const factorsMap = buildCumulativeInflationFactors({ periods, inflationRates });
  const planMap = new Map(
    plans.filter((p) => p.workspace_id === workspace.id).map((p) => [p.id, p])
  );

  const buckets = new Map<string, { ars: number; usd: number; count: number }>();

  const matches = (desc: string, catId: string | null) => {
    if (categoryId && catId !== categoryId) return false;
    if (q && !desc.toLowerCase().includes(q)) return false;
    return Boolean(categoryId || q);
  };

  for (const tx of transactions) {
    if (tx.workspace_id !== workspace.id) continue;
    const p = getEffectiveTransactionPeriod(tx);
    if (p < startPeriod || p > endPeriod) continue;
    if (!matches(tx.descripcion, tx.category_id)) continue;

    const safeRate = tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : currentFxRate;
    const ars = toArs(tx.monto, tx.moneda, safeRate);
    const usd = toUsd(tx.monto, tx.moneda, safeRate);
    const prev = buckets.get(p) ?? { ars: 0, usd: 0, count: 0 };
    prev.ars += ars;
    prev.usd += usd;
    prev.count += 1;
    buckets.set(p, prev);
  }

  for (const inst of installments) {
    const plan = planMap.get(inst.plan_id);
    if (!plan) continue;
    const p = inst.periodo_resumen;
    if (p < startPeriod || p > endPeriod) continue;
    if (!matches(plan.descripcion, plan.category_id)) continue;

    const rate =
      inst.estado === "PAGADA" && inst.fx_rate_snapshot
        ? inst.fx_rate_snapshot
        : currentFxRate;
    const ars = toArs(inst.monto_cuota, plan.moneda, rate);
    const usd = toUsd(inst.monto_cuota, plan.moneda, rate);
    const prev = buckets.get(p) ?? { ars: 0, usd: 0, count: 0 };
    prev.ars += ars;
    prev.usd += usd;
    prev.count += 1;
    buckets.set(p, prev);
  }

  const activePeriods = periods.filter((p) => buckets.has(p));
  const series = activePeriods.map((p) => {
    const b = buckets.get(p)!;
    const factor = factorsMap.get(p) ?? 1;
    return {
      periodo: p,
      label: formatPeriodLabel(p),
      arsNominal: Math.round(b.ars),
      arsRealHoy: Math.round(b.ars * factor),
      usd: Number(b.usd.toFixed(2)),
      count: b.count,
    };
  });

  if (series.length < 2) {
    const single = series[0];
    return {
      hasComparison: false,
      firstPeriod: single?.periodo ?? null,
      lastPeriod: single?.periodo ?? null,
      firstArsNominal: single?.arsNominal ?? 0,
      lastArsNominal: single?.arsNominal ?? 0,
      firstArsRealHoy: single?.arsRealHoy ?? 0,
      firstUsd: single?.usd ?? 0,
      lastUsd: single?.usd ?? 0,
      variacionNominalPct: 0,
      variacionRealIpcPct: 0,
      variacionUsdPct: 0,
      inflacionPeriodoPct: 0,
      series,
    };
  }

  const first = series[0];
  const last = series[series.length - 1];

  const factorBetween =
    (factorsMap.get(first.periodo) ?? 1) / (factorsMap.get(last.periodo) ?? 1);
  const firstAdjustedToLast = first.arsNominal * factorBetween;

  const variacionNominalPct =
    first.arsNominal > 0
      ? Number(
          (((last.arsNominal - first.arsNominal) / first.arsNominal) * 100).toFixed(1)
        )
      : 0;
  const variacionRealIpcPct =
    firstAdjustedToLast > 0
      ? Number(
          (
            ((last.arsNominal - firstAdjustedToLast) / firstAdjustedToLast) *
            100
          ).toFixed(1)
        )
      : 0;
  const variacionUsdPct =
    first.usd > 0
      ? Number((((last.usd - first.usd) / first.usd) * 100).toFixed(1))
      : 0;

  return {
    hasComparison: true,
    firstPeriod: first.periodo,
    lastPeriod: last.periodo,
    firstArsNominal: first.arsNominal,
    lastArsNominal: last.arsNominal,
    firstArsRealHoy: Math.round(firstAdjustedToLast),
    firstUsd: first.usd,
    lastUsd: last.usd,
    variacionNominalPct,
    variacionRealIpcPct,
    variacionUsdPct,
    inflacionPeriodoPct: Number(((factorBetween - 1) * 100).toFixed(1)),
    series,
  };
}
