import { addMonthsToPeriod, convertAmount, formatPeriodLabel } from "@/lib/utils";
import type {
  CreditCard,
  Currency,
  FutureCommitmentPoint,
  FutureInstallmentReleasePoint,
  Installment,
  InstallmentPlan,
  ReleasedInstallmentPlanItem,
} from "@/types/finance";

export function suggestClosingPeriod(
  fechaCompra: string,
  diaCierreHabitual: number
): string {
  const [yearStr, monthStr, dayStr] = fechaCompra.split("-");
  const basePeriod = `${yearStr}-${monthStr}`;
  const day = Number(dayStr);
  if (!Number.isFinite(day)) return basePeriod;

  if (day <= diaCierreHabitual) {
    return basePeriod;
  }
  return addMonthsToPeriod(basePeriod, 1);
}

export function suggestFirstStatementPeriod(
  fechaCompra: string,
  diaCierreHabitual: number,
  diaVencimientoHabitual?: number
): string {
  const closingPeriod = suggestClosingPeriod(fechaCompra, diaCierreHabitual);
  if (
    typeof diaVencimientoHabitual === "number" &&
    Number.isFinite(diaVencimientoHabitual) &&
    diaVencimientoHabitual <= diaCierreHabitual
  ) {
    return addMonthsToPeriod(closingPeriod, 1);
  }
  return closingPeriod;
}

export function estimateDaysToFirstDueDate(
  compraFechaIso: string,
  diaCierre: number,
  diaVencimiento: number
): number {
  const duePeriod = suggestFirstStatementPeriod(
    compraFechaIso,
    diaCierre,
    diaVencimiento
  );

  const [dueY, dueM] = duePeriod.split("-").map(Number);
  const [buyY, buyM, buyD] = compraFechaIso.split("-").map(Number);
  if (!dueY || !dueM || !buyY || !buyM || !buyD) return 30;

  const lastDayOfDueMonth = new Date(dueY, dueM, 0).getDate();
  const clampedDueDay = Math.min(Math.max(1, diaVencimiento), lastDayOfDueMonth);
  const dueDate = new Date(dueY, dueM - 1, clampedDueDay);
  const buyDate = new Date(buyY, buyM - 1, buyD);

  const diffDays = Math.round(
    (dueDate.getTime() - buyDate.getTime()) / (1000 * 60 * 60 * 24)
  );
  return Math.max(1, diffDays);
}

export function generateInstallments(
  plan: Pick<InstallmentPlan, "id" | "monto_total" | "cantidad_cuotas" | "fecha_compra">,
  firstPeriod: string
): Installment[] {
  const count = Math.max(1, Math.floor(plan.cantidad_cuotas));
  const totalCents = Math.round(plan.monto_total * 100);
  const baseCents = Math.floor(totalCents / count);
  const remainderCents = totalCents - baseCents * count;

  const installments: Installment[] = [];
  for (let i = 0; i < count; i++) {
    const cents = i === 0 ? baseCents + remainderCents : baseCents;
    installments.push({
      id: `${plan.id}-cuota-${i + 1}`,
      plan_id: plan.id,
      numero_cuota: i + 1,
      monto_cuota: Number((cents / 100).toFixed(2)),
      periodo_resumen: addMonthsToPeriod(firstPeriod, i),
      estado: "PENDIENTE",
      fx_rate_snapshot: null,
      paid_at: null,
    });
  }
  return installments;
}

export function rebuildInstallmentsForPlanEdit(
  plan: Pick<InstallmentPlan, "id" | "monto_total" | "cantidad_cuotas" | "fecha_compra">,
  firstPeriod: string,
  existingInstallments: Installment[]
): Installment[] {
  const paidByQuotaNumber = new Map<number, Installment>();
  for (const inst of existingInstallments) {
    if (inst.estado === "PAGADA") {
      paidByQuotaNumber.set(inst.numero_cuota, inst);
    }
  }

  return generateInstallments(plan, firstPeriod).map((inst) => {
    const prevPaid = paidByQuotaNumber.get(inst.numero_cuota);
    if (!prevPaid) return inst;
    return {
      ...inst,
      estado: "PAGADA" as const,
      fx_rate_snapshot: prevPaid.fx_rate_snapshot,
      paid_at: prevPaid.paid_at,
    };
  });
}

export interface CardStatementItem {
  inst: Installment;
  plan: InstallmentPlan;
}

export interface CardStatementGroupSummary {
  items: CardStatementItem[];
  totalArs: number;
  totalUsd: number;
}

