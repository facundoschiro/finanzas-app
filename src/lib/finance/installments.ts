import { addMonthsToPeriod, convertAmount, formatPeriodLabel } from "@/lib/utils";
import type {
  CreditCard,
  Currency,
  FutureCommitmentPoint,
  Installment,
  InstallmentPlan,
} from "@/types/finance";

export function suggestFirstStatementPeriod(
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

export function estimateDaysToFirstDueDate(
  compraFechaIso: string,
  diaCierre: number,
  diaVencimiento: number
): number {
  const firstPeriod = suggestFirstStatementPeriod(compraFechaIso, diaCierre);
  const duePeriod =
    diaVencimiento > diaCierre ? firstPeriod : addMonthsToPeriod(firstPeriod, 1);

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
      byCard[cardName] = (byCard[cardName] ?? 0) + Math.round(amountArs);
    }

    points.push({
      periodo,
      label: formatPeriodLabel(periodo),
      totalArs: Math.round(totalArs),
      totalUsd: Number((totalArs / (currentFxRate > 0 ? currentFxRate : 1)).toFixed(2)),
      byCard,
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
