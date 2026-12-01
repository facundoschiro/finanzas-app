import {
  convertAmount,
  formatPeriodLabel,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  CashWalletSummary,
  CreditCard,
  Currency,
  HistoricalUsdPoint,
  HouseholdFundSummary,
  Installment,
  InstallmentPlan,
  KeywordRule,
  ReimbursementSummary,
  SavingsGoal,
  Transaction,
  UnifiedBudgetSummary,
  UnifiedExpenseItem,
  Workspace,
  WorkspaceMember,
} from "@/types/finance";

export function toArs(amount: number, moneda: Currency, fxRate: number): number {
  return convertAmount(amount, moneda, "ARS", fxRate);
}

export function toUsd(amount: number, moneda: Currency, fxRate: number): number {
  return convertAmount(amount, moneda, "USD", fxRate);
}

export function applyKeywordRules(
  descripcion: string,
  rules: KeywordRule[],
  workspaceId: string
): Pick<KeywordRule, "category_id" | "es_fijo" | "es_necesario"> | null {
  const normalized = descripcion.toLowerCase();
  const match = rules.find(
    (r) =>
      r.workspace_id === workspaceId &&
      normalized.includes(r.palabra_clave.toLowerCase().trim())
  );
  if (!match) return null;
  return {
    category_id: match.category_id,
    es_fijo: match.es_fijo,
    es_necesario: match.es_necesario,
  };
}