export interface CardStatementPeriodSummary {
  items: CardStatementItem[];
  cuotas: CardStatementGroupSummary;
  onePay: CardStatementGroupSummary;
  consumosArs: number;
  consumosUsd: number;
  impuestosArs: number;
  totalArs: number;
  totalUsd: number;
  hasPending: boolean;
}

/**
 * Resume un período de tarjeta separando consumos en cuotas (> 1) vs en 1 pago,
 * sumando pesos con pesos y dólares con dólares sin convertir entre monedas.
 */
export function summarizeCardStatementPeriod(params: {
  items: CardStatementItem[];
  impuestosArs: number;
}): CardStatementPeriodSummary {
  const sorted = [...params.items].sort(
    (a, b) =>
      b.plan.fecha_compra.localeCompare(a.plan.fecha_compra) ||
      a.plan.descripcion.localeCompare(b.plan.descripcion, "es")
  );
  const cuotaItems = sorted.filter(({ plan }) => plan.cantidad_cuotas > 1);
  const onePayItems = sorted.filter(({ plan }) => plan.cantidad_cuotas <= 1);

  const sumByCurrency = (list: CardStatementItem[]) => {
    let ars = 0;
    let usd = 0;
    for (const { inst, plan } of list) {
      if (plan.moneda === "USD") {
        usd += inst.monto_cuota;
      } else {
        ars += inst.monto_cuota;
      }
    }
    return {
      totalArs: Number(ars.toFixed(2)),
      totalUsd: Number(usd.toFixed(2)),
    };
  };

  const cuotasSums = sumByCurrency(cuotaItems);
  const onePaySums = sumByCurrency(onePayItems);
  const consumosArs = Number((cuotasSums.totalArs + onePaySums.totalArs).toFixed(2));
  const consumosUsd = Number((cuotasSums.totalUsd + onePaySums.totalUsd).toFixed(2));
  const impuestosArs = Math.max(0, Number((params.impuestosArs || 0).toFixed(2)));
  const totalArs = Number((consumosArs + impuestosArs).toFixed(2));
  const totalUsd = consumosUsd;
  const hasPending = sorted.some(({ inst }) => inst.estado === "PENDIENTE");

  return {
    items: sorted,
    cuotas: { items: cuotaItems, ...cuotasSums },
    onePay: { items: onePayItems, ...onePaySums },
    consumosArs,
    consumosUsd,
    impuestosArs,
    totalArs,
    totalUsd,
    hasPending,
  };
}

export function getFutureCardCommitments(params: {
  plans: InstallmentPlan[];
  installments: Installment[];
  cards: CreditCard[];
  workspaceId: string;
  startPeriod: string;
  monthsCount?: number;
  currentFxRate: number;
}): FutureCommitmentPoint[] {
  const {
    plans,
    installments,
    cards,
    workspaceId,
    startPeriod,
    monthsCount = 12,
    currentFxRate,
  } = params;

  const planById = new Map(
    plans.filter((p) => p.workspace_id === workspaceId).map((p) => [p.id, p])
  );
  const cardById = new Map(cards.map((c) => [c.id, c]));

  const points: FutureCommitmentPoint[] = [];

  for (let offset = 0; offset < monthsCount; offset++) {
    const periodo = addMonthsToPeriod(startPeriod, offset);
    const byCard: Record<string, number> = {};
    let totalArs = 0;
    let cuotasOnlyArs = 0;
    let onePayArs = 0;

    for (const inst of installments) {
      if (inst.periodo_resumen !== periodo || inst.estado !== "PENDIENTE") {
        continue;
      }
      const plan = planById.get(inst.plan_id);
      if (!plan) continue;
      const cardName = cardById.get(plan.card_id)?.nombre ?? "Tarjeta";
      const amountArs = convertAmount(
        inst.monto_cuota,
        plan.moneda as Currency,
        "ARS",
        currentFxRate
      );
      totalArs += amountArs;
      if (plan.cantidad_cuotas > 1) {
        cuotasOnlyArs += amountArs;
      } else {
        onePayArs += amountArs;
      }
      byCard[cardName] = (byCard[cardName] ?? 0) + Math.round(amountArs);
    }

    const fxDiv = currentFxRate > 0 ? currentFxRate : 1;
    points.push({
      periodo,
      label: formatPeriodLabel(periodo),
      totalArs: Math.round(totalArs),
      totalUsd: Number((totalArs / fxDiv).toFixed(2)),
      cuotasOnlyArs: Math.round(cuotasOnlyArs),
      cuotasOnlyUsd: Number((cuotasOnlyArs / fxDiv).toFixed(2)),
      onePayArs: Math.round(onePayArs),
      onePayUsd: Number((onePayArs / fxDiv).toFixed(2)),
      byCard,
    });
  }

  return points;
}

