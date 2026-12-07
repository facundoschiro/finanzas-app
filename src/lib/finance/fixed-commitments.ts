import {
  addMonthsToPeriod,
  convertAmount,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  BaseIncomeSourceKind,
  Category,
  Currency,
  EstimatedFixedCommitmentItem,
  FutureCommitmentPoint,
  FutureCommitmentsWithFixedSummary,
  FutureCommitmentWithFixedPoint,
  Installment,
  InstallmentPlan,
  RecurringTemplate,
  Transaction,
} from "@/types/finance";

interface HistoricalFixedCandidate {
  id: string;
  periodo: string;
  descripcion: string;
  categoryId: string | null;
  montoArs: number;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Estimates monthly fixed commitments combining active recurring templates (Layer 1)
 * with strictly `es_fijo === true` historical expenses grouped by category per month (Layer 2),
 * and projects 12 months alongside card installments and estimated free cashflow.
 */
export function calculateFutureCommitmentsWithFixed(params: {
  workspaceId: string;
  startPeriod: string;
  currentFxRate: number;
  futureCommitments: FutureCommitmentPoint[];
  recurringTemplates: RecurringTemplate[];
  transactions: Transaction[];
  plans: InstallmentPlan[];
  installments: Installment[];
  categories: Category[];
}): FutureCommitmentsWithFixedSummary {
  const {
    workspaceId,
    startPeriod,
    currentFxRate,
    futureCommitments,
    recurringTemplates,
    transactions,
    plans,
    installments,
    categories,
  } = params;

  const fx = currentFxRate > 0 ? currentFxRate : 1;
  const minPeriod = addMonthsToPeriod(startPeriod, -11);

  const categoryNameById = new Map<string, string>(
    categories.map((c) => [c.id, c.nombre])
  );
  const wsPlansById = new Map<string, InstallmentPlan>();
  for (const plan of plans) {
    if (plan.workspace_id === workspaceId) {
      wsPlansById.set(plan.id, plan);
    }
  }

  // Layer 1: Active EGRESO recurring templates with explicit monthly amounts
  const activeTemplates = recurringTemplates.filter(
    (t) =>
      t.workspace_id === workspaceId &&
      t.activo &&
      t.tipo === "EGRESO" &&
      t.monto > 0
  );

  const templateEntries = activeTemplates.map((tpl) => {
    const montoMensualArs = convertAmount(
      tpl.monto,
      tpl.moneda as Currency,
      "ARS",
      fx
    );
    return {
      tpl,
      normDesc: normalizeText(tpl.descripcion),
      montoMensualArs,
      item: {
        key: `tpl-${tpl.id}`,
        label: tpl.descripcion,
        categoryId: tpl.category_id,
        source: "RECURRING_TEMPLATE" as const,
        montoMensualArs: Math.round(montoMensualArs),
        montoMensualUsd: Number((montoMensualArs / fx).toFixed(2)),
      } satisfies EstimatedFixedCommitmentItem,
    };
  });

  // Collect up to 3 most recent active expense periods in [minPeriod .. startPeriod]
  const activeExpensePeriods = new Set<string>();
  const wsTransactions = transactions.filter(
    (tx) => tx.workspace_id === workspaceId
  );

  for (const tx of wsTransactions) {
    if (tx.tipo !== "EGRESO" || tx.monto <= 0) continue;
    const p = getEffectiveTransactionPeriod(tx);
    if (p >= minPeriod && p <= startPeriod) {
      activeExpensePeriods.add(p);
    }
  }

  for (const inst of installments) {
    const plan = wsPlansById.get(inst.plan_id);
    if (!plan || plan.cantidad_cuotas !== 1 || inst.monto_cuota <= 0) continue;
    if (inst.periodo_resumen >= minPeriod && inst.periodo_resumen <= startPeriod) {
      activeExpensePeriods.add(inst.periodo_resumen);
    }
  }

  const samplePeriods = Array.from(activeExpensePeriods)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 3);
  const samplePeriodsSet = new Set(samplePeriods);

  // Layer 2 candidates: strictly es_fijo === true expenses (excluding 2+ installment plans)
  const candidatesByPeriod = new Map<string, HistoricalFixedCandidate[]>();
  const pushCandidate = (candidate: HistoricalFixedCandidate) => {
    const list = candidatesByPeriod.get(candidate.periodo);
    if (list) list.push(candidate);
    else candidatesByPeriod.set(candidate.periodo, [candidate]);
  };

  for (const tx of wsTransactions) {
    if (tx.tipo !== "EGRESO" || tx.es_fijo !== true || tx.monto <= 0) {
      continue;
    }
    const p = getEffectiveTransactionPeriod(tx);
    if (!samplePeriodsSet.has(p)) continue;

    pushCandidate({
      id: `tx-${tx.id}`,
      periodo: p,
      descripcion: tx.descripcion,
      categoryId: tx.category_id,
      montoArs: convertAmount(tx.monto, tx.moneda as Currency, "ARS", fx),
    });
  }

