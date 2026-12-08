import { ASSET_CLASS_META } from "@/lib/investments/catalog";
import type { Currency, ExchangeRateType } from "@/types/finance";
import type {
  AssetClassAllocation,
  InvestmentAsset,
  InvestmentReferenceDollar,
  InvestmentTransaction,
  MarketQuote,
  MarketQuoteSource,
  PortfolioPosition,
  PortfolioSummary,
  TransactionPpcPreview,
} from "@/types/investments";

const QTY_EPSILON = 1e-8;

export function getEffectiveDivisor(divisor?: number | null): number {
  return divisor && Number.isFinite(divisor) && divisor > 0 ? divisor : 1;
}

export function getEffectiveUnitPrice(
  quotedPrice: number,
  quoteUnitDivisor?: number | null
): number {
  if (!Number.isFinite(quotedPrice) || quotedPrice <= 0) return 0;
  return quotedPrice / getEffectiveDivisor(quoteUnitDivisor);
}

export function getReferenceRateForAsset(
  asset: Pick<InvestmentAsset, "asset_class">,
  ratesMap: Record<ExchangeRateType, number>,
  referenceDollar: InvestmentReferenceDollar
): number {
  if (asset.asset_class === "CRIPTO") {
    return ratesMap.CRIPTO > 0 ? ratesMap.CRIPTO : ratesMap[referenceDollar] || 1;
  }
  const chosen = ratesMap[referenceDollar];
  return chosen > 0 ? chosen : ratesMap.CCL || ratesMap.MEP || 1;
}

export function convertDualCurrency(
  amount: number,
  currency: Currency,
  fxRate: number
): { ars: number; usd: number } {
  const safeRate = fxRate > 0 ? fxRate : 1;
  if (!Number.isFinite(amount)) return { ars: 0, usd: 0 };
  if (currency === "USD") {
    return {
      ars: amount * safeRate,
      usd: amount,
    };
  }
  return {
    ars: amount,
    usd: amount / safeRate,
  };
}

export function sortTransactionsChronologically(
  transactions: InvestmentTransaction[]
): InvestmentTransaction[] {
  return [...transactions].sort((a, b) => {
    const byDate = a.fecha.localeCompare(b.fecha);
    if (byDate !== 0) return byDate;
    const byCreated = (a.created_at ?? "").localeCompare(b.created_at ?? "");
    if (byCreated !== 0) return byCreated;
    return a.id.localeCompare(b.id);
  });
}

export function getTransactionAmounts(
  tx: Pick<
    InvestmentTransaction,
    "tipo" | "cantidad" | "precio_unitario" | "moneda" | "comision" | "impuestos" | "fx_rate_snapshot"
  >,
  quoteUnitDivisor?: number | null
): {
  brutoOriginal: number;
  gastosOriginal: number;
  netoOriginal: number;
  brutoArs: number;
  brutoUsd: number;
  gastosArs: number;
  gastosUsd: number;
} {
  const safeFx = tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : 1;
  const qty = Math.max(0, Number(tx.cantidad) || 0);
  const unitPrice = Math.max(0, Number(tx.precio_unitario) || 0);
  const comision = Math.max(0, Number(tx.comision) || 0);
  const impuestos = Math.max(0, Number(tx.impuestos) || 0);

  let brutoOriginal = 0;
  if (tx.tipo === "DIVIDENDO") {
    brutoOriginal =
      qty > 0
        ? qty * getEffectiveUnitPrice(unitPrice, quoteUnitDivisor)
        : unitPrice;
  } else if (tx.tipo === "COMPRA" || tx.tipo === "VENTA") {
    brutoOriginal = qty * getEffectiveUnitPrice(unitPrice, quoteUnitDivisor);
  }

  const gastosOriginal = comision + impuestos;
  const netoOriginal =
    tx.tipo === "COMPRA"
      ? brutoOriginal + gastosOriginal
      : Math.max(0, brutoOriginal - gastosOriginal);

  const brutoDual = convertDualCurrency(brutoOriginal, tx.moneda, safeFx);
  const gastosDual = convertDualCurrency(gastosOriginal, tx.moneda, safeFx);

  return {
    brutoOriginal,
    gastosOriginal,
    netoOriginal,
    brutoArs: brutoDual.ars,
    brutoUsd: brutoDual.usd,
    gastosArs: gastosDual.ars,
    gastosUsd: gastosDual.usd,
  };
}