export function calculateUnifiedBudget(params: {
  workspace: Workspace;
  transactions: Transaction[];
  plans: InstallmentPlan[];
  installments: Installment[];
  cards: CreditCard[];
  period: string; // YYYY-MM
  displayCurrency: Currency;
  currentFxRate: number;
  statementOverrides?: CardStatementOverride[];
}): UnifiedBudgetSummary {
  const {
    workspace,
    transactions,
    plans,
    installments,
    cards,
    period,
    displayCurrency,
    currentFxRate,
    statementOverrides = [],
  } = params;

  const wsTransactions = transactions.filter(
    (t) =>
      t.workspace_id === workspace.id &&
      getEffectiveTransactionPeriod(t) === period
  );
  const planMap = new Map(
    plans.filter((p) => p.workspace_id === workspace.id).map((p) => [p.id, p])
  );
  const cardMap = new Map(cards.map((c) => [c.id, c]));

  // Calcular último período de cada plan para saber cuándo se libera una cuota
  const planFinalPeriodMap = new Map<string, string>();
  for (const inst of installments) {
    const prev = planFinalPeriodMap.get(inst.plan_id);
    if (!prev || inst.periodo_resumen > prev) {
      planFinalPeriodMap.set(inst.plan_id, inst.periodo_resumen);
    }
  }

  const convertForDisplay = (amount: number, moneda: Currency, rate: number): number => {
    const safeRate = rate > 0 ? rate : currentFxRate;
    if (displayCurrency === "ARS") {
      return toArs(amount, moneda, safeRate);
    }
    return toUsd(amount, moneda, safeRate);
  };

  let ingresosTotales = 0;
  let ingresosTotalesArs = 0;
  let ingresosTotalesUsd = 0;
  let ahorroEjecutado = 0;
  let ahorroEjecutadoArs = 0;
  let ahorroEjecutadoUsd = 0;
  let egresosTotales = 0;
  let egresosTotalesArs = 0;
  let egresosTotalesUsd = 0;
  let necesariosGastado = 0;
  let evitablesGastado = 0;

  const matrix2x2 = {
    fijoNecesario: 0,
    fijoEvitable: 0,
    variableNecesario: 0,
    variableEvitable: 0,
  };

  const gastosDelMes: UnifiedExpenseItem[] = [];

  for (const tx of wsTransactions) {
    const safeRate = tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : currentFxRate;
    const val = convertForDisplay(tx.monto, tx.moneda, safeRate);
    const valArs = toArs(tx.monto, tx.moneda, safeRate);
    const valUsd = toUsd(tx.monto, tx.moneda, safeRate);

    if (tx.tipo === "INGRESO") {
      ingresosTotales += val;
      ingresosTotalesArs += valArs;
      ingresosTotalesUsd += valUsd;
      continue;
    }

    if (tx.tipo === "AHORRO") {
      ahorroEjecutado += val;
      ahorroEjecutadoArs += valArs;
      ahorroEjecutadoUsd += valUsd;
      continue;
    }

    // tipo === 'EGRESO'
    egresosTotales += val;
    egresosTotalesArs += valArs;
    egresosTotalesUsd += valUsd;
    if (tx.es_necesario) {
      necesariosGastado += val;
      if (tx.es_fijo) matrix2x2.fijoNecesario += val;
      else matrix2x2.variableNecesario += val;
    } else {
      evitablesGastado += val;
      if (tx.es_fijo) matrix2x2.fijoEvitable += val;
      else matrix2x2.variableEvitable += val;
    }

    gastosDelMes.push({
      id: tx.id,
      source: "TRANSACTION",
      descripcion: tx.descripcion,
      montoOriginal: tx.monto,
      moneda: tx.moneda,
      montoEnMonedaBase: val,
      montoEnUsd: valUsd,
      es_fijo: tx.es_fijo,
      es_necesario: tx.es_necesario,
      category_id: tx.category_id,
      fecha: tx.fecha,
      paid_by_user_id: tx.paid_by_user_id,
      estado: tx.estado,
    });
  }

  // Sumar cuotas cuyo periodo_resumen corresponda al mes seleccionado
  for (const inst of installments) {
    if (inst.periodo_resumen !== period) continue;
    const plan = planMap.get(inst.plan_id);
    if (!plan) continue;

    const rate =
      inst.estado === "PAGADA" && inst.fx_rate_snapshot
        ? inst.fx_rate_snapshot
        : currentFxRate;
    const val = convertForDisplay(inst.monto_cuota, plan.moneda, rate);
    const valArs = toArs(inst.monto_cuota, plan.moneda, rate);
    const valUsd = toUsd(inst.monto_cuota, plan.moneda, rate);

    const planEsFijo = Boolean(plan.es_fijo);
    egresosTotales += val;
    egresosTotalesArs += valArs;
    egresosTotalesUsd += valUsd;
    if (plan.es_necesario) {
      necesariosGastado += val;
      if (planEsFijo) matrix2x2.fijoNecesario += val;
      else matrix2x2.variableNecesario += val;
    } else {
      evitablesGastado += val;
      if (planEsFijo) matrix2x2.fijoEvitable += val;
      else matrix2x2.variableEvitable += val;
    }

    const cardName = cardMap.get(plan.card_id)?.nombre ?? "Tarjeta";
    gastosDelMes.push({
      id: inst.id,
      source: "INSTALLMENT",
      plan_id: plan.id,
      descripcion: `${plan.descripcion} (Cuota ${inst.numero_cuota}/${plan.cantidad_cuotas})`,
      montoOriginal: inst.monto_cuota,
      moneda: plan.moneda,
      montoEnMonedaBase: val,
      montoEnUsd: valUsd,
      es_fijo: planEsFijo,
      es_necesario: plan.es_necesario,
      category_id: plan.category_id,
      fecha: plan.fecha_compra,
      paid_by_user_id: plan.paid_by_user_id,
      card_name: cardName,
      cuotaLabel: `${inst.numero_cuota}/${plan.cantidad_cuotas}`,
      finalPeriod: planFinalPeriodMap.get(plan.id),
      estado: inst.estado,
    });
  }

  // Sumar impuestos, sellos y cargos de resúmenes de tarjeta del período
  for (const ov of statementOverrides) {
    if (
      ov.workspace_id !== workspace.id ||
      ov.periodo !== period ||
      ov.impuestos_resumen_ars <= 0
    ) {
      continue;
    }
    const card = cardMap.get(ov.card_id);
    if (!card) continue;

    const val = convertForDisplay(ov.impuestos_resumen_ars, "ARS", currentFxRate);
    const valArs = ov.impuestos_resumen_ars;
    const valUsd = toUsd(ov.impuestos_resumen_ars, "ARS", currentFxRate);

    egresosTotales += val;
    egresosTotalesArs += valArs;
    egresosTotalesUsd += valUsd;
    necesariosGastado += val;
    matrix2x2.fijoNecesario += val;

    gastosDelMes.push({
      id: `tax-${ov.id}`,
      source: "CARD_TAX",
      descripcion: `Impuestos y cargos resumen (${card.nombre})`,
      montoOriginal: ov.impuestos_resumen_ars,
      moneda: "ARS",
      montoEnMonedaBase: val,
      montoEnUsd: valUsd,
      es_fijo: true,
      es_necesario: true,
      category_id: null,
      fecha: ov.fecha_vencimiento_real ?? `${period}-10`,
      paid_by_user_id: card.owner_user_id,
      card_name: card.nombre,
      estado: "CONFIRMADO",
    });
  }

  const ahorroObjetivo = (ingresosTotales * workspace.pct_ahorro) / 100;
  const necesariosTope = (ingresosTotales * workspace.pct_necesarios) / 100;
  const evitablesTope = (ingresosTotales * workspace.pct_evitables) / 100;

  const ahorroReservadoParaMargen = Math.max(ahorroObjetivo, ahorroEjecutado);
  const ahorroPendienteObjetivo = Math.max(0, ahorroObjetivo - ahorroEjecutado);
  const saldoDisponibleParaGastar =
    ingresosTotales - ahorroReservadoParaMargen - egresosTotales;
  const saldoSinReservaAhorro =
    ingresosTotales - ahorroEjecutado - egresosTotales;
  const tasaAhorroRealPct =
    ingresosTotales > 0 ? (ahorroEjecutado / ingresosTotales) * 100 : 0;

  const alertaEvitables80 =
    evitablesTope > 0 && evitablesGastado / evitablesTope >= 0.8;

  const gastosEvitablesOrdenados = gastosDelMes
    .filter((g) => !g.es_necesario)
    .sort((a, b) => b.montoEnMonedaBase - a.montoEnMonedaBase);

  return {
    period,
    displayCurrency,
    currentFxRate,
    ingresosTotales,
    ingresosTotalesArs,
    ingresosTotalesUsd,
    egresosTotales,
    egresosTotalesArs,
    egresosTotalesUsd,
    ahorroObjetivo,
    ahorroEjecutado,
    ahorroEjecutadoArs,
    ahorroEjecutadoUsd,
    ahorroReservadoParaMargen,
    ahorroPendienteObjetivo,
    tasaAhorroRealPct,
    necesariosTope,
    necesariosGastado,
    evitablesTope,
    evitablesGastado,
    saldoDisponibleParaGastar,
    saldoSinReservaAhorro,
    alertaEvitables80,
    matrix2x2,
    gastosDelMes: gastosDelMes.sort((a, b) => b.montoEnMonedaBase - a.montoEnMonedaBase),
    gastosEvitablesOrdenados,
  };
}

