import { convertAmount, getEffectiveTransactionPeriod } from "@/lib/utils";
import type {
  Currency,
  SavingsGoal,
  Transaction,
  UnifiedBudgetSummary,
  Workspace,
  WorkspaceSavingsSummary,
} from "@/types/finance";

export const FREE_SAVINGS_RESCUE_PREFIX = "Rescate de ahorro libre";

/**
 * Identifica un movimiento de ingreso generado al rescatar saldo de "Ahorro libre sin asignar".
 * Se descuenta automáticamente de `patrimonioAhorradoUsd` / `libreSinAsignarUsd` en `savings.ts`
 * (sin modificar ahorros históricos de meses previos ni duplicar retiros de objetivos con `monto_usado`).
 */
export function isFreeSavingsRescueTransaction(
  tx: Pick<Transaction, "tipo" | "descripcion">
): boolean {
  if (tx.tipo !== "INGRESO") return false;
  return /^rescate de ahorro libre\b/i.test(tx.descripcion.trim());
}

function roundForCurrency(amount: number, currency: Currency): number {
  if (!Number.isFinite(amount)) return 0;
  return currency === "USD" ? Number(amount.toFixed(2)) : Math.round(amount);
}

export interface DeficitCompensationSourceGoal {
  goal: SavingsGoal;
  availableInDisplayCurrency: number;
  availableUsd: number;
}

export interface DeficitCompensationAvailability {
  show: boolean;
  /** Faltante real de caja en la moneda visualizada (sin contar reserva objetivo no confirmada). */
  deficitAmount: number;
  /** Faltante equivalente en USD al tipo de cambio vigente. */
  deficitUsd: number;
  monthSavingsTxs: Transaction[];
  canReduceMonthSavings: boolean;
  maxReducibleMonthSavings: number;
  canRescueFromSavings: boolean;
  maxRescuablePriorSavings: number;
  freeSavingsAvailableInDisplay: number;
  freeSavingsAvailableUsd: number;
  fundedGoals: DeficitCompensationSourceGoal[];
}

/**
 * Evalúa si corresponde mostrar el botón discreto "Compensar saldo" en Inicio.
 * Regla anti-ruido:
 * 1. El mes tiene ingresos cargados (`ingresosTotales > 0`) → nunca molesta en meses futuros solo con cuotas.
 * 2. Hay déficit real de caja (`saldoSinReservaAhorro < -0.5`) → si solo falta confirmar la meta del 20%,
 *    ya alcanza el botón existente "No reservar".
 * 3. Existe alguna fuente real para compensar (ahorro cargado este mes o ahorros previos disponibles).
 */
export function evaluateDeficitCompensation(params: {
  workspace: Workspace;
  period: string;
  transactions: Transaction[];
  budgetSummary: UnifiedBudgetSummary;
  savingsSummary: WorkspaceSavingsSummary;
  displayCurrency: Currency;
  currentFxRate: number;
}): DeficitCompensationAvailability {
  const {
    workspace,
    period,
    transactions,
    budgetSummary,
    savingsSummary,
    displayCurrency,
    currentFxRate,
  } = params;
  const safeFx = currentFxRate > 0 ? currentFxRate : 1;

  const monthSavingsTxs = transactions
    .filter(
      (tx) =>
        tx.workspace_id === workspace.id &&
        tx.tipo === "AHORRO" &&
        tx.monto > 0 &&
        getEffectiveTransactionPeriod(tx) === period
    )
    .sort((a, b) => {
      // Priorizamos misma moneda que la vista, luego mayor monto
      const aSame = a.moneda === displayCurrency ? 0 : 1;
      const bSame = b.moneda === displayCurrency ? 0 : 1;
      if (aSame !== bSame) return aSame - bSame;
      const aVal = convertAmount(
        a.monto,
        a.moneda,
        displayCurrency,
        a.fx_rate_snapshot > 0 ? a.fx_rate_snapshot : safeFx
      );
      const bVal = convertAmount(
        b.monto,
        b.moneda,
        displayCurrency,
        b.fx_rate_snapshot > 0 ? b.fx_rate_snapshot : safeFx
      );
      return bVal - aVal || b.fecha.localeCompare(a.fecha);
    });

  const realCashDeficitRaw =
    budgetSummary.saldoSinReservaAhorro < -0.5
      ? Math.abs(budgetSummary.saldoSinReservaAhorro)
      : 0;
  const deficitAmount = roundForCurrency(realCashDeficitRaw, displayCurrency);
  const deficitUsd = roundForCurrency(
    convertAmount(deficitAmount, displayCurrency, "USD", safeFx),
    "USD"
  );

  const maxReducibleMonthSavings = roundForCurrency(
    budgetSummary.ahorroEjecutado,
    displayCurrency
  );
  const canReduceMonthSavings =
    monthSavingsTxs.length > 0 && maxReducibleMonthSavings > 0.5;

  const isPersonal = workspace.tipo === "PERSONAL";
  const fundedGoals: DeficitCompensationSourceGoal[] = isPersonal
    ? savingsSummary.goalsWithMetrics
        .filter((m) => m.goal.monto_asignado > 0.01 && m.valorUsd > 0.05)
        .map((m) => ({
          goal: m.goal,
          availableInDisplayCurrency:
            displayCurrency === "USD" ? m.valorUsd : m.valorArs,
          availableUsd: m.valorUsd,
        }))
        .sort((a, b) => b.availableUsd - a.availableUsd)
    : [];

  const freeSavingsAvailableUsd = isPersonal
    ? Math.max(0, roundForCurrency(savingsSummary.libreSinAsignarUsd, "USD"))
    : 0;
  const freeSavingsAvailableInDisplay = isPersonal
    ? Math.max(
        0,
        displayCurrency === "USD"
          ? freeSavingsAvailableUsd
          : Math.round(savingsSummary.libreSinAsignarArs)
      )
    : 0;

  // Si el usuario tiene ahorros cargados ESTE mes y TODO su patrimonio proviene únicamente de este mes
  // (sin saldo previo), evitamos duplicar opciones y dejamos solo "Reducir ahorro de este mes".
  const priorOnlyUsd = Math.max(
    0,
    roundForCurrency(
      savingsSummary.patrimonioAhorradoUsd - savingsSummary.ahorroMesActualUsd,
      "USD"
    )
  );
  const hasAnyRescueSource =
    fundedGoals.length > 0 || freeSavingsAvailableUsd > 0.5;
  const canRescueFromSavings =
    isPersonal &&
    hasAnyRescueSource &&
    savingsSummary.patrimonioAhorradoUsd > 0.5 &&
    (!canReduceMonthSavings || priorOnlyUsd > 0.5);

  const maxRescuablePriorSavings = canRescueFromSavings
    ? roundForCurrency(
        displayCurrency === "USD"
          ? savingsSummary.patrimonioAhorradoUsd
          : savingsSummary.patrimonioAhorradoArs,
        displayCurrency
      )
    : 0;

  const show =
    budgetSummary.ingresosTotales > 0 &&
    deficitAmount > 0 &&
    (canReduceMonthSavings || canRescueFromSavings);

  return {
    show,
    deficitAmount,
    deficitUsd,
    monthSavingsTxs,
    canReduceMonthSavings,
    maxReducibleMonthSavings,
    canRescueFromSavings,
    maxRescuablePriorSavings,
    freeSavingsAvailableInDisplay,
    freeSavingsAvailableUsd,
    fundedGoals,
  };
}