  for (const inst of installments) {
    const plan = wsPlansById.get(inst.plan_id);
    if (
      !plan ||
      plan.cantidad_cuotas !== 1 ||
      plan.es_fijo !== true ||
      inst.monto_cuota <= 0
    ) {
      continue;
    }
    if (!samplePeriodsSet.has(inst.periodo_resumen)) continue;

    pushCandidate({
      id: `inst-${inst.id}`,
      periodo: inst.periodo_resumen,
      descripcion: plan.descripcion,
      categoryId: plan.category_id,
      montoArs: convertAmount(inst.monto_cuota, plan.moneda as Currency, "ARS", fx),
    });
  }

  // Deduplicate active templates 1-to-1 per sample month before category grouping
  const consumedCandidateIds = new Set<string>();
  for (const period of samplePeriods) {
    const candidates = candidatesByPeriod.get(period) ?? [];
    for (const entry of templateEntries) {
      let matchedId: string | null = null;

      // Priority 1: description exact/substring match
      for (const cand of candidates) {
        if (consumedCandidateIds.has(cand.id)) continue;
        const candNorm = normalizeText(cand.descripcion);
        if (!entry.normDesc || !candNorm) continue;
        if (
          candNorm === entry.normDesc ||
          (Math.min(candNorm.length, entry.normDesc.length) >= 4 &&
            (candNorm.includes(entry.normDesc) ||
              entry.normDesc.includes(candNorm)))
        ) {
          matchedId = cand.id;
          break;
        }
      }

      // Priority 2: same non-null category and amount within +/- 15%
      if (!matchedId && entry.tpl.category_id && entry.montoMensualArs > 0) {
        let bestDiff = Infinity;
        for (const cand of candidates) {
          if (consumedCandidateIds.has(cand.id)) continue;
          if (cand.categoryId !== entry.tpl.category_id) continue;
          const relDiff =
            Math.abs(cand.montoArs - entry.montoMensualArs) /
            entry.montoMensualArs;
          if (relDiff <= 0.15 && relDiff < bestDiff) {
            bestDiff = relDiff;
            matchedId = cand.id;
          }
        }
      }

      if (matchedId) {
        consumedCandidateIds.add(matchedId);
      }
    }
  }

  // Aggregate remaining unconsumed fixed items by category within each month, then average
  const categoryMonthlyTotals = new Map<string, Map<string, number>>();
  for (const period of samplePeriods) {
    const candidates = candidatesByPeriod.get(period) ?? [];
    for (const cand of candidates) {
      if (consumedCandidateIds.has(cand.id)) continue;
      const catKey = cand.categoryId ?? "general";
      let byPeriod = categoryMonthlyTotals.get(catKey);
      if (!byPeriod) {
        byPeriod = new Map<string, number>();
        categoryMonthlyTotals.set(catKey, byPeriod);
      }
      byPeriod.set(period, (byPeriod.get(period) ?? 0) + cand.montoArs);
    }
  }

  const categoryAvgItems: EstimatedFixedCommitmentItem[] = [];
  for (const [catKey, byPeriod] of categoryMonthlyTotals.entries()) {
    const monthsSampled = byPeriod.size;
    if (monthsSampled === 0) continue;
    let sumArs = 0;
    for (const monthVal of byPeriod.values()) {
      sumArs += monthVal;
    }
    const avgArs = sumArs / monthsSampled;
    const roundedArs = Math.round(avgArs);
    if (roundedArs <= 0) continue;

    categoryAvgItems.push({
      key: `cat-${catKey}`,
      label:
        catKey === "general"
          ? "General / Otros"
          : (categoryNameById.get(catKey) ?? "Categoría"),
      categoryId: catKey === "general" ? null : catKey,
      source: "FIXED_CATEGORY_AVG",
      montoMensualArs: roundedArs,
      montoMensualUsd: Number((avgArs / fx).toFixed(2)),
      monthsSampled,
    });
  }

  const items: EstimatedFixedCommitmentItem[] = [
    ...templateEntries.map((e) => e.item),
    ...categoryAvgItems,
  ].sort((a, b) => b.montoMensualArs - a.montoMensualArs);

  const totalMensualFijosArs = Math.round(
    items.reduce((acc, item) => acc + item.montoMensualArs, 0)
  );
  const totalMensualFijosUsd = Number((totalMensualFijosArs / fx).toFixed(2));

  // Estimated monthly base income:
  // Priority 1: INGRESO classified under "Sueldo y Honorarios" (excludes one-off transfers/gifts/reimbursements)
  // Priority 2: Fallback to INGRESO whose description mentions sueldo/haberes/honorarios/salario
  // Priority 3: Fallback to all INGRESO in the latest active income period <= startPeriod
  const salaryCategoryIds = new Set<string>(
    categories
      .filter((c) => c.id === "cat-sueldo" || /sueldo|honorar/i.test(c.nombre))
      .map((c) => c.id)
  );
  const isSalaryDescription = (desc: string) =>
    /\b(sueldo|haberes|honorarios?|salario)\b/i.test(normalizeText(desc));