export function getFutureInstallmentReleases(params: {
  plans: InstallmentPlan[];
  installments: Installment[];
  cards: CreditCard[];
  workspaceId: string;
  startPeriod: string;
  monthsCount?: number;
  currentFxRate: number;
}): FutureInstallmentReleasePoint[] {
  const {
    plans,
    installments,
    cards,
    workspaceId,
    startPeriod,
    monthsCount = 12,
    currentFxRate,
  } = params;

  const fx = currentFxRate > 0 ? currentFxRate : 1;
  const cardById = new Map(cards.map((c) => [c.id, c.nombre]));

  const instsByPlan = new Map<string, Installment[]>();
  for (const inst of installments) {
    const arr = instsByPlan.get(inst.plan_id);
    if (arr) arr.push(inst);
    else instsByPlan.set(inst.plan_id, [inst]);
  }

  const releasesByPeriod = new Map<string, ReleasedInstallmentPlanItem[]>();

  for (const plan of plans) {
    if (plan.workspace_id !== workspaceId || plan.cantidad_cuotas <= 1) {
      continue;
    }

    const planInsts = instsByPlan.get(plan.id);
    if (!planInsts || planInsts.length === 0) continue;

    // Última cuota del plan: mayor periodo_resumen y mayor numero_cuota
    let finalInst = planInsts[0];
    for (const inst of planInsts) {
      if (
        inst.periodo_resumen > finalInst.periodo_resumen ||
        (inst.periodo_resumen === finalInst.periodo_resumen &&
          inst.numero_cuota > finalInst.numero_cuota)
      ) {
        finalInst = inst;
      }
    }

    const ultimaCuotaPeriodo = finalInst.periodo_resumen;
    if (ultimaCuotaPeriodo < startPeriod) continue;

    const releasePeriod = addMonthsToPeriod(ultimaCuotaPeriodo, 1);
    const amountArs = convertAmount(
      finalInst.monto_cuota,
      plan.moneda as Currency,
      "ARS",
      fx
    );
    const amountUsd = Number((amountArs / fx).toFixed(2));

    const item: ReleasedInstallmentPlanItem = {
      planId: plan.id,
      descripcion: plan.descripcion,
      cardName: cardById.get(plan.card_id) ?? "Tarjeta",
      cantidadCuotas: plan.cantidad_cuotas,
      ultimaCuotaPeriodo,
      montoMensualOriginal: finalInst.monto_cuota,
      moneda: plan.moneda as Currency,
      montoMensualArs: Math.round(amountArs),
      montoMensualUsd: amountUsd,
    };

    const existing = releasesByPeriod.get(releasePeriod);
    if (existing) existing.push(item);
    else releasesByPeriod.set(releasePeriod, [item]);
  }

  const points: FutureInstallmentReleasePoint[] = [];
  let runningArs = 0;

  for (let offset = 1; offset <= monthsCount; offset++) {
    const periodo = addMonthsToPeriod(startPeriod, offset);
    const planesFinalizados = (releasesByPeriod.get(periodo) ?? []).sort(
      (a, b) => b.montoMensualArs - a.montoMensualArs
    );
    const liberadoMesArs = planesFinalizados.reduce(
      (acc, item) => acc + item.montoMensualArs,
      0
    );
    runningArs += liberadoMesArs;

    points.push({
      periodo,
      label: formatPeriodLabel(periodo),
      liberadoMesArs: Math.round(liberadoMesArs),
      liberadoMesUsd: Number((liberadoMesArs / fx).toFixed(2)),
      liberadoAcumuladoArs: Math.round(runningArs),
      liberadoAcumuladoUsd: Number((runningArs / fx).toFixed(2)),
      planesFinalizados,
    });
  }

  return points;
}

export interface InstallmentComparisonResult {
  precioContado: number;
  montoTotalCuotas: number;
  valorCuota: number;
  valorPresenteCuotas: number;
  diferenciaNominal: number;
  ahorroRealEnCuotas: number;
  recomendacion: "CUOTAS" | "CONTADO" | "INDIFERENTE";
  recargoNominalPct: number;
  // Métricas V2 de billetera remunerada (TNA diaria)
  tnaBilleteraPct: number;
  tasaDiariaPct: number;
  diasHastaPrimeraCuota: number;
  interesesTotalesGanados: number;
  saldoFinalBilletera: number;
  cuotasDetalle: Array<{
    cuota: number;
    diasRendimiento: number;
    saldoInicial: number;
    interesesGanados: number;
    nominal: number;
    saldoFinal: number;
    valorPresente: number;
  }>;
}

