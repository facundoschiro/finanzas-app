import { toArs } from "@/lib/finance/budget";
import type {
  CardStatementOverride,
  Installment,
  InstallmentPlan,
  Transaction,
  TransactionType,
} from "@/types/finance";

export type MovementTipoFilter =
  | "ALL"
  | TransactionType
  | "CUOTAS"
  | "TARJETAS_ALL"
  | `CARD:${string}`;

export const CARD_FILTER_PREFIX = "CARD:" as const;

export function makeCardTipoFilter(cardId: string): MovementTipoFilter {
  return `${CARD_FILTER_PREFIX}${cardId}`;
}

export function parseCardIdFromTipoFilter(
  filter: MovementTipoFilter
): string | null {
  return filter.startsWith(CARD_FILTER_PREFIX)
    ? filter.slice(CARD_FILTER_PREFIX.length)
    : null;
}

/** Determina si la fila corresponde a un movimiento de tarjeta de crédito (compra, cuota o impuestos del resumen). */
export function isCardMovementRow(row: UnifiedMovementRow): boolean {
  return row.kind === "INSTALLMENT" || row.kind === "CARD_TAX";
}

/** Devuelve el card_id asociado a la fila si corresponde a una tarjeta de crédito, o null en caso contrario. */
export function getMovementRowCardId(row: UnifiedMovementRow): string | null {
  if (row.kind === "INSTALLMENT") return row.plan.card_id;
  if (row.kind === "CARD_TAX") return row.ov.card_id;
  return null;
}

export type MovementSortOption =
  | "DATE_DESC"
  | "DATE_ASC"
  | "AMOUNT_DESC"
  | "AMOUNT_ASC"
  | "INSTALLMENTS_FIRST";

export type MovementQuadrantFilter =
  | "ALL"
  | "FIJO_NECESARIO"
  | "FIJO_EVITABLE"
  | "VAR_NECESARIO"
  | "VAR_EVITABLE";

export type UnifiedMovementRow =
  | {
      kind: "TRANSACTION";
      id: string;
      sortDate: string;
      tx: Transaction;
    }
  | {
      kind: "INSTALLMENT";
      id: string;
      sortDate: string;
      inst: Installment;
      plan: InstallmentPlan;
      cardName: string;
    }
  | {
      kind: "CARD_TAX";
      id: string;
      sortDate: string;
      ov: CardStatementOverride;
      cardName: string;
    };

/** Determina si la fila corresponde a una compra en múltiples cuotas (> 1 cuota). */
export function isMultiInstallmentRow(row: UnifiedMovementRow): boolean {
  return row.kind === "INSTALLMENT" && row.plan.cantidad_cuotas > 1;
}

/** Calcula el monto equivalente en ARS de cualquier fila para ordenar en moneda real. */
export function getMovementRowAmountArs(
  row: UnifiedMovementRow,
  currentFxRate: number
): number {
  if (row.kind === "TRANSACTION") {
    const rate =
      row.tx.fx_rate_snapshot > 0 ? row.tx.fx_rate_snapshot : currentFxRate;
    return toArs(row.tx.monto, row.tx.moneda, rate);
  }
  if (row.kind === "INSTALLMENT") {
    const rate =
      row.inst.fx_rate_snapshot && row.inst.fx_rate_snapshot > 0
        ? row.inst.fx_rate_snapshot
        : currentFxRate;
    return toArs(row.inst.monto_cuota, row.plan.moneda, rate);
  }
  return row.ov.impuestos_resumen_ars;
}

