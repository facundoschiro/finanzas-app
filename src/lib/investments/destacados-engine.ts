import type {
  AdvisorFeaturedValuation,
  FeaturedLiveEvaluation,
  FeaturedPortfolioFit,
  LiveEntryZoneStatus,
  LiveTickerPrice,
  PortfolioSummary,
} from "@/types/investments";

function round(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function mapToMacroSectorGroup(sector: string | null | undefined): string {
  const raw = (sector ?? "").trim().toLowerCase();
  if (!raw) return "OTRO";
  if (raw.includes("semicond") || raw.includes("chip")) return "SEMICONDUCTORES";
  if (
    raw.includes("banco") ||
    raw.includes("financ") ||
    raw.includes("fintech") ||
    raw.includes("pago") ||
    raw.includes("seguro") ||
    raw.includes("holding") ||
    raw.includes("rating") ||
    raw.includes("capital")
  ) {
    return "FINANCIERO";
  }
  if (
    raw.includes("salud") ||
    raw.includes("farma") ||
    raw.includes("med") ||
    raw.includes("biotec") ||
    raw.includes("veterin")
  ) {
    return "SALUD";
  }
  if (
    raw.includes("defensivo") ||
    raw.includes("bebida") ||
    raw.includes("aliment") ||
    raw.includes("higiene") ||
    raw.includes("consumo masivo")
  ) {
    return "CONSUMO_DEFENSIVO";
  }
  if (
    raw.includes("real estate") ||
    raw.includes("reit") ||
    raw.includes("inmobil")
  ) {
    return "REAL_ESTATE";
  }
  if (
    raw.includes("energ") ||
    raw.includes("utilit") ||
    raw.includes("eléctr") ||
    raw.includes("electr") ||
    raw.includes("solar")
  ) {
    return "ENERGIA_UTILITIES";
  }
  if (
    raw.includes("industr") ||
    raw.includes("defensa") ||
    raw.includes("aeroesp") ||
    raw.includes("maquinaria")
  ) {
    return "INDUSTRIA_DEFENSA";
  }
  if (
    raw.includes("e-commerce") ||
    raw.includes("discrecional") ||
    raw.includes("retail") ||
    raw.includes("automot") ||
    raw.includes("viaje") ||
    raw.includes("turismo") ||
    raw.includes("lujo") ||
    raw.includes("entreten") ||
    raw.includes("restaur") ||
    raw.includes("indument") ||
    raw.includes("transporte") ||
    raw.includes("movilidad")
  ) {
    return "CONSUMO_DISCRECIONAL";
  }
  if (
    raw.includes("tecnolog") ||
    raw.includes("software") ||
    raw.includes("cloud") ||
    raw.includes("internet") ||
    raw.includes("publicidad")
  ) {
    return "TECNOLOGIA";
  }
  return raw.toUpperCase();
}

/**
 * Estima el RTP neto anualizado a 10 años al precio efectivo actual,
 * despejando el valor terminal implícito a 10 años (precio año 10 + dividendos netos)
 * a partir de los puntos de RTP informados por RGG.
 */
export function estimateLiveRtp10yPct(
  item: AdvisorFeaturedValuation,
  effectivePriceUsd: number
): number | null {
  if (!Number.isFinite(effectivePriceUsd) || effectivePriceUsd <= 0) {
    return null;
  }

  const pRef = item.precioReferenciaInformeUsd;
  const rRef = item.rtp10yPrecioInformePct;
  const pObj = item.precioObjetivoEntradaUsd;
  const rObj = item.rtp10yPrecioObjetivoPct;

  const hasRef =
    rRef !== null &&
    Number.isFinite(rRef) &&
    Number.isFinite(pRef) &&
    pRef > 0 &&
    rRef > -90;
  const hasObj =
    rObj !== null &&
    Number.isFinite(rObj) &&
    Number.isFinite(pObj) &&
    pObj > 0 &&
    rObj > -90;

  if (!hasRef && !hasObj) return null;

  let impliedTerminalWealth10y: number;

  if (hasRef && hasObj && Math.abs(pRef - pObj) > 0.01) {
    const wRef = pRef * Math.pow(1 + rRef! / 100, 10);
    const wObj = pObj * Math.pow(1 + rObj! / 100, 10);
    const t = Math.max(-0.5, Math.min(1.5, (effectivePriceUsd - pObj) / (pRef - pObj)));
    impliedTerminalWealth10y = wObj + t * (wRef - wObj);
    const minW = Math.min(wRef, wObj) * 0.85;
    const maxW = Math.max(wRef, wObj) * 1.15;
    impliedTerminalWealth10y = Math.max(minW, Math.min(maxW, impliedTerminalWealth10y));
  } else if (hasObj) {
    impliedTerminalWealth10y = pObj * Math.pow(1 + rObj! / 100, 10);
  } else {
    impliedTerminalWealth10y = pRef * Math.pow(1 + rRef! / 100, 10);
  }

  if (!Number.isFinite(impliedTerminalWealth10y) || impliedTerminalWealth10y <= 0) {
    return null;
  }

  const annualReturnPct =
    (Math.pow(impliedTerminalWealth10y / effectivePriceUsd, 0.1) - 1) * 100;
  return Number.isFinite(annualReturnPct) ? round(annualReturnPct, 2) : null;
}

export function evaluateFeaturedValuationLive(params: {
  item: AdvisorFeaturedValuation;
  liveQuote?: LiveTickerPrice | null;
  portfolioSummary?: PortfolioSummary | null;
  cclRate?: number;
}): FeaturedLiveEvaluation {
  const { item, liveQuote, portfolioSummary, cclRate = 0 } = params;

  const hasValidLive =
    Boolean(liveQuote) &&
    Number.isFinite(liveQuote!.price) &&
    liveQuote!.price > 0;
  const effectivePriceUsd = hasValidLive
    ? liveQuote!.price
    : item.precioReferenciaInformeUsd;

  const priceChangeVsReportPct =
    item.precioReferenciaInformeUsd > 0
      ? round(
          ((effectivePriceUsd - item.precioReferenciaInformeUsd) /
            item.precioReferenciaInformeUsd) *
            100,
          2
        )
      : 0;

  const canConvertCedear =
    Boolean(item.tickerCedear) &&
    Boolean(item.ratioCedear && item.ratioCedear > 0) &&
    Number.isFinite(cclRate) &&
    cclRate > 0;

  const cedearPriceArs = canConvertCedear
    ? round((effectivePriceUsd / item.ratioCedear!) * cclRate, 0)
    : null;
  const targetEntryCedearArs = canConvertCedear
    ? round((item.precioObjetivoEntradaUsd / item.ratioCedear!) * cclRate, 0)
    : null;

  const liveMoSRggPct =
    item.fairValueBaseUsd > 0
      ? round(
          ((item.fairValueBaseUsd - effectivePriceUsd) / item.fairValueBaseUsd) *
            100,
          2
        )
      : 0;

  const liveUpsideRggPct =
    effectivePriceUsd > 0
      ? round(
          ((item.fairValueBaseUsd - effectivePriceUsd) / effectivePriceUsd) *
            100,
          2
        )
      : 0;

  const liveMoSMorningstarPct =
    item.fairValueMorningstarUsd && item.fairValueMorningstarUsd > 0
      ? round(
          ((item.fairValueMorningstarUsd - effectivePriceUsd) /
            item.fairValueMorningstarUsd) *
            100,
          2
        )
      : null;

  const tramos = item.tramosEntradaUsd;
  const targetEntry = item.precioObjetivoEntradaUsd;

  // Negativo = caída porcentual necesaria desde el precio de hoy para tocar precioObjetivoEntradaUsd
  // Positivo o 0 = ya está en o por debajo del precio objetivo de entrada
  const distanceToEntryPct =
    effectivePriceUsd > 0
      ? round(((targetEntry - effectivePriceUsd) / effectivePriceUsd) * 100, 2)
      : 0;

  let activeTrancheNumber: number | null = null;
  let nextTrancheNumber: number | null = null;
  let nextTranchePriceUsd: number | null = null;
  let entryStatus: LiveEntryZoneStatus = "EN_ESPERA";

  const inBuyZone = effectivePriceUsd <= targetEntry * 1.005;
  const isReviewOnlyReport =
    item.veredictoInforme === "ZONA_REVISION" &&
    item.precioZonaRevisionUsd !== null &&
    Math.abs(item.precioZonaRevisionUsd - targetEntry) < 0.01;

  if (inBuyZone) {
    if (isReviewOnlyReport) {
      entryStatus = "ZONA_REVISION";
      activeTrancheNumber = null;
      nextTrancheNumber = 1;
      nextTranchePriceUsd = targetEntry;
    } else {
      entryStatus = "EN_ZONA_COMPRA";
      if (tramos.length > 0) {
        let matched = 0;
        for (let i = 0; i < tramos.length; i++) {
          if (effectivePriceUsd <= tramos[i] * 1.005) {
            matched = i + 1;
          }
        }
        activeTrancheNumber = Math.max(1, matched);
        if (activeTrancheNumber < tramos.length) {
          nextTrancheNumber = activeTrancheNumber + 1;
          nextTranchePriceUsd = tramos[activeTrancheNumber];
        }
      } else {
        activeTrancheNumber = 1;
      }
    }
  } else {
    nextTrancheNumber = 1;
    nextTranchePriceUsd = targetEntry;
    if (
      item.precioZonaRevisionUsd &&
      effectivePriceUsd <= item.precioZonaRevisionUsd * 1.005
    ) {
      entryStatus = "ZONA_REVISION";
    } else if (distanceToEntryPct >= -8) {
      // Si falta caer 8% o menos para alcanzar el precio objetivo de entrada → INMINENTE
      entryStatus = "INMINENTE";
    } else {
      entryStatus = "EN_ESPERA";
    }
  }

  const estimatedLiveRtp10yPct = estimateLiveRtp10yPct(item, effectivePriceUsd);

  // Encaje con el portfolio actual del usuario
  const targetUsaUpper = item.tickerUsa.toUpperCase();
  const targetUsaNoDash = targetUsaUpper.replace(/[-.]/g, "");
  const targetCedearUpper = item.tickerCedear?.toUpperCase() ?? null;
  const itemMacroSector = mapToMacroSectorGroup(item.sector);

  let matchedValuacionUsd = 0;
  let matchedWeightPct = 0;
  let matchedPpcUsd: number | null = null;
  let sectorWeightCurrentPct = 0;

  const positions = portfolioSummary?.positions ?? [];
  const totalPortfolioUsd = portfolioSummary?.totalValuacionUsd ?? 0;

  for (const pos of positions) {
    if (pos.cantidad <= 0) continue;

    const posTicker = pos.asset.ticker.toUpperCase();
    const posUsa = pos.asset.ticker_usa?.toUpperCase() ?? "";
    const posUsaNoDash = posUsa.replace(/[-.]/g, "");

    const isSameCompany =
      posUsa === targetUsaUpper ||
      (posUsaNoDash.length > 0 && posUsaNoDash === targetUsaNoDash) ||
      posTicker === targetUsaUpper ||
      posTicker === targetUsaNoDash ||
      (targetCedearUpper !== null && posTicker === targetCedearUpper);

    if (isSameCompany) {
      matchedValuacionUsd += pos.valuacionUsd;
      matchedWeightPct += pos.pesoPct;
      // Convertimos PPC a equivalente por 1 acción USA si la posición es un CEDEAR con ratio
      const posRatio =
        pos.asset.asset_class === "CEDEAR" && pos.asset.ratio_cedear
          ? pos.asset.ratio_cedear
          : 1;
      const impliedSharePpcUsd = pos.ppcUsd * posRatio;
      if (impliedSharePpcUsd > 0) {
        matchedPpcUsd = round(impliedSharePpcUsd, 2);
      }
    }

    const posMacro = mapToMacroSectorGroup(pos.asset.sector);
    if (posMacro === itemMacroSector) {
      sectorWeightCurrentPct += pos.pesoPct;
    }
  }

  const inPortfolio = matchedValuacionUsd > 0;
  let weightStatus: FeaturedPortfolioFit["weightStatus"] = "SIN_POSICION";
  if (inPortfolio) {
    if (matchedWeightPct < item.pesoSugeridoMinPct - 0.15) {
      weightStatus = "BAJO_PESO";
    } else if (matchedWeightPct > item.pesoSugeridoMaxPct + 0.25) {
      weightStatus = "SOBRE_PESO";
    } else {
      weightStatus = "EN_RANGO";
    }
  }

  const averagesDownPpc =
    matchedPpcUsd !== null && matchedPpcUsd > 0
      ? effectivePriceUsd < matchedPpcUsd
      : null;

  const midTargetWeightPct =
    (item.pesoSugeridoMinPct + item.pesoSugeridoMaxPct) / 2;
  const oneTrancheWeightPct = midTargetWeightPct / 5;
  const suggestedOneTrancheUsd =
    totalPortfolioUsd > 0
      ? round((totalPortfolioUsd * oneTrancheWeightPct) / 100, 0)
      : null;
  const suggestedOneTrancheArs =
    suggestedOneTrancheUsd !== null && cclRate > 0
      ? round(suggestedOneTrancheUsd * cclRate, 0)
      : null;

  return {
    item,
    effectivePriceUsd: round(effectivePriceUsd, 2),
    isLivePrice: hasValidLive,
    dayChangePct: hasValidLive ? liveQuote!.changePct : null,
    priceChangeVsReportPct,
    cedearPriceArs,
    targetEntryCedearArs,
    liveMoSRggPct,
    liveUpsideRggPct,
    liveMoSMorningstarPct,
    entryStatus,
    activeTrancheNumber,
    nextTrancheNumber,
    nextTranchePriceUsd,
    distanceToEntryPct,
    estimatedLiveRtp10yPct,
    portfolioFit: {
      inPortfolio,
      currentWeightPct: round(matchedWeightPct, 2),
      currentValuacionUsd: round(matchedValuacionUsd, 2),
      currentPpcUsd: matchedPpcUsd,
      averagesDownPpc,
      weightStatus,
      sectorWeightCurrentPct: round(sectorWeightCurrentPct, 1),
      suggestedOneTrancheUsd,
      suggestedOneTrancheArs,
    },
  };
}