  const windowIncomes = wsTransactions.filter((tx) => {
    if (tx.tipo !== "INGRESO" || tx.monto <= 0) return false;
    const p = getEffectiveTransactionPeriod(tx);
    return p >= minPeriod && p <= startPeriod;
  });

  const salaryCategoryIncomes = windowIncomes.filter(
    (tx) => tx.category_id !== null && salaryCategoryIds.has(tx.category_id)
  );
  const salaryKeywordIncomes =
    salaryCategoryIncomes.length === 0
      ? windowIncomes.filter((tx) => isSalaryDescription(tx.descripcion))
      : [];

  let incomeSourceKind: BaseIncomeSourceKind = "NONE";
  let selectedIncomePool: Transaction[] = [];
  if (salaryCategoryIncomes.length > 0) {
    incomeSourceKind = "SALARY_CATEGORY";
    selectedIncomePool = salaryCategoryIncomes;
  } else if (salaryKeywordIncomes.length > 0) {
    incomeSourceKind = "SALARY_KEYWORD";
    selectedIncomePool = salaryKeywordIncomes;
  } else if (windowIncomes.length > 0) {
    incomeSourceKind = "ALL_INCOME";
    selectedIncomePool = windowIncomes;
  }

  let incomeSourcePeriod: string | null = null;
  if (selectedIncomePool.length > 0) {
    const periods = new Set<string>(
      selectedIncomePool.map((tx) => getEffectiveTransactionPeriod(tx))
    );
    incomeSourcePeriod =
      Array.from(periods).sort((a, b) => b.localeCompare(a))[0] ?? null;
  }

  let estimatedIncomeRawArs = 0;
  if (incomeSourcePeriod) {
    for (const tx of selectedIncomePool) {
      if (getEffectiveTransactionPeriod(tx) === incomeSourcePeriod) {
        estimatedIncomeRawArs += convertAmount(
          tx.monto,
          tx.moneda as Currency,
          "ARS",
          fx
        );
      }
    }
  }
  const estimatedMonthlyIncomeArs = Math.round(estimatedIncomeRawArs);
  const estimatedMonthlyIncomeUsd = Number(
    (estimatedMonthlyIncomeArs / fx).toFixed(2)
  );

  // Pending 1-payment fixed card installments are already inside futureCommitments[].totalArs,
  // so subtract them from fijosAdicionalesArs in that month to avoid double-counting.
  const pendingOneShotFixedCardArsByPeriod = new Map<string, number>();
  for (const inst of installments) {
    if (inst.estado !== "PENDIENTE" || inst.monto_cuota <= 0) continue;
    const plan = wsPlansById.get(inst.plan_id);
    if (!plan || plan.cantidad_cuotas !== 1 || plan.es_fijo !== true) continue;
    const amountArs = convertAmount(
      inst.monto_cuota,
      plan.moneda as Currency,
      "ARS",
      fx
    );
    pendingOneShotFixedCardArsByPeriod.set(
      inst.periodo_resumen,
      (pendingOneShotFixedCardArsByPeriod.get(inst.periodo_resumen) ?? 0) +
        amountArs
    );
  }

  const months: FutureCommitmentWithFixedPoint[] = futureCommitments.map((pt) => {
    const pendingOneShot =
      pendingOneShotFixedCardArsByPeriod.get(pt.periodo) ?? 0;
    const fijosAdicionalesArs = Math.max(
      0,
      Math.round(totalMensualFijosArs - pendingOneShot)
    );
    const totalComprometidoArs = pt.totalArs + fijosAdicionalesArs;
    const libreEstimadoArs =
      estimatedMonthlyIncomeArs > 0
        ? Math.round(estimatedMonthlyIncomeArs - totalComprometidoArs)
        : null;

    return {
      periodo: pt.periodo,
      label: pt.label,
      cuotasArs: pt.totalArs,
      cuotasUsd: pt.totalUsd,
      fijosAdicionalesArs,
      fijosAdicionalesUsd: Number((fijosAdicionalesArs / fx).toFixed(2)),
      totalComprometidoArs,
      totalComprometidoUsd: Number((totalComprometidoArs / fx).toFixed(2)),
      libreEstimadoArs,
      libreEstimadoUsd:
        libreEstimadoArs !== null
          ? Number((libreEstimadoArs / fx).toFixed(2))
          : null,
    };
  });

  return {
    totalMensualFijosArs,
    totalMensualFijosUsd,
    items,
    estimatedMonthlyIncomeArs,
    estimatedMonthlyIncomeUsd,
    incomeSourcePeriod,
    incomeSourceKind,
    months,
  };
}