/** Filtra y ordena los movimientos unificados del período según búsqueda, tipo, cuadrante, categoría, moneda y criterio elegido. */
export function filterAndSortMovementRows(params: {
  rows: UnifiedMovementRow[];
  search: string;
  tipoFilter: MovementTipoFilter;
  quadrant: MovementQuadrantFilter;
  categoryFilter?: string;
  currencyFilter: "ALL" | "ARS" | "USD";
  sortBy: MovementSortOption;
  currentFxRate: number;
}): UnifiedMovementRow[] {
  const {
    rows,
    search,
    tipoFilter,
    quadrant,
    categoryFilter = "ALL",
    currencyFilter,
    sortBy,
    currentFxRate,
  } = params;

  const searchNorm = search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    const meta =
      row.kind === "TRANSACTION"
        ? {
            tipo: row.tx.tipo,
            moneda: row.tx.moneda,
            categoryId: row.tx.category_id,
            es_fijo: row.tx.es_fijo,
            es_necesario: row.tx.es_necesario,
            searchText: row.tx.descripcion.toLowerCase(),
          }
        : row.kind === "INSTALLMENT"
          ? {
              tipo: "EGRESO" as TransactionType,
              moneda: row.plan.moneda,
              categoryId: row.plan.category_id,
              es_fijo: Boolean(row.plan.es_fijo),
              es_necesario: row.plan.es_necesario,
              searchText: `${row.plan.descripcion} ${row.cardName}`.toLowerCase(),
            }
          : {
              tipo: "EGRESO" as TransactionType,
              moneda: "ARS" as const,
              categoryId: null as string | null,
              es_fijo: true,
              es_necesario: true,
              searchText: `impuestos y cargos resumen ${row.cardName}`.toLowerCase(),
            };

    if (searchNorm && !meta.searchText.includes(searchNorm)) return false;

    const selectedCardId = parseCardIdFromTipoFilter(tipoFilter);
    if (tipoFilter === "CUOTAS") {
      if (!isMultiInstallmentRow(row)) return false;
    } else if (tipoFilter === "TARJETAS_ALL") {
      if (!isCardMovementRow(row)) return false;
    } else if (selectedCardId !== null) {
      if (getMovementRowCardId(row) !== selectedCardId) return false;
    } else if (tipoFilter !== "ALL" && meta.tipo !== tipoFilter) {
      return false;
    }

    if (categoryFilter === "GENERAL") {
      if (row.kind === "CARD_TAX" || meta.categoryId !== null) return false;
    } else if (categoryFilter !== "ALL") {
      if (row.kind === "CARD_TAX" || meta.categoryId !== categoryFilter) return false;
    }

    if (currencyFilter !== "ALL" && meta.moneda !== currencyFilter) return false;

    if (quadrant !== "ALL") {
      if (meta.tipo !== "EGRESO") return false;
      if (quadrant === "FIJO_NECESARIO" && !(meta.es_fijo && meta.es_necesario))
        return false;
      if (quadrant === "FIJO_EVITABLE" && !(meta.es_fijo && !meta.es_necesario))
        return false;
      if (quadrant === "VAR_NECESARIO" && !(!meta.es_fijo && meta.es_necesario))
        return false;
      if (quadrant === "VAR_EVITABLE" && !(!meta.es_fijo && !meta.es_necesario))
        return false;
    }
    return true;
  });

  if (sortBy === "DATE_DESC") {
    return [...filtered].sort(
      (a, b) => b.sortDate.localeCompare(a.sortDate) || a.id.localeCompare(b.id)
    );
  }

  if (sortBy === "DATE_ASC") {
    return [...filtered].sort(
      (a, b) => a.sortDate.localeCompare(b.sortDate) || a.id.localeCompare(b.id)
    );
  }

  const amountCache = new Map<string, number>();
  const getAmount = (row: UnifiedMovementRow): number => {
    let cached = amountCache.get(row.id);
    if (cached === undefined) {
      cached = getMovementRowAmountArs(row, currentFxRate);
      amountCache.set(row.id, cached);
    }
    return cached;
  };

  if (sortBy === "AMOUNT_DESC") {
    return [...filtered].sort((a, b) => {
      const diff = getAmount(b) - getAmount(a);
      if (Math.abs(diff) > 0.001) return diff;
      return b.sortDate.localeCompare(a.sortDate) || a.id.localeCompare(b.id);
    });
  }

  if (sortBy === "AMOUNT_ASC") {
    return [...filtered].sort((a, b) => {
      const diff = getAmount(a) - getAmount(b);
      if (Math.abs(diff) > 0.001) return diff;
      return b.sortDate.localeCompare(a.sortDate) || a.id.localeCompare(b.id);
    });
  }

  // INSTALLMENTS_FIRST: cuotas (> 1) arriba ordenadas por monto real ARS descendente; el resto por fecha descendente
  return [...filtered].sort((a, b) => {
    const aInst = isMultiInstallmentRow(a) ? 0 : 1;
    const bInst = isMultiInstallmentRow(b) ? 0 : 1;
    if (aInst !== bInst) return aInst - bInst;

    if (aInst === 0) {
      const diff = getAmount(b) - getAmount(a);
      if (Math.abs(diff) > 0.001) return diff;
    }

    return b.sortDate.localeCompare(a.sortDate) || a.id.localeCompare(b.id);
  });
}
