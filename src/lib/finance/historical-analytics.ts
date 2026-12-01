import { toArs, toUsd } from "@/lib/finance/budget";
import {
  addMonthsToPeriod,
  formatPeriodLabel,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  Category,
  CreditCard,
  Currency,
  HistoricalValuationMode,
  InflationRate,
  Installment,
  InstallmentPlan,
  Matrix2x2Breakdown,
  Transaction,
  Workspace,
} from "@/types/finance";

export type HistoricalQuadrantKey =
  | "FIJO_NECESARIO"
  | "FIJO_EVITABLE"
  | "VAR_NECESARIO"
  | "VAR_EVITABLE";

export interface HistoricalExpenseDetailItem {
  id: string;
  source: "TRANSACTION" | "INSTALLMENT" | "CARD_TAX";
  sourceId: string;
  descripcion: string;
  periodo: string;
  fecha: string;
  montoOriginal: number;
  moneda: Currency;
  montoValuado: number;
  montoUsd: number;
  categoryId: string;
  categoryName: string;
  es_fijo: boolean;
  es_necesario: boolean;
  quadrant: HistoricalQuadrantKey;
  cardName?: string;
  cuotaLabel?: string;
}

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
  expenseItems: HistoricalExpenseDetailItem[];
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
  cards?: CreditCard[];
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
    cards = [],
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
  const cardMap = new Map(cards.map((c) => [c.id, c]));
  const roundVal = (n: number) =>
    valuationMode === "USD_CONSTANTE" ? Number(n.toFixed(2)) : Math.round(n);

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
  const expenseItems: HistoricalExpenseDetailItem[] = [];
  let evitablesUsd = 0;

  const getQuadrantKey = (
    esFijo: boolean,
    esNecesario: boolean
  ): HistoricalQuadrantKey => {
    if (esNecesario) {
      return esFijo ? "FIJO_NECESARIO" : "VAR_NECESARIO";
    }
    return esFijo ? "FIJO_EVITABLE" : "VAR_EVITABLE";
  };

  const addToCategory = (
    categoryId: string | null,
    val: number,
    usd: number,
    specialCardTax = false
  ): { key: string; nombre: string } => {
    const key = specialCardTax ? "card_tax" : (categoryId ?? "general");
    const cat = !specialCardTax && categoryId ? catMap.get(categoryId) : null;
    const nombre = specialCardTax
      ? "Impuestos y cargos tarjeta"
      : (cat?.nombre ?? "General / Otros");
    const color = specialCardTax ? "#0ea5e9" : (cat?.color ?? "#64748b");
    const prev = categoryAgg.get(key) ?? {
      nombre,
      color,
      total: 0,
      totalUsd: 0,
    };
    prev.total += val;
    prev.totalUsd += usd;
    categoryAgg.set(key, prev);
    return { key, nombre };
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
      const catMeta = addToCategory(tx.category_id, val, usd);
      expenseItems.push({
        id: tx.id,
        source: "TRANSACTION",
        sourceId: tx.id,
        descripcion: tx.descripcion,
        periodo: p,
        fecha: tx.fecha,
        montoOriginal: tx.monto,
        moneda: tx.moneda,
        montoValuado: roundVal(val),
        montoUsd: Number(usd.toFixed(2)),
        categoryId: catMeta.key,
        categoryName: catMeta.nombre,
        es_fijo: tx.es_fijo,
        es_necesario: tx.es_necesario,
        quadrant: getQuadrantKey(tx.es_fijo, tx.es_necesario),
      });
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
    const planEsFijo = Boolean(plan.es_fijo);
    bucket.egresos += val;
    if (plan.es_necesario) {
      if (planEsFijo) bucket.matrix2x2.fijoNecesario += val;
      else bucket.matrix2x2.variableNecesario += val;
    } else {
      evitablesUsd += usd;
      if (planEsFijo) bucket.matrix2x2.fijoEvitable += val;
      else bucket.matrix2x2.variableEvitable += val;
    }
    const catMeta = addToCategory(plan.category_id, val, usd);
    const cardName = cardMap.get(plan.card_id)?.nombre ?? "Tarjeta";
    expenseItems.push({
      id: inst.id,
      source: "INSTALLMENT",
      sourceId: plan.id,
      descripcion: plan.descripcion,
      periodo: inst.periodo_resumen,
      fecha: plan.fecha_compra,
      montoOriginal: inst.monto_cuota,
      moneda: plan.moneda,
      montoValuado: roundVal(val),
      montoUsd: Number(usd.toFixed(2)),
      categoryId: catMeta.key,
      categoryName: catMeta.nombre,
      es_fijo: planEsFijo,
      es_necesario: plan.es_necesario,
      quadrant: getQuadrantKey(planEsFijo, plan.es_necesario),
      cardName,
      cuotaLabel: `${inst.numero_cuota}/${plan.cantidad_cuotas}`,
    });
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
    const catMeta = addToCategory(null, val, usd, true);
    const cardName = cardMap.get(ov.card_id)?.nombre ?? "Tarjeta";
    expenseItems.push({
      id: `tax-${ov.id}`,
      source: "CARD_TAX",
      sourceId: ov.id,
      descripcion: `Impuestos y cargos resumen (${cardName})`,
      periodo: ov.periodo,
      fecha: ov.fecha_vencimiento_real ?? `${ov.periodo}-10`,
      montoOriginal: ov.impuestos_resumen_ars,
      moneda: "ARS",
      montoValuado: roundVal(val),
      montoUsd: Number(usd.toFixed(2)),
      categoryId: catMeta.key,
      categoryName: catMeta.nombre,
      es_fijo: true,
      es_necesario: true,
      quadrant: "FIJO_NECESARIO",
      cardName,
    });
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
    expenseItems: expenseItems.sort(
      (a, b) =>
        b.montoValuado - a.montoValuado ||
        b.fecha.localeCompare(a.fecha) ||
        a.id.localeCompare(b.id)
    ),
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
