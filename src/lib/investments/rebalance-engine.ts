import { calculateCedearArbitrage } from "@/lib/investments/arbitrage-engine";
import {
  ASSET_CLASS_META,
  ASSET_CLASS_ORDER,
  calculateEstimatedBrokerFee,
  POPULAR_ASSETS_CATALOG,
} from "@/lib/investments/catalog";
import { evaluateFeaturedValuationLive } from "@/lib/investments/destacados-engine";
import { FEATURED_CEDEARS_RGG } from "@/lib/investments/destacados-data";
import type {
  BilingualMoney,
  InvestmentAsset,
  InvestmentAssetClass,
  InvestmentSettings,
  MarketQuote,
  PortfolioSummary,
  SavedValuation,
} from "@/types/investments";

export interface SmartDcaInput {
  mode: "BY_CLASS" | "BY_ASSET";
  rebalanceStrategy: "FLOW_ONLY" | "FULL_REBALANCE";
  contributionAmount: number;
  contributionCurrency: "USD" | "ARS";
  referenceFxRate: number;
  mepRate: number;
  cclRate: number;
  settings: InvestmentSettings;
  targets: Record<string, number>;
  summary: PortfolioSummary;
  assets: InvestmentAsset[];
  quotes: Record<string, MarketQuote>;
  valuations: SavedValuation[];
}

export interface RebalanceBucketRow {
  key: string;
  label: string;
  currentValue: BilingualMoney;
  currentWeightPct: number;
  targetWeightPct: number;
  driftPct: number;
  driftValue: BilingualMoney;
  projectedValue: BilingualMoney;
  projectedWeightPct: number;
  status: "SUBPONDERADO" | "EN_RANGO" | "SOBREPONDERADO";
}

export interface SmartDcaOrder {
  orderId: string;
  action: "COMPRA" | "VENTA";
  bucketKey: string;
  assetId?: string;
  catalogTicker?: string;
  ticker: string;
  nombre: string;
  assetClass: InvestmentAssetClass;
  allocationReason: string;
  opportunityBadge: string | null;
  grossAmount: BilingualMoney;
  estimatedFee: BilingualMoney;
  netInvested: BilingualMoney;
  estimatedUnits: number;
  unitPriceArs: number;
  unitPriceUsd: number;
  recommendedCurrencyRoute: "ARS" | "USD" | "EMPATE" | "UNICA";
  routeSavingsPct: number;
  suggestedOperationCurrency: "ARS" | "USD";
  suggestedOperationUnitPrice: number;
}

export interface SmartDcaResult {
  contribution: BilingualMoney;
  currentTotal: BilingualMoney;
  projectedTotal: BilingualMoney;
  targetSumPct: number;
  isTargetSumValid: boolean;
  buckets: RebalanceBucketRow[];
  orders: SmartDcaOrder[];
  residualCash: BilingualMoney;
}