interface ReplayLedgerState {
  cantidad: number;
  costoTotalArs: number;
  costoTotalUsd: number;
  ppcArs: number;
  ppcUsd: number;
  gananciaRealizadaArs: number;
  gananciaRealizadaUsd: number;
  dividendosNetosArs: number;
  dividendosNetosUsd: number;
  operationsCount: number;
  lastOperationDate: string | null;
}

function replayTransactionsForAsset(
  transactions: InvestmentTransaction[],
  quoteUnitDivisor: number
): ReplayLedgerState {
  const ordered = sortTransactionsChronologically(transactions);

  let cantidad = 0;
  let costoTotalArs = 0;
  let costoTotalUsd = 0;
  let ppcArs = 0;
  let ppcUsd = 0;
  let gananciaRealizadaArs = 0;
  let gananciaRealizadaUsd = 0;
  let dividendosNetosArs = 0;
  let dividendosNetosUsd = 0;
  let lastOperationDate: string | null = null;

  for (const tx of ordered) {
    lastOperationDate = tx.fecha;
    const amounts = getTransactionAmounts(tx, quoteUnitDivisor);

    if (tx.tipo === "COMPRA") {
      const qty = Math.max(0, Number(tx.cantidad) || 0);
      if (qty <= 0) continue;

      costoTotalArs += amounts.brutoArs + amounts.gastosArs;
      costoTotalUsd += amounts.brutoUsd + amounts.gastosUsd;
      cantidad += qty;
      ppcArs = cantidad > QTY_EPSILON ? costoTotalArs / cantidad : 0;
      ppcUsd = cantidad > QTY_EPSILON ? costoTotalUsd / cantidad : 0;
      continue;
    }

    if (tx.tipo === "VENTA") {
      const requestedQty = Math.max(0, Number(tx.cantidad) || 0);
      if (requestedQty <= 0 || cantidad <= QTY_EPSILON) continue;

      const qtySold = Math.min(requestedQty, cantidad);
      const saleRatio = requestedQty > 0 ? qtySold / requestedQty : 1;
      const netoVentaArs = (amounts.brutoArs - amounts.gastosArs) * saleRatio;
      const netoVentaUsd = (amounts.brutoUsd - amounts.gastosUsd) * saleRatio;

      const costoVendidoArs = ppcArs * qtySold;
      const costoVendidoUsd = ppcUsd * qtySold;

      gananciaRealizadaArs += netoVentaArs - costoVendidoArs;
      gananciaRealizadaUsd += netoVentaUsd - costoVendidoUsd;

      cantidad -= qtySold;
      if (cantidad <= QTY_EPSILON) {
        cantidad = 0;
        costoTotalArs = 0;
        costoTotalUsd = 0;
        ppcArs = 0;
        ppcUsd = 0;
      } else {
        // PPP: el PPC de las unidades remanentes permanece invariante
        costoTotalArs = ppcArs * cantidad;
        costoTotalUsd = ppcUsd * cantidad;
      }
      continue;
    }

    if (tx.tipo === "SPLIT") {
      const factor = Number(tx.split_factor) || 0;
      if (factor > 0 && cantidad > QTY_EPSILON) {
        cantidad = cantidad * factor;
        ppcArs = costoTotalArs / cantidad;
        ppcUsd = costoTotalUsd / cantidad;
      }
      continue;
    }

    if (tx.tipo === "DIVIDENDO") {
      dividendosNetosArs += Math.max(0, amounts.brutoArs - amounts.gastosArs);
      dividendosNetosUsd += Math.max(0, amounts.brutoUsd - amounts.gastosUsd);
    }
  }

  return {
    cantidad,
    costoTotalArs,
    costoTotalUsd,
    ppcArs,
    ppcUsd,
    gananciaRealizadaArs,
    gananciaRealizadaUsd,
    dividendosNetosArs,
    dividendosNetosUsd,
    operationsCount: ordered.length,
    lastOperationDate,
  };
}