export function calculateCoupleReimbursements(params: {
  workspaceId: string;
  members: WorkspaceMember[];
  transactions: Transaction[];
  plans: InstallmentPlan[];
  currentFxRate: number;
}): ReimbursementSummary {
  const { workspaceId, members, transactions, plans, currentFxRate } = params;
  const wsMembers = members.filter((m) => m.workspace_id === workspaceId);

  const memberName = (userId: string) =>
    wsMembers.find((m) => m.user_id === userId)?.profile?.nombre ?? "Miembro";

  const desdePozoMap = new Map<string, { montoArs: number; count: number }>();
  const paidEntreMiembros = new Map<string, number>();
  const pendingTransactionIds: string[] = [];
  const pendingPlanIds: string[] = [];

  for (const m of wsMembers) {
    paidEntreMiembros.set(m.user_id, 0);
  }

  for (const tx of transactions) {
    if (
      tx.workspace_id !== workspaceId ||
      tx.tipo !== "EGRESO" ||
      tx.origen_fondos !== "BOLSILLO_PERSONAL" ||
      tx.estado_reintegro !== "PENDIENTE"
    ) {
      continue;
    }

    const amountArs = toArs(tx.monto, tx.moneda, tx.fx_rate_snapshot);
    pendingTransactionIds.push(tx.id);

    if (tx.modo_reintegro === "DESDE_POZO") {
      const prev = desdePozoMap.get(tx.paid_by_user_id) ?? { montoArs: 0, count: 0 };
      desdePozoMap.set(tx.paid_by_user_id, {
        montoArs: prev.montoArs + amountArs,
        count: prev.count + 1,
      });
    } else if (tx.modo_reintegro === "ENTRE_MIEMBROS") {
      paidEntreMiembros.set(
        tx.paid_by_user_id,
        (paidEntreMiembros.get(tx.paid_by_user_id) ?? 0) + amountArs
      );
    }
  }

  for (const plan of plans) {
    if (
      plan.workspace_id !== workspaceId ||
      plan.origen_fondos !== "BOLSILLO_PERSONAL" ||
      plan.estado_reintegro !== "PENDIENTE"
    ) {
      continue;
    }

    const amountArs = toArs(plan.monto_total, plan.moneda, currentFxRate);
    pendingPlanIds.push(plan.id);

    if (plan.modo_reintegro === "DESDE_POZO") {
      const prev = desdePozoMap.get(plan.paid_by_user_id) ?? { montoArs: 0, count: 0 };
      desdePozoMap.set(plan.paid_by_user_id, {
        montoArs: prev.montoArs + amountArs,
        count: prev.count + 1,
      });
    } else if (plan.modo_reintegro === "ENTRE_MIEMBROS") {
      paidEntreMiembros.set(
        plan.paid_by_user_id,
        (paidEntreMiembros.get(plan.paid_by_user_id) ?? 0) + amountArs
      );
    }
  }

  const reintegroDesdePozoPorMiembro = Array.from(desdePozoMap.entries()).map(
    ([userId, data]) => ({
      userId,
      nombre: memberName(userId),
      montoArs: Math.round(data.montoArs),
      cantidadMovimientos: data.count,
    })
  );

  const totalDesdePozo = reintegroDesdePozoPorMiembro.reduce(
    (acc, item) => acc + item.montoArs,
    0
  );

  const totalEntreMiembros = Array.from(paidEntreMiembros.values()).reduce(
    (acc, val) => acc + val,
    0
  );

  const totalPct =
    wsMembers.reduce((acc, m) => acc + m.porcentaje_aporte, 0) || 100;

  let deudorUserId: string | null = null;
  let acreedorUserId: string | null = null;
  let montoNetoArs = 0;

  if (totalEntreMiembros > 0 && wsMembers.length >= 2) {
    const netPositions = wsMembers.map((m) => {
      const expectedShare = (totalEntreMiembros * m.porcentaje_aporte) / totalPct;
      const actualPaid = paidEntreMiembros.get(m.user_id) ?? 0;
      return {
        userId: m.user_id,
        net: actualPaid - expectedShare,
      };
    });

    const sorted = [...netPositions].sort((a, b) => a.net - b.net);
    const maxDebtor = sorted[0];
    const maxCreditor = sorted[sorted.length - 1];
    if (maxDebtor && maxCreditor && maxCreditor.net > 1) {
      deudorUserId = maxDebtor.userId;
      acreedorUserId = maxCreditor.userId;
      montoNetoArs = Math.round(Math.min(Math.abs(maxDebtor.net), maxCreditor.net));
    }
  }

  const deudorNombre = deudorUserId ? memberName(deudorUserId) : null;
  const acreedorNombre = acreedorUserId ? memberName(acreedorUserId) : null;

  const detalle =
    montoNetoArs > 0 && deudorNombre && acreedorNombre
      ? `${deudorNombre} debe transferirle a ${acreedorNombre}`
      : "Están al día entre ustedes";

  return {
    reintegroDesdePozoPorMiembro,
    balanceEntreMiembros: {
      deudorUserId,
      deudorNombre,
      acreedorUserId,
      acreedorNombre,
      montoNetoArs,
      detalle,
    },
    totalPendienteArs: totalDesdePozo + montoNetoArs,
    pendingTransactionIds,
    pendingPlanIds,
  };
}