export function compareInstallmentsVsCash(params: {
  precioContado: number;
  montoTotalCuotas: number;
  cantidadCuotas: number;
  inflacionMensualPct: number;
  tnaBilleteraPct?: number;
  diasHastaPrimeraCuota?: number;
}): InstallmentComparisonResult {
  const {
    precioContado,
    montoTotalCuotas,
    cantidadCuotas,
    inflacionMensualPct,
    tnaBilleteraPct = 0,
    diasHastaPrimeraCuota = 30,
  } = params;

  const cuotas = Math.max(1, Math.floor(cantidadCuotas));
  const inflationRate = Math.max(0, inflacionMensualPct) / 100;
  const tna = Math.max(0, tnaBilleteraPct);
  const dailyRate = tna / 100 / 365;
  const firstDays = Math.max(1, Math.round(diasHastaPrimeraCuota));
  const valorCuota = montoTotalCuotas / cuotas;

  let valorPresenteCuotas = 0;
  let saldo = precioContado;
  let interesesTotalesGanados = 0;
  const cuotasDetalle: InstallmentComparisonResult["cuotasDetalle"] = [];

  for (let i = 1; i <= cuotas; i++) {
    const vp = valorCuota / Math.pow(1 + inflationRate, i);
    valorPresenteCuotas += vp;

    const dias = i === 1 ? firstDays : 30;
    const saldoInicial = saldo;
    const saldoConInteres =
      saldoInicial > 0 && dailyRate > 0
        ? saldoInicial * Math.pow(1 + dailyRate, dias)
        : saldoInicial;
    const interesesGanados = Math.max(0, saldoConInteres - saldoInicial);
    const saldoFinal = saldoConInteres - valorCuota;

    interesesTotalesGanados += interesesGanados;
    saldo = saldoFinal;

    cuotasDetalle.push({
      cuota: i,
      diasRendimiento: dias,
      saldoInicial: Number(saldoInicial.toFixed(2)),
      interesesGanados: Number(interesesGanados.toFixed(2)),
      nominal: Number(valorCuota.toFixed(2)),
      saldoFinal: Number(saldoFinal.toFixed(2)),
      valorPresente: Number(vp.toFixed(2)),
    });
  }

  const ahorroRealEnCuotas = precioContado - valorPresenteCuotas;
  const saldoFinalBilletera = Number(saldo.toFixed(2));
  const diffThreshold = Math.max(1, precioContado * 0.005);

  let recomendacion: "CUOTAS" | "CONTADO" | "INDIFERENTE" = "INDIFERENTE";
  if (tna > 0) {
    if (saldoFinalBilletera > diffThreshold || ahorroRealEnCuotas > diffThreshold) {
      recomendacion = "CUOTAS";
    } else if (
      saldoFinalBilletera < -diffThreshold &&
      ahorroRealEnCuotas < -diffThreshold
    ) {
      recomendacion = "CONTADO";
    }
  } else {
    if (ahorroRealEnCuotas > diffThreshold) recomendacion = "CUOTAS";
    else if (ahorroRealEnCuotas < -diffThreshold) recomendacion = "CONTADO";
  }

  const recargoNominalPct =
    precioContado > 0 ? ((montoTotalCuotas - precioContado) / precioContado) * 100 : 0;

  return {
    precioContado,
    montoTotalCuotas,
    valorCuota: Number(valorCuota.toFixed(2)),
    valorPresenteCuotas: Number(valorPresenteCuotas.toFixed(2)),
    diferenciaNominal: Number((montoTotalCuotas - precioContado).toFixed(2)),
    ahorroRealEnCuotas: Number(ahorroRealEnCuotas.toFixed(2)),
    recomendacion,
    recargoNominalPct: Number(recargoNominalPct.toFixed(1)),
    tnaBilleteraPct: tna,
    tasaDiariaPct: Number((dailyRate * 100).toFixed(4)),
    diasHastaPrimeraCuota: firstDays,
    interesesTotalesGanados: Number(interesesTotalesGanados.toFixed(2)),
    saldoFinalBilletera,
    cuotasDetalle,
  };
}