export function resolveAssetValuationPrice(params: {
  asset: InvestmentAsset;
  quote?: MarketQuote | null;
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
  fallbackPpcArs?: number;
  fallbackPpcUsd?: number;
}): {
  precioActualArs: number;
  precioActualUsd: number;
  precioCotizacionActualArs: number;
  precioCotizacionActualUsd: number;
  quoteSource: MarketQuoteSource | null;
  quoteChangePct: number | null;
  quoteUpdatedAt: string | null;
  hasLiveOrManualPrice: boolean;
} {
  const {
    asset,
    quote,
    ratesMap,
    referenceDollar,
    fallbackPpcArs = 0,
    fallbackPpcUsd = 0,
  } = params;

  const divisor = getEffectiveDivisor(asset.quote_unit_divisor);
  const fxRate = getReferenceRateForAsset(asset, ratesMap, referenceDollar);

  // 1. Override manual explícito del usuario
  if (asset.precio_manual_usd && asset.precio_manual_usd > 0) {
    const quotedUsd = asset.precio_manual_usd;
    const quotedArs = quotedUsd * fxRate;
    return {
      precioActualArs: quotedArs / divisor,
      precioActualUsd: quotedUsd / divisor,
      precioCotizacionActualArs: quotedArs,
      precioCotizacionActualUsd: quotedUsd,
      quoteSource: "MANUAL",
      quoteChangePct: null,
      quoteUpdatedAt: asset.updated_at ?? null,
      hasLiveOrManualPrice: true,
    };
  }

  if (asset.precio_manual_ars && asset.precio_manual_ars > 0) {
    const quotedArs = asset.precio_manual_ars;
    const quotedUsd = quotedArs / fxRate;
    return {
      precioActualArs: quotedArs / divisor,
      precioActualUsd: quotedUsd / divisor,
      precioCotizacionActualArs: quotedArs,
      precioCotizacionActualUsd: quotedUsd,
      quoteSource: "MANUAL",
      quoteChangePct: null,
      quoteUpdatedAt: asset.updated_at ?? null,
      hasLiveOrManualPrice: true,
    };
  }

  // 2. Cotización viva/cacheada de mercado
  if (quote && quote.price > 0) {
    if (quote.currency === "USD") {
      const quotedUsd = quote.price;
      const quotedArs = quotedUsd * fxRate;
      return {
        precioActualArs: quotedArs / divisor,
        precioActualUsd: quotedUsd / divisor,
        precioCotizacionActualArs: quotedArs,
        precioCotizacionActualUsd: quotedUsd,
        quoteSource: quote.source,
        quoteChangePct: quote.changePct,
        quoteUpdatedAt: quote.updatedAt,
        hasLiveOrManualPrice: true,
      };
    }

    const quotedArs = quote.price;
    const quotedUsd = quotedArs / fxRate;
    return {
      precioActualArs: quotedArs / divisor,
      precioActualUsd: quotedUsd / divisor,
      precioCotizacionActualArs: quotedArs,
      precioCotizacionActualUsd: quotedUsd,
      quoteSource: quote.source,
      quoteChangePct: quote.changePct,
      quoteUpdatedAt: quote.updatedAt,
      hasLiveOrManualPrice: true,
    };
  }

  // 3. Fallback neutral al PPC (evita mostrar -100% si aún no hay cotización)
  return {
    precioActualArs: fallbackPpcArs,
    precioActualUsd: fallbackPpcUsd,
    precioCotizacionActualArs: fallbackPpcArs * divisor,
    precioCotizacionActualUsd: fallbackPpcUsd * divisor,
    quoteSource: null,
    quoteChangePct: null,
    quoteUpdatedAt: null,
    hasLiveOrManualPrice: false,
  };
}