export function calculateHouseholdFund(params: {
  workspaceId: string;
  transactions: Transaction[];
  goals: SavingsGoal[];
  currentFxRate: number;
}): HouseholdFundSummary {
  const { workspaceId, transactions, goals, currentFxRate } = params;

  let ingresosHistoricosArs = 0;
  let egresosDesdePozoArs = 0;

  for (const tx of transactions) {
    if (tx.workspace_id !== workspaceId) continue;
    const amountArs = toArs(tx.monto, tx.moneda, tx.fx_rate_snapshot);

    if (tx.tipo === "INGRESO") {
      ingresosHistoricosArs += amountArs;
    } else if (tx.tipo === "EGRESO") {
      const paidDirectlyByPool =
        tx.origen_fondos === "POZO_COMUN" || tx.origen_fondos === null;
      const reimbursedByPool =
        tx.origen_fondos === "BOLSILLO_PERSONAL" &&
        tx.modo_reintegro === "DESDE_POZO" &&
        tx.estado_reintegro === "REINTEGRADO";

      if (paidDirectlyByPool || reimbursedByPool) {
        egresosDesdePozoArs += amountArs;
      }
    }
  }

  const pozoAcumuladoArs = Math.round(ingresosHistoricosArs - egresosDesdePozoArs);
  const pozoAcumuladoUsd = Number(
    (pozoAcumuladoArs / (currentFxRate > 0 ? currentFxRate : 1)).toFixed(2)
  );

  const totalAsignadoCajitasArs = goals
    .filter((g) => g.workspace_id === workspaceId)
    .reduce((acc, g) => acc + toArs(g.monto_asignado, g.moneda, currentFxRate), 0);

  return {
    pozoAcumuladoArs,
    pozoAcumuladoUsd,
    ingresosHistoricosArs: Math.round(ingresosHistoricosArs),
    egresosDesdePozoArs: Math.round(egresosDesdePozoArs),
    totalAsignadoCajitasArs: Math.round(totalAsignadoCajitasArs),
    disponibleSinAsignarArs: Math.round(pozoAcumuladoArs - totalAsignadoCajitasArs),
  };
}