export type MonthSavingsReductionOp =
  | { kind: "UPDATE"; tx: Transaction; nextMonto: number; reducedInDisplay: number }
  | { kind: "DELETE"; tx: Transaction; reducedInDisplay: number };

/**
 * Calcula qué movimientos de `AHORRO` del mes editar o eliminar para reducir
 * exactamente `targetAmountInDisplay` sin dejar montos negativos ni cero.
 */
export function planMonthSavingsReduction(params: {
  monthSavingsTxs: Transaction[];
  targetAmountInDisplay: number;
  displayCurrency: Currency;
  currentFxRate: number;
}): {
  operations: MonthSavingsReductionOp[];
  totalReducedInDisplay: number;
  totalReducedUsd: number;
  remainingUnfilledInDisplay: number;
} {
  const {
    monthSavingsTxs,
    targetAmountInDisplay,
    displayCurrency,
    currentFxRate,
  } = params;
  const safeFx = currentFxRate > 0 ? currentFxRate : 1;

  if (!Number.isFinite(targetAmountInDisplay) || targetAmountInDisplay <= 0) {
    return {
      operations: [],
      totalReducedInDisplay: 0,
      totalReducedUsd: 0,
      remainingUnfilledInDisplay: 0,
    };
  }

  let remainingDisplay = targetAmountInDisplay;
  let totalReducedDisplay = 0;
  let totalReducedUsd = 0;
  const operations: MonthSavingsReductionOp[] = [];

  for (const tx of monthSavingsTxs) {
    if (remainingDisplay <= (displayCurrency === "USD" ? 0.01 : 0.5)) break;
    const txFx = tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : safeFx;
    const txInDisplay = convertAmount(tx.monto, tx.moneda, displayCurrency, txFx);
    if (txInDisplay <= 0) continue;

    if (txInDisplay <= remainingDisplay + (displayCurrency === "USD" ? 0.01 : 0.5)) {
      operations.push({
        kind: "DELETE",
        tx,
        reducedInDisplay: roundForCurrency(txInDisplay, displayCurrency),
      });
      remainingDisplay = Math.max(0, remainingDisplay - txInDisplay);
      totalReducedDisplay += txInDisplay;
      totalReducedUsd += convertAmount(tx.monto, tx.moneda, "USD", txFx);
    } else {
      const cutInTxCurrency = convertAmount(
        remainingDisplay,
        displayCurrency,
        tx.moneda,
        txFx
      );
      const nextMontoRaw = tx.monto - cutInTxCurrency;
      const nextMonto = roundForCurrency(nextMontoRaw, tx.moneda);
      if (nextMonto <= 0) {
        operations.push({
          kind: "DELETE",
          tx,
          reducedInDisplay: roundForCurrency(txInDisplay, displayCurrency),
        });
        totalReducedDisplay += txInDisplay;
        totalReducedUsd += convertAmount(tx.monto, tx.moneda, "USD", txFx);
        remainingDisplay = Math.max(0, remainingDisplay - txInDisplay);
      } else {
        const actualCutTx = tx.monto - nextMonto;
        const actualCutDisplay = convertAmount(
          actualCutTx,
          tx.moneda,
          displayCurrency,
          txFx
        );
        operations.push({
          kind: "UPDATE",
          tx,
          nextMonto,
          reducedInDisplay: roundForCurrency(actualCutDisplay, displayCurrency),
        });
        totalReducedDisplay += actualCutDisplay;
        totalReducedUsd += convertAmount(actualCutTx, tx.moneda, "USD", txFx);
        remainingDisplay = Math.max(0, remainingDisplay - actualCutDisplay);
      }
    }
  }

  return {
    operations,
    totalReducedInDisplay: roundForCurrency(totalReducedDisplay, displayCurrency),
    totalReducedUsd: roundForCurrency(totalReducedUsd, "USD"),
    remainingUnfilledInDisplay: roundForCurrency(remainingDisplay, displayCurrency),
  };
}