function round(n: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

function toBilingualFromUsd(usd: number, fx: number): BilingualMoney {
  return {
    usd: round(usd, 2),
    ars: round(usd * fx, 2),
  };
}

function resolveCandidateArbitrageRoute(params: {
  ticker: string;
  tickerUsd: string | null;
  assetClass: InvestmentAssetClass;
  ratioCedear: number | null;
  quoteUnitDivisor: number;
  quote?: MarketQuote;
  contributionCurrency: "ARS" | "USD";
  mepRate: number;
  cclRate: number;
  settings: InvestmentSettings;
  amountInInputCurrency: number;
  side: "COMPRA" | "VENTA";
}): {
  route: "ARS" | "USD" | "EMPATE" | "UNICA";
  savingsPct: number;
  opCurrency: "ARS" | "USD";
  unitPrice: number;
} {
  const q = params.quote;
  const arbClass: "CEDEAR" | "ETF" | "BONO" | "ON" | null =
    params.assetClass === "CEDEAR" ||
    params.assetClass === "ETF" ||
    params.assetClass === "BONO" ||
    params.assetClass === "ON"
      ? params.assetClass
      : null;

  const safeFx = params.cclRate > 0 ? params.cclRate : params.mepRate || 1;
  const quotePriceArs = q
    ? q.currency === "ARS"
      ? q.price
      : q.price * safeFx
    : 0;
  const quotePriceUsd = q
    ? (q.priceUsd && q.priceUsd > 0
        ? q.priceUsd
        : q.currency === "USD"
          ? q.price
          : q.price / safeFx)
    : 0;

  if (arbClass && q && quotePriceArs > 0 && quotePriceUsd > 0) {
    const totalFeePct =
      params.settings.comision_broker_pct +
      params.settings.derechos_mercado_pct +
      (params.settings.comision_broker_pct * params.settings.iva_comisiones_pct) /
        100;

    const arb = calculateCedearArbitrage({
      ticker: params.ticker,
      tickerUsd: params.tickerUsd ?? `${params.ticker}D`,
      assetClass: arbClass,
      side: params.side,
      quoteUnitDivisor: params.quoteUnitDivisor || 1,
      ratioCedear: params.ratioCedear,
      priceArs: quotePriceArs,
      priceUsd: quotePriceUsd,
      mepRate: params.mepRate,
      cclRate: params.cclRate,
      feePct: totalFeePct,
      includeMepConversionFee: false,
      fundingSource: params.contributionCurrency === "USD" ? "SOLO_USD" : "SOLO_ARS",
      inputMode: params.contributionCurrency === "USD" ? "MONTO_USD" : "MONTO_ARS",
      amount: Math.max(1, params.amountInInputCurrency),
    });

    if (arb.valid) {
      const useUsd = arb.winner === "USD";
      const unitPrice = useUsd ? quotePriceUsd : quotePriceArs;
      return {
        route: arb.winner,
        savingsPct: round(arb.savingsPct, 2),
        opCurrency: useUsd ? "USD" : "ARS",
        unitPrice,
      };
    }
  }

  const fallbackUsd = quotePriceUsd;
  const fallbackArs = quotePriceArs;
  if (params.contributionCurrency === "USD" && fallbackUsd > 0) {
    return {
      route: "UNICA",
      savingsPct: 0,
      opCurrency: "USD",
      unitPrice: fallbackUsd,
    };
  }
  return {
    route: "UNICA",
    savingsPct: 0,
    opCurrency: fallbackArs > 0 ? "ARS" : "USD",
    unitPrice: fallbackArs > 0 ? fallbackArs : fallbackUsd,
  };
}

/**
 * Motor 100% bimonetario (USD + ARS) para Asistente de Rebalanceo y Smart DCA.
 * Permite ingresar aportes en ARS o USD y recomienda órdenes en la especie (ARS vs D) más conveniente.
 */
export function computeSmartDcaPlan(input: SmartDcaInput): SmartDcaResult {
  const fx = input.referenceFxRate > 0 ? input.referenceFxRate : 1;
  const rawContribution = Math.max(0, Number(input.contributionAmount) || 0);
  const contributionUsd =
    input.contributionCurrency === "ARS" ? rawContribution / fx : rawContribution;
  const contribution = toBilingualFromUsd(contributionUsd, fx);

  const currentTotalUsd = Math.max(0, input.summary.totalValuacionUsd);
  const projectedTotalUsd = currentTotalUsd + contributionUsd;

  // Mapa de oportunidad por ticker (cruzando Destacados + Fair Value)
  const opportunityByTicker = new Map<
    string,
    { score: number; badge: string }
  >();

  for (const val of input.valuations) {
    if (val.estado_tesis === "DESCARTADA") continue;
    let score = val.margen_seguridad_pct;
    let badge = `MoS ${round(val.margen_seguridad_pct, 0)}%`;
    if (val.estado_tesis === "COMPRAR") {
      score += 15;
      badge = `Fair Value COMPRAR (+${round(val.margen_seguridad_pct, 0)}%)`;
    }
    if (val.es_favorito) score += 5;
    opportunityByTicker.set(val.ticker.toUpperCase(), { score, badge });
    if (val.ticker_cedear) {
      opportunityByTicker.set(val.ticker_cedear.toUpperCase(), { score, badge });
    }
  }

  for (const item of FEATURED_CEDEARS_RGG) {
    const ev = evaluateFeaturedValuationLive({
      item,
      portfolioSummary: input.summary,
      cclRate: input.cclRate,
    });
    const boost =
      ev.entryStatus === "EN_ZONA_COMPRA"
        ? 30 + (ev.activeTrancheNumber ?? 1) * 5
        : ev.entryStatus === "INMINENTE"
          ? 15
          : 0;
    const score = ev.liveMoSRggPct + boost;
    const badge =
      ev.entryStatus === "EN_ZONA_COMPRA"
        ? `Destacado T${ev.activeTrancheNumber ?? 1} (MoS ${round(ev.liveMoSRggPct, 0)}%)`
        : `Destacado MoS ${round(ev.liveMoSRggPct, 0)}%`;

    for (const tk of [item.tickerUsa, item.tickerCedear].filter(Boolean) as string[]) {
      const prev = opportunityByTicker.get(tk.toUpperCase());
      if (!prev || score > prev.score) {
        opportunityByTicker.set(tk.toUpperCase(), { score, badge });
      }
    }
  }

  // Construcción de buckets (BY_CLASS o BY_ASSET)
  interface InternalBucket {
    key: string;
    label: string;
    currentUsd: number;
    targetPct: number;
    desiredDeltaUsd: number;
    buyAllocatedUsd: number;
    sellAllocatedUsd: number;
  }

  const bucketMap = new Map<string, InternalBucket>();

  if (input.mode === "BY_CLASS") {
    const classesWithData = new Set<InvestmentAssetClass>(ASSET_CLASS_ORDER);
    for (const k of Object.keys(input.targets)) {
      if (ASSET_CLASS_ORDER.includes(k as InvestmentAssetClass)) {
        classesWithData.add(k as InvestmentAssetClass);
      }
    }

    for (const cls of classesWithData) {
      const alloc = input.summary.allocations.find((a) => a.assetClass === cls);
      const currentUsd = alloc?.valuacionUsd ?? 0;
      const targetPct = Math.max(0, Number(input.targets[cls] ?? 0));
      if (currentUsd <= 0 && targetPct <= 0) continue;

      bucketMap.set(cls, {
        key: cls,
        label: ASSET_CLASS_META[cls].label,
        currentUsd,
        targetPct,
        desiredDeltaUsd: 0,
        buyAllocatedUsd: 0,
        sellAllocatedUsd: 0,
      });
    }
  } else {
    // BY_ASSET: todos los activos en cartera o incluidos en targets
    for (const pos of input.summary.positions) {
      const key = pos.asset.ticker.toUpperCase();
      bucketMap.set(key, {
        key,
        label: `${pos.asset.ticker} · ${pos.asset.nombre}`,
        currentUsd: pos.valuacionUsd,
        targetPct: Math.max(0, Number(input.targets[key] ?? 0)),
        desiredDeltaUsd: 0,
        buyAllocatedUsd: 0,
        sellAllocatedUsd: 0,
      });
    }
    for (const [k, target] of Object.entries(input.targets)) {
      const key = k.trim().toUpperCase();
      if (!key || target <= 0 || bucketMap.has(key)) continue;
      const asset = input.assets.find((a) => a.ticker.toUpperCase() === key);
      const seed = POPULAR_ASSETS_CATALOG.find((s) => s.ticker.toUpperCase() === key);
      bucketMap.set(key, {
        key,
        label: `${key} · ${asset?.nombre ?? seed?.nombre ?? key}`,
        currentUsd: 0,
        targetPct: target,
        desiredDeltaUsd: 0,
        buyAllocatedUsd: 0,
        sellAllocatedUsd: 0,
      });
    }
  }

  const bucketsList = Array.from(bucketMap.values());
  const targetSumPct = round(
    bucketsList.reduce((acc, b) => acc + b.targetPct, 0),
    2
  );
  const isTargetSumValid = Math.abs(targetSumPct - 100) <= 0.5;
  const effectiveWeightBase = targetSumPct > 0 ? targetSumPct : 100;

  let totalPositiveGap = 0;
  for (const b of bucketsList) {
    const normalizedTarget = b.targetPct / effectiveWeightBase;
    const idealProjectedUsd = projectedTotalUsd * normalizedTarget;
    b.desiredDeltaUsd = idealProjectedUsd - b.currentUsd;
    if (b.desiredDeltaUsd > 0) {
      totalPositiveGap += b.desiredDeltaUsd;
    }
  }

  // Estrategia: FLOW_ONLY reparte el aporte proporcionalmente a las brechas positivas;
  // FULL_REBALANCE además vende los excedentes y redistribuye el total disponible.
  let deployableCashUsd = contributionUsd;
  if (input.rebalanceStrategy === "FULL_REBALANCE") {
    for (const b of bucketsList) {
      if (b.desiredDeltaUsd < -5) {
        const sellUsd = Math.abs(b.desiredDeltaUsd);
        b.sellAllocatedUsd = sellUsd;
        deployableCashUsd += sellUsd;
      }
    }
  }

  if (deployableCashUsd > 0 && totalPositiveGap > 0) {
    for (const b of bucketsList) {
      if (b.desiredDeltaUsd > 0) {
        b.buyAllocatedUsd =
          deployableCashUsd * (b.desiredDeltaUsd / totalPositiveGap);
      }
    }
  }

  // Generar órdenes accionables
  const orders: SmartDcaOrder[] = [];
  let allocatedUsd = 0;

  const findAssetQuote = (asset: InvestmentAsset): MarketQuote | undefined =>
    input.quotes[asset.id];

  for (const b of bucketsList) {
    // Órdenes de VENTA (solo en FULL_REBALANCE)
    if (b.sellAllocatedUsd >= 5) {
      const candidates =
        input.mode === "BY_ASSET"
          ? input.summary.positions.filter(
              (p) => p.asset.ticker.toUpperCase() === b.key
            )
          : input.summary.positions
              .filter((p) => p.asset.asset_class === b.key)
              .sort((a, z) => z.valuacionUsd - a.valuacionUsd);

      let remainingSell = b.sellAllocatedUsd;
      for (const pos of candidates) {
        if (remainingSell < 5) break;
        const chunkUsd = Math.min(remainingSell, pos.valuacionUsd);
        remainingSell -= chunkUsd;
        const q = findAssetQuote(pos.asset);
        const route = resolveCandidateArbitrageRoute({
          ticker: pos.asset.ticker,
          tickerUsd: pos.asset.ticker_usd,
          assetClass: pos.asset.asset_class,
          ratioCedear: pos.asset.ratio_cedear,
          quoteUnitDivisor: pos.asset.quote_unit_divisor,
          quote: q,
          contributionCurrency: input.contributionCurrency,
          mepRate: input.mepRate,
          cclRate: input.cclRate,
          settings: input.settings,
          amountInInputCurrency:
            input.contributionCurrency === "USD" ? chunkUsd : chunkUsd * fx,
          side: "VENTA",
        });
        const feeCalc = calculateEstimatedBrokerFee(
          route.opCurrency === "USD" ? chunkUsd : chunkUsd * fx,
          input.settings,
          pos.asset.asset_class
        );
        const feeUsd =
          route.opCurrency === "USD"
            ? feeCalc.totalGastos
            : feeCalc.totalGastos / fx;

        const divisor = pos.asset.quote_unit_divisor || 1;
        const pricePerUnitUsd = Math.max(
          0.0001,
          pos.precioActualUsd > 0
            ? pos.precioActualUsd
            : route.unitPrice / (route.opCurrency === "USD" ? divisor : fx * divisor)
        );
        const estUnits =
          pos.asset.asset_class === "CRIPTO" || pos.asset.asset_class === "FCI"
            ? round(chunkUsd / pricePerUnitUsd, 4)
            : Math.max(1, Math.floor(chunkUsd / pricePerUnitUsd));

        orders.push({
          orderId: `sell-${b.key}-${pos.asset.ticker}`,
          action: "VENTA",
          bucketKey: b.key,
          assetId: pos.asset.id,
          catalogTicker: pos.asset.ticker,
          ticker: pos.asset.ticker,
          nombre: pos.asset.nombre,
          assetClass: pos.asset.asset_class,
          allocationReason: `Sobreponderado en ${round(Math.abs(b.desiredDeltaUsd), 0)} USD sobre tu ponderación objetivo.`,
          opportunityBadge: null,
          grossAmount: toBilingualFromUsd(chunkUsd, fx),
          estimatedFee: toBilingualFromUsd(feeUsd, fx),
          netInvested: toBilingualFromUsd(Math.max(0, chunkUsd - feeUsd), fx),
          estimatedUnits: estUnits,
          unitPriceArs: round(pos.precioActualArs * divisor, 2),
          unitPriceUsd: round(pos.precioActualUsd * divisor, 4),
          recommendedCurrencyRoute: route.route,
          routeSavingsPct: route.savingsPct,
          suggestedOperationCurrency: route.opCurrency,
          suggestedOperationUnitPrice: round(route.unitPrice, 4),
        });
      }
    }

    // Órdenes de COMPRA (Smart DCA / flujo entrante)
    if (b.buyAllocatedUsd < 1) continue;

    let chosenAsset: InvestmentAsset | null = null;
    let chosenSeed = POPULAR_ASSETS_CATALOG.find(
      (s) => s.ticker.toUpperCase() === b.key
    );

    if (input.mode === "BY_ASSET") {
      chosenAsset =
        input.assets.find((a) => a.ticker.toUpperCase() === b.key) ?? null;
    } else {
      const classAssets = input.assets.filter((a) => a.asset_class === b.key);
      if (classAssets.length > 0) {
        // Priorizar por mejor oportunidad (Destacados / Fair Value MoS) y luego menor peso actual
        chosenAsset = [...classAssets].sort((a, z) => {
          const scoreA =
            opportunityByTicker.get(a.ticker.toUpperCase())?.score ??
            opportunityByTicker.get((a.ticker_usa ?? "").toUpperCase())?.score ??
            0;
          const scoreZ =
            opportunityByTicker.get(z.ticker.toUpperCase())?.score ??
            opportunityByTicker.get((z.ticker_usa ?? "").toUpperCase())?.score ??
            0;
          if (scoreZ !== scoreA) return scoreZ - scoreA;
          const valA =
            input.summary.positions.find((p) => p.asset.id === a.id)?.valuacionUsd ?? 0;
          const valZ =
            input.summary.positions.find((p) => p.asset.id === z.id)?.valuacionUsd ?? 0;
          return valA - valZ;
        })[0];
      } else {
        // Tomar el primer activo representativo del catálogo para esa clase
        const candidates = POPULAR_ASSETS_CATALOG.filter(
          (s) => s.asset_class === b.key
        );
        if (candidates.length > 0) {
          chosenSeed = [...candidates].sort((a, z) => {
            const sA =
              opportunityByTicker.get(a.ticker.toUpperCase())?.score ??
              opportunityByTicker.get((a.ticker_usa ?? "").toUpperCase())?.score ??
              0;
            const sZ =
              opportunityByTicker.get(z.ticker.toUpperCase())?.score ??
              opportunityByTicker.get((z.ticker_usa ?? "").toUpperCase())?.score ??
              0;
            return sZ - sA;
          })[0];
        }
      }
    }

    const ticker = chosenAsset?.ticker ?? chosenSeed?.ticker ?? b.key;
    const nombre = chosenAsset?.nombre ?? chosenSeed?.nombre ?? b.label;
    const assetClass =
      chosenAsset?.asset_class ??
      chosenSeed?.asset_class ??
      (ASSET_CLASS_ORDER.includes(b.key as InvestmentAssetClass)
        ? (b.key as InvestmentAssetClass)
        : "CEDEAR");
    const divisor =
      chosenAsset?.quote_unit_divisor ?? chosenSeed?.quote_unit_divisor ?? 1;
    const quote = chosenAsset ? findAssetQuote(chosenAsset) : undefined;
    const pos = chosenAsset
      ? input.summary.positions.find((p) => p.asset.id === chosenAsset.id)
      : undefined;

    const route = resolveCandidateArbitrageRoute({
      ticker,
      tickerUsd: chosenAsset?.ticker_usd ?? chosenSeed?.ticker_usd ?? null,
      assetClass,
      ratioCedear: chosenAsset?.ratio_cedear ?? chosenSeed?.ratio_cedear ?? null,
      quoteUnitDivisor: divisor,
      quote,
      contributionCurrency: input.contributionCurrency,
      mepRate: input.mepRate,
      cclRate: input.cclRate,
      settings: input.settings,
      amountInInputCurrency:
        input.contributionCurrency === "USD"
          ? b.buyAllocatedUsd
          : b.buyAllocatedUsd * fx,
      side: "COMPRA",
    });

    const feeCalc = calculateEstimatedBrokerFee(
      route.opCurrency === "USD" ? b.buyAllocatedUsd : b.buyAllocatedUsd * fx,
      input.settings,
      assetClass
    );
    const feeUsd =
      route.opCurrency === "USD"
        ? feeCalc.totalGastos
        : feeCalc.totalGastos / fx;
    const netUsd = Math.max(0, b.buyAllocatedUsd - feeUsd);

    const pricePerQuoteUsd =
      route.unitPrice > 0
        ? route.opCurrency === "USD"
          ? route.unitPrice
          : route.unitPrice / fx
        : (pos?.precioCotizacionActualUsd ?? 0);
    const pricePerSingleUnitUsd = pricePerQuoteUsd / Math.max(1, divisor);

    const estUnits =
      pricePerSingleUnitUsd > 0
        ? assetClass === "CRIPTO" || assetClass === "FCI"
          ? round(netUsd / pricePerSingleUnitUsd, 4)
          : Math.max(0, Math.floor(netUsd / pricePerSingleUnitUsd))
        : 0;

    const opp =
      opportunityByTicker.get(ticker.toUpperCase()) ??
      (chosenAsset?.ticker_usa
        ? opportunityByTicker.get(chosenAsset.ticker_usa.toUpperCase())
        : undefined) ??
      (chosenSeed?.ticker_usa
        ? opportunityByTicker.get(chosenSeed.ticker_usa.toUpperCase())
        : undefined);

    allocatedUsd += b.buyAllocatedUsd;

    orders.push({
      orderId: `buy-${b.key}-${ticker}`,
      action: "COMPRA",
      bucketKey: b.key,
      assetId: chosenAsset?.id,
      catalogTicker: ticker,
      ticker,
      nombre,
      assetClass,
      allocationReason: opp
        ? `Subponderado + oportunidad destacada (${opp.badge}).`
        : `Subponderado respecto a tu ponderación objetivo (${round(b.targetPct, 1)}%).`,
      opportunityBadge: opp?.badge ?? null,
      grossAmount: toBilingualFromUsd(b.buyAllocatedUsd, fx),
      estimatedFee: toBilingualFromUsd(feeUsd, fx),
      netInvested: toBilingualFromUsd(netUsd, fx),
      estimatedUnits: estUnits,
      unitPriceArs: round((pricePerQuoteUsd || 0) * fx, 2),
      unitPriceUsd: round(pricePerQuoteUsd || 0, 4),
      recommendedCurrencyRoute: route.route,
      routeSavingsPct: route.savingsPct,
      suggestedOperationCurrency: route.opCurrency,
      suggestedOperationUnitPrice: round(
        route.unitPrice > 0
          ? route.unitPrice
          : route.opCurrency === "USD"
            ? pricePerQuoteUsd
            : pricePerQuoteUsd * fx,
        4
      ),
    });
  }

  const buckets: RebalanceBucketRow[] = bucketsList.map((b) => {
    const currentWeightPct =
      currentTotalUsd > 0 ? round((b.currentUsd / currentTotalUsd) * 100, 2) : 0;
    const projectedUsd = Math.max(
      0,
      b.currentUsd + b.buyAllocatedUsd - b.sellAllocatedUsd
    );
    const projectedWeightPct =
      projectedTotalUsd > 0
        ? round((projectedUsd / projectedTotalUsd) * 100, 2)
        : 0;
    const driftPct = round(currentWeightPct - b.targetPct, 2);
    const idealCurrentUsd =
      currentTotalUsd * (b.targetPct / Math.max(1, effectiveWeightBase));
    const driftUsd = b.currentUsd - idealCurrentUsd;
    const status: RebalanceBucketRow["status"] =
      driftPct < -1.5
        ? "SUBPONDERADO"
        : driftPct > 1.5
          ? "SOBREPONDERADO"
          : "EN_RANGO";

    return {
      key: b.key,
      label: b.label,
      currentValue: toBilingualFromUsd(b.currentUsd, fx),
      currentWeightPct,
      targetWeightPct: round(b.targetPct, 2),
      driftPct,
      driftValue: toBilingualFromUsd(driftUsd, fx),
      projectedValue: toBilingualFromUsd(projectedUsd, fx),
      projectedWeightPct,
      status,
    };
  });

  buckets.sort((a, b) => a.driftPct - b.driftPct);

  const residualUsd = Math.max(0, deployableCashUsd - allocatedUsd);

  return {
    contribution,
    currentTotal: toBilingualFromUsd(currentTotalUsd, fx),
    projectedTotal: toBilingualFromUsd(projectedTotalUsd, fx),
    targetSumPct,
    isTargetSumValid,
    buckets,
    orders,
    residualCash: toBilingualFromUsd(residualUsd, fx),
  };
}