export function calculateCashWalletBalance(
  transactions: Transaction[],
  workspaceId: string
): CashWalletSummary {
  let ingresosEfectivoArs = 0;
  let egresosEfectivoArs = 0;

  for (const tx of transactions) {
    if (tx.workspace_id !== workspaceId || tx.metodo_pago !== "EFECTIVO") {
      continue;
    }
    const amountArs = toArs(tx.monto, tx.moneda, tx.fx_rate_snapshot);
    if (tx.tipo === "INGRESO") {
      ingresosEfectivoArs += amountArs;
    } else {
      egresosEfectivoArs += amountArs;
    }
  }

  return {
    saldoTeoricoArs: Math.round(ingresosEfectivoArs - egresosEfectivoArs),
    ingresosEfectivoArs: Math.round(ingresosEfectivoArs),
    egresosEfectivoArs: Math.round(egresosEfectivoArs),
  };
}

export function buildCashReconciliationAdjustment(params: {
  theoreticalArs: number;
  actualPhysicalArs: number;
}): {
  needsAdjustment: boolean;
  differenceArs: number;
  tipo: "INGRESO" | "EGRESO";
  monto: number;
  descripcion: string;
} {
  const diff = Math.round(params.actualPhysicalArs - params.theoreticalArs);
  if (diff === 0) {
    return {
      needsAdjustment: false,
      differenceArs: 0,
      tipo: "EGRESO",
      monto: 0,
      descripcion: "Sin diferencia en arqueo",
    };
  }
  if (diff < 0) {
    return {
      needsAdjustment: true,
      differenceArs: diff,
      tipo: "EGRESO",
      monto: Math.abs(diff),
      descripcion: "Arqueo efectivo: gastos menores no trackeados",
    };
  }
  return {
    needsAdjustment: true,
    differenceArs: diff,
    tipo: "INGRESO",
    monto: diff,
    descripcion: "Arqueo efectivo: ajuste positivo de billetera",
  };
}