export function calculatePortfolioSummary(params: {
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  quotesByAssetId: Record<string, MarketQuote | undefined>;
  ratesMap: Record<ExchangeRateType, number>;
  referenceDollar: InvestmentReferenceDollar;
}): PortfolioSummary {
  const { assets, transactions, quotesByAssetId, ratesMap, referenceDollar } = params;

  const txByAssetId = new Map<string, InvestmentTransaction[]>();
  for (const tx of transactions) {
    const list = txByAssetId.get(tx.asset_id);
    if (list) {
      list.push(tx);
    } else {
      txByAssetId.set(tx.asset_id, [tx]);
    }
  }

  const activePositions: PortfolioPosition[] = [];
  const closedPositions: PortfolioPosition[] = [];

  for (const asset of assets) {
    const assetTxs = txByAssetId.get(asset.id) ?? [];
    if (assetTxs.length === 0) continue;

    const divisor = getEffectiveDivisor(asset.quote_unit_divisor);
    const ledger = replayTransactionsForAsset(assetTxs, divisor);
    const quote = quotesByAssetId[asset.id] ?? null;

    const valuation = resolveAssetValuationPrice({
      asset,
      quote,
      ratesMap,
      referenceDollar,
      fallbackPpcArs: ledger.ppcArs,
      fallbackPpcUsd: ledger.ppcUsd,
    });

    const valuacionArs = ledger.cantidad * valuation.precioActualArs;
    const valuacionUsd = ledger.cantidad * valuation.precioActualUsd;

    const gananciaNoRealizadaArs = valuacionArs - ledger.costoTotalArs;
    const gananciaNoRealizadaUsd = valuacionUsd - ledger.costoTotalUsd;
    const gananciaNoRealizadaPct =
      ledger.costoTotalUsd > QTY_EPSILON
        ? (gananciaNoRealizadaUsd / ledger.costoTotalUsd) * 100
        : 0;

    const retornoTotalArs =
      gananciaNoRealizadaArs + ledger.gananciaRealizadaArs + ledger.dividendosNetosArs;
    const retornoTotalUsd =
      gananciaNoRealizadaUsd + ledger.gananciaRealizadaUsd + ledger.dividendosNetosUsd;

    const totalCapitalBaseUsd =
      ledger.costoTotalUsd > QTY_EPSILON
        ? ledger.costoTotalUsd
        : Math.max(
            QTY_EPSILON,
            assetTxs
              .filter((t) => t.tipo === "COMPRA")
              .reduce((acc, t) => {
                const amt = getTransactionAmounts(t, divisor);
                return acc + amt.brutoUsd + amt.gastosUsd;
              }, 0)
          );

    const retornoTotalPct =
      totalCapitalBaseUsd > QTY_EPSILON
        ? (retornoTotalUsd / totalCapitalBaseUsd) * 100
        : 0;

    const position: PortfolioPosition = {
      asset,
      cantidad: ledger.cantidad,
      quoteUnitDivisor: divisor,
      ppcArs: ledger.ppcArs,
      ppcUsd: ledger.ppcUsd,
      ppcCotizacionArs: ledger.ppcArs * divisor,
      ppcCotizacionUsd: ledger.ppcUsd * divisor,
      costoTotalArs: ledger.costoTotalArs,
      costoTotalUsd: ledger.costoTotalUsd,
      precioActualArs: valuation.precioActualArs,
      precioActualUsd: valuation.precioActualUsd,
      precioCotizacionActualArs: valuation.precioCotizacionActualArs,
      precioCotizacionActualUsd: valuation.precioCotizacionActualUsd,
      quoteSource: valuation.quoteSource,
      quoteChangePct: valuation.quoteChangePct,
      quoteUpdatedAt: valuation.quoteUpdatedAt,
      hasLiveOrManualPrice: valuation.hasLiveOrManualPrice,
      valuacionArs,
      valuacionUsd,
      gananciaNoRealizadaArs,
      gananciaNoRealizadaUsd,
      gananciaNoRealizadaPct,
      gananciaRealizadaArs: ledger.gananciaRealizadaArs,
      gananciaRealizadaUsd: ledger.gananciaRealizadaUsd,
      dividendosNetosArs: ledger.dividendosNetosArs,
      dividendosNetosUsd: ledger.dividendosNetosUsd,
      retornoTotalArs,
      retornoTotalUsd,
      retornoTotalPct,
      pesoPct: 0,
      operationsCount: ledger.operationsCount,
      lastOperationDate: ledger.lastOperationDate,
    };

    if (ledger.cantidad > QTY_EPSILON) {
      activePositions.push(position);
    } else {
      closedPositions.push(position);
    }
  }

  activePositions.sort((a, b) => b.valuacionUsd - a.valuacionUsd);
  closedPositions.sort((a, b) =>
    (b.lastOperationDate ?? "").localeCompare(a.lastOperationDate ?? "")
  );

  const totalValuacionArs = activePositions.reduce((s, p) => s + p.valuacionArs, 0);
  const totalValuacionUsd = activePositions.reduce((s, p) => s + p.valuacionUsd, 0);
  const totalInvertidoArs = activePositions.reduce((s, p) => s + p.costoTotalArs, 0);
  const totalInvertidoUsd = activePositions.reduce((s, p) => s + p.costoTotalUsd, 0);
  const totalNoRealizadoArs = totalValuacionArs - totalInvertidoArs;
  const totalNoRealizadoUsd = totalValuacionUsd - totalInvertidoUsd;
  const totalNoRealizadoPct =
    totalInvertidoUsd > QTY_EPSILON
      ? (totalNoRealizadoUsd / totalInvertidoUsd) * 100
      : 0;

  const allPositions = [...activePositions, ...closedPositions];
  const totalRealizadoArs = allPositions.reduce(
    (s, p) => s + p.gananciaRealizadaArs,
    0
  );
  const totalRealizadoUsd = allPositions.reduce(
    (s, p) => s + p.gananciaRealizadaUsd,
    0
  );
  const totalDividendosArs = allPositions.reduce(
    (s, p) => s + p.dividendosNetosArs,
    0
  );
  const totalDividendosUsd = allPositions.reduce(
    (s, p) => s + p.dividendosNetosUsd,
    0
  );

  const totalRetornoArs =
    totalNoRealizadoArs + totalRealizadoArs + totalDividendosArs;
  const totalRetornoUsd =
    totalNoRealizadoUsd + totalRealizadoUsd + totalDividendosUsd;

  const totalHistoricalPurchasesUsd = transactions
    .filter((t) => t.tipo === "COMPRA")
    .reduce((acc, t) => {
      const asset = assets.find((a) => a.id === t.asset_id);
      const amt = getTransactionAmounts(t, asset?.quote_unit_divisor);
      return acc + amt.brutoUsd + amt.gastosUsd;
    }, 0);

  const returnDenominatorUsd =
    totalInvertidoUsd > QTY_EPSILON
      ? totalInvertidoUsd
      : totalHistoricalPurchasesUsd;

  const totalRetornoPct =
    returnDenominatorUsd > QTY_EPSILON
      ? (totalRetornoUsd / returnDenominatorUsd) * 100
      : 0;

  // Asignar pesos % sobre valuación total
  for (const pos of activePositions) {
    pos.pesoPct =
      totalValuacionUsd > QTY_EPSILON
        ? (pos.valuacionUsd / totalValuacionUsd) * 100
        : 0;
  }

  // Agrupación por clase de activo
  const classBucket = new Map<
    InvestmentAsset["asset_class"],
    { valuacionArs: number; valuacionUsd: number; count: number }
  >();

  for (const pos of activePositions) {
    const cls = pos.asset.asset_class;
    const prev = classBucket.get(cls) ?? {
      valuacionArs: 0,
      valuacionUsd: 0,
      count: 0,
    };
    prev.valuacionArs += pos.valuacionArs;
    prev.valuacionUsd += pos.valuacionUsd;
    prev.count += 1;
    classBucket.set(cls, prev);
  }

  const allocations: AssetClassAllocation[] = Array.from(classBucket.entries())
    .map(([assetClass, vals]) => {
      const meta = ASSET_CLASS_META[assetClass];
      return {
        assetClass,
        label: meta.pluralLabel,
        shortLabel: meta.shortLabel,
        color: meta.color,
        valuacionArs: vals.valuacionArs,
        valuacionUsd: vals.valuacionUsd,
        pesoPct:
          totalValuacionUsd > QTY_EPSILON
            ? (vals.valuacionUsd / totalValuacionUsd) * 100
            : 0,
        count: vals.count,
      };
    })
    .sort((a, b) => b.valuacionUsd - a.valuacionUsd);

  const byPerf = [...activePositions].sort(
    (a, b) => b.gananciaNoRealizadaPct - a.gananciaNoRealizadaPct
  );

  return {
    positions: activePositions,
    closedPositions,
    totalValuacionArs,
    totalValuacionUsd,
    totalInvertidoArs,
    totalInvertidoUsd,
    totalNoRealizadoArs,
    totalNoRealizadoUsd,
    totalNoRealizadoPct,
    totalRealizadoArs,
    totalRealizadoUsd,
    totalDividendosArs,
    totalDividendosUsd,
    totalRetornoArs,
    totalRetornoUsd,
    totalRetornoPct,
    allocations,
    bestPosition: byPerf.length > 0 ? byPerf[0] : null,
    worstPosition: byPerf.length > 1 ? byPerf[byPerf.length - 1] : null,
  };
}

export function previewTransactionImpact(params: {
  quoteUnitDivisor?: number | null;
  existingTransactions: InvestmentTransaction[];
  draftTx: Omit<InvestmentTransaction, "id" | "user_id" | "asset_id">;
  editingTxId?: string | null;
}): TransactionPpcPreview {
  const { quoteUnitDivisor, existingTransactions, draftTx, editingTxId } = params;
  const divisor = getEffectiveDivisor(quoteUnitDivisor);

  const baseTransactions = editingTxId
    ? existingTransactions.filter((t) => t.id !== editingTxId)
    : existingTransactions;

  const before = replayTransactionsForAsset(baseTransactions, divisor);

  const syntheticDraft: InvestmentTransaction = {
    ...draftTx,
    id: editingTxId ?? "__preview__",
    user_id: "__preview__",
    asset_id: "__preview__",
    created_at: new Date().toISOString(),
  };

  const after = replayTransactionsForAsset(
    [...baseTransactions, syntheticDraft],
    divisor
  );

  const amounts = getTransactionAmounts(syntheticDraft, divisor);
  const netoDual = convertDualCurrency(
    amounts.netoOriginal,
    syntheticDraft.moneda,
    syntheticDraft.fx_rate_snapshot
  );

  let estimatedRealizedPnlArs: number | null = null;
  let estimatedRealizedPnlUsd: number | null = null;
  if (syntheticDraft.tipo === "VENTA") {
    const pnlArs = after.gananciaRealizadaArs - before.gananciaRealizadaArs;
    const pnlUsd = after.gananciaRealizadaUsd - before.gananciaRealizadaUsd;
    estimatedRealizedPnlArs = pnlArs;
    estimatedRealizedPnlUsd = pnlUsd;
  }

  return {
    brutoOriginal: amounts.brutoOriginal,
    gastosOriginal: amounts.gastosOriginal,
    totalNetoOriginal: amounts.netoOriginal,
    totalNetoArs: netoDual.ars,
    totalNetoUsd: netoDual.usd,
    currentCantidad: before.cantidad,
    nextCantidad: after.cantidad,
    currentPpcArs: before.ppcArs,
    currentPpcUsd: before.ppcUsd,
    nextPpcArs: after.ppcArs,
    nextPpcUsd: after.ppcUsd,
    currentPpcCotizacionArs: before.ppcArs * divisor,
    currentPpcCotizacionUsd: before.ppcUsd * divisor,
    nextPpcCotizacionArs: after.ppcArs * divisor,
    nextPpcCotizacionUsd: after.ppcUsd * divisor,
    estimatedRealizedPnlArs,
    estimatedRealizedPnlUsd,
  };
}