export function getHistoricalUsdSeries(params: {
  workspaceId: string;
  transactions: Transaction[];
  plans: InstallmentPlan[];
  installments: Installment[];
  statementOverrides?: CardStatementOverride[];
  endPeriod?: string;
  currentFxRate: number;
}): HistoricalUsdPoint[] {
  const {
    workspaceId,
    transactions,
    plans,
    installments,
    statementOverrides = [],
    endPeriod,
    currentFxRate,
  } = params;
  const planMap = new Map(
    plans.filter((p) => p.workspace_id === workspaceId).map((p) => [p.id, p])
  );

  const buckets = new Map<
    string,
    { ingresosUsd: number; egresosUsd: number; ahorroUsd: number }
  >();

  const ensureBucket = (period: string) => {
    const existing = buckets.get(period);
    if (existing) return existing;
    const created = { ingresosUsd: 0, egresosUsd: 0, ahorroUsd: 0 };
    buckets.set(period, created);
    return created;
  };

  for (const tx of transactions) {
    if (tx.workspace_id !== workspaceId) continue;
    const period = getEffectiveTransactionPeriod(tx);
    if (endPeriod && period > endPeriod) continue;
    const bucket = ensureBucket(period);
    const safeRate = tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : currentFxRate;
    const usd = toUsd(tx.monto, tx.moneda, safeRate);

    if (tx.tipo === "INGRESO") bucket.ingresosUsd += usd;
    else if (tx.tipo === "AHORRO") bucket.ahorroUsd += usd;
    else bucket.egresosUsd += usd;
  }

  for (const inst of installments) {
    const plan = planMap.get(inst.plan_id);
    if (!plan) continue;
    if (endPeriod && inst.periodo_resumen > endPeriod) continue;
    const rate =
      inst.estado === "PAGADA" && inst.fx_rate_snapshot
        ? inst.fx_rate_snapshot
        : currentFxRate;
    const bucket = ensureBucket(inst.periodo_resumen);
    bucket.egresosUsd += toUsd(inst.monto_cuota, plan.moneda, rate);
  }

  for (const ov of statementOverrides) {
    if (ov.workspace_id !== workspaceId || ov.impuestos_resumen_ars <= 0) {
      continue;
    }
    if (endPeriod && ov.periodo > endPeriod) continue;
    const bucket = ensureBucket(ov.periodo);
    bucket.egresosUsd += toUsd(ov.impuestos_resumen_ars, "ARS", currentFxRate);
  }

  return Array.from(buckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([periodo, data]) => ({
      periodo,
      label: formatPeriodLabel(periodo),
      ingresosUsd: Number(data.ingresosUsd.toFixed(2)),
      egresosUsd: Number(data.egresosUsd.toFixed(2)),
      ahorroUsd: Number(data.ahorroUsd.toFixed(2)),
    }));
}
