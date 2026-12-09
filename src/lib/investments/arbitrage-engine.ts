import type {
  ArbitrageFundingSource,
  ArbitrageInput,
  ArbitrageResult,
} from "@/types/investments";

function computeSpreadPct(
  bid?: number | null,
  ask?: number | null
): number | null {
  if (!bid || !ask || bid <= 0 || ask <= 0 || ask < bid) return null;
  return Number((((ask - bid) / ask) * 100).toFixed(2));
}

export function calculateCedearArbitrage(input: ArbitrageInput): ArbitrageResult {
  const divisor =
    input.quoteUnitDivisor && input.quoteUnitDivisor > 0
      ? input.quoteUnitDivisor
      : 1;
  const priceArs = Number.isFinite(input.priceArs) ? Math.max(0, input.priceArs) : 0;
  const priceUsd = Number.isFinite(input.priceUsd) ? Math.max(0, input.priceUsd) : 0;
  const mepRate = Number.isFinite(input.mepRate) ? Math.max(0, input.mepRate) : 0;
  const cclRate = Number.isFinite(input.cclRate) ? Math.max(0, input.cclRate) : 0;
  const feeRate = Math.max(0, Number(input.feePct) || 0) / 100;
  const amount = Math.max(0, Number(input.amount) || 0);
  const isBuy = input.side === "COMPRA";

  // Resolver moneda disponible/objetivo
  const fundingSource: ArbitrageFundingSource = input.fundingSource
    ? input.fundingSource
    : input.includeMepConversionFee
      ? input.inputMode === "MONTO_ARS" || (input.inputMode === "CANTIDAD" && isBuy)
        ? "SOLO_ARS"
        : "SOLO_USD"
      : "AMBAS";

  // Operar MEP implica 2 puntas (compra + venta de bono, ej. ~1,2% - 1,4% total según broker)
  const mepConvFeeRate = fundingSource === "AMBAS" ? 0 : feeRate * 2;
  const mepConversionFeePct = Number((mepConvFeeRate * 100).toFixed(2));

  const spreadArsPct = computeSpreadPct(input.bidArs, input.askArs);
  const spreadUsdPct = computeSpreadPct(input.bidUsd, input.askUsd);

  const cclMepRatio =
    cclRate > 0 && mepRate > 0 ? Number((cclRate / mepRate).toFixed(4)) : null;

  const usaParityUsd =
    input.usaPriceUsd &&
    input.usaPriceUsd > 0 &&
    input.ratioCedear &&
    input.ratioCedear > 0
      ? Number((input.usaPriceUsd / input.ratioCedear).toFixed(4))
      : null;

  // Precio teórico del CEDEAR según EEUU:
  // En $: (Precio_USA / Ratio) * CCL
  // En U$S (especie D MEP): (Precio_USA / Ratio) * (CCL / MEP)
  const theoreticalArsPrice =
    usaParityUsd && cclRate > 0
      ? Number((usaParityUsd * cclRate).toFixed(2))
      : null;
  const theoreticalUsdPrice =
    usaParityUsd && cclMepRatio && cclMepRatio > 0
      ? Number((usaParityUsd * cclMepRatio).toFixed(2))
      : null;

  // A qué precio de la acción en EEUU equivale operar hoy en $ vs. en U$S (especie D)
  const impliedUsaFromArs =
    priceArs > 0 &&
    input.ratioCedear &&
    input.ratioCedear > 0 &&
    cclRate > 0
      ? Number(((priceArs * input.ratioCedear) / cclRate).toFixed(2))
      : null;

  const impliedUsaFromUsd =
    priceUsd > 0 &&
    input.ratioCedear &&
    input.ratioCedear > 0 &&
    cclMepRatio &&
    cclMepRatio > 0
      ? Number(((priceUsd * input.ratioCedear) / cclMepRatio).toFixed(2))
      : null;

  const impliedCclVsUsa =
    usaParityUsd && usaParityUsd > 0 && priceArs > 0
      ? Number((priceArs / usaParityUsd).toFixed(2))
      : null;

  const liquidityWarnings: string[] = [];
  if (priceUsd <= 0) {
    liquidityWarnings.push(
      `La especie ${input.tickerUsd} no registró puntas hoy. Cargá el precio manual de tu broker para comparar.`
    );
  }
  if (spreadUsdPct !== null && spreadUsdPct >= 1.5) {
    liquidityWarnings.push(
      `Spread ancho en especie ${input.tickerUsd} (${spreadUsdPct.toFixed(1)}%). Revisá la caja de puntas y usá orden límite.`
    );
  }
  if (
    input.volumeUsd !== undefined &&
    input.volumeUsd !== null &&
    input.volumeUsd < 50
  ) {
    liquidityWarnings.push(
      `Volumen bajo hoy en ${input.tickerUsd} (${input.volumeUsd.toLocaleString("es-AR")} ${divisor > 1 ? "VN" : "títulos"}). Riesgo de liquidez.`
    );
  }
  if (spreadArsPct !== null && spreadArsPct >= 2.0) {
    liquidityWarnings.push(
      `Spread elevado en ${input.ticker} en pesos (${spreadArsPct.toFixed(1)}%).`
    );
  }

  if (priceArs <= 0 || priceUsd <= 0 || mepRate <= 0) {
    return {
      valid: false,
      winner: "EMPATE",
      fundingSource,
      requiresCurrencyConversion: false,
      mepConversionFeePct,
      quantity: 0,
      quoteUnitDivisor: divisor,
      netArsPerQuote: 0,
      netUsdPerQuote: 0,
      arsRouteUsdPerQuote: 0,
      usdRouteUsdPerQuote: 0,
      impliedFx: 0,
      mepBreakevenDiffPct: 0,
      savingsPct: 0,
      savingsUsd: 0,
      savingsArs: 0,
      totalArsRouteUsd: 0,
      totalUsdRouteUsd: 0,
      totalArsRouteArs: 0,
      totalUsdRouteArs: 0,
      spreadArsPct,
      spreadUsdPct,
      cclMepRatio,
      usaParityUsd,
      theoreticalArsPrice,
      theoreticalUsdPrice,
      impliedUsaFromArs,
      impliedUsaFromUsd,
      impliedCclVsUsa,
      liquidityWarnings,
    };
  }

  const netArsPerQuote = isBuy
    ? priceArs * (1 + feeRate)
    : priceArs * Math.max(0, 1 - feeRate);
  const netUsdPerQuote = isBuy
    ? priceUsd * (1 + feeRate)
    : priceUsd * Math.max(0, 1 - feeRate);

  const impliedFx = netUsdPerQuote > 0 ? netArsPerQuote / netUsdPerQuote : 0;

  // Equivalente en USD de operar por la ruta ARS vs. ruta especie D (USD)
  // - SOLO_ARS: la ruta directa es ARS; operar en especie D requiere convertir vía MEP (2 puntas).
  // - SOLO_USD: la ruta directa es USD; operar en ARS requiere convertir vía MEP (2 puntas).
  // - AMBAS: sin conversión previa/posterior.
  let arsRouteUsdPerQuote = netArsPerQuote / mepRate;
  let usdRouteUsdPerQuote = netUsdPerQuote;

  if (mepConvFeeRate > 0) {
    if (isBuy) {
      if (fundingSource === "SOLO_ARS") {
        usdRouteUsdPerQuote = netUsdPerQuote * (1 + mepConvFeeRate);
      } else if (fundingSource === "SOLO_USD") {
        arsRouteUsdPerQuote = (netArsPerQuote / mepRate) * (1 + mepConvFeeRate);
      }
    } else {
      if (fundingSource === "SOLO_ARS") {
        usdRouteUsdPerQuote = netUsdPerQuote * Math.max(0, 1 - mepConvFeeRate);
      } else if (fundingSource === "SOLO_USD") {
        arsRouteUsdPerQuote =
          (netArsPerQuote / mepRate) * Math.max(0, 1 - mepConvFeeRate);
      }
    }
  }

  // Cantidad de unidades / nominales equivalente para el monto ingresado
  let quantity = 0;
  if (input.inputMode === "CANTIDAD") {
    quantity = amount;
  } else if (input.inputMode === "MONTO_ARS") {
    const unitCostArs = netArsPerQuote / divisor;
    quantity = unitCostArs > 0 ? amount / unitCostArs : 0;
  } else {
    const unitCostUsd = usdRouteUsdPerQuote / divisor;
    quantity = unitCostUsd > 0 ? amount / unitCostUsd : 0;
  }

  const quotesCount = quantity / divisor;
  const totalArsRouteUsd = quotesCount * arsRouteUsdPerQuote;
  const totalUsdRouteUsd = quotesCount * usdRouteUsdPerQuote;
  const totalArsRouteArs = totalArsRouteUsd * mepRate;
  const totalUsdRouteArs = totalUsdRouteUsd * mepRate;

  let winner: "ARS" | "USD" | "EMPATE" = "EMPATE";
  let savingsPct = 0;
  let savingsUsd = 0;

  if (isBuy) {
    // En compra gana la ruta con MENOR costo en USD
    const diffUsd = usdRouteUsdPerQuote - arsRouteUsdPerQuote;
    const worseUsd = Math.max(arsRouteUsdPerQuote, usdRouteUsdPerQuote);
    const pct = worseUsd > 0 ? (Math.abs(diffUsd) / worseUsd) * 100 : 0;
    savingsPct = pct;
    savingsUsd = Math.abs(totalUsdRouteUsd - totalArsRouteUsd);
    if (pct >= 0.1) {
      winner = arsRouteUsdPerQuote < usdRouteUsdPerQuote ? "ARS" : "USD";
    }
  } else {
    // En venta gana la ruta con MAYOR neto recibido en USD
    const diffUsd = arsRouteUsdPerQuote - usdRouteUsdPerQuote;
    const baseUsd = Math.min(arsRouteUsdPerQuote, usdRouteUsdPerQuote);
    const pct = baseUsd > 0 ? (Math.abs(diffUsd) / baseUsd) * 100 : 0;
    savingsPct = pct;
    savingsUsd = Math.abs(totalArsRouteUsd - totalUsdRouteUsd);
    if (pct >= 0.1) {
      winner = arsRouteUsdPerQuote > usdRouteUsdPerQuote ? "ARS" : "USD";
    }
  }

  const requiresCurrencyConversion =
    (fundingSource === "SOLO_ARS" && winner === "USD") ||
    (fundingSource === "SOLO_USD" && winner === "ARS");

  const mepBreakevenDiffPct =
    mepRate > 0 ? ((impliedFx - mepRate) / mepRate) * 100 : 0;

  return {
    valid: true,
    winner,
    fundingSource,
    requiresCurrencyConversion,
    mepConversionFeePct,
    quantity: Number(quantity.toFixed(divisor > 1 ? 0 : 4)),
    quoteUnitDivisor: divisor,
    netArsPerQuote: Number(netArsPerQuote.toFixed(4)),
    netUsdPerQuote: Number(netUsdPerQuote.toFixed(4)),
    arsRouteUsdPerQuote: Number(arsRouteUsdPerQuote.toFixed(4)),
    usdRouteUsdPerQuote: Number(usdRouteUsdPerQuote.toFixed(4)),
    impliedFx: Number(impliedFx.toFixed(2)),
    mepBreakevenDiffPct: Number(mepBreakevenDiffPct.toFixed(2)),
    savingsPct: Number(savingsPct.toFixed(2)),
    savingsUsd: Number(savingsUsd.toFixed(2)),
    savingsArs: Math.round(savingsUsd * mepRate),
    totalArsRouteUsd: Number(totalArsRouteUsd.toFixed(2)),
    totalUsdRouteUsd: Number(totalUsdRouteUsd.toFixed(2)),
    totalArsRouteArs: Math.round(totalArsRouteArs),
    totalUsdRouteArs: Math.round(totalUsdRouteArs),
    spreadArsPct,
    spreadUsdPct,
    cclMepRatio,
    usaParityUsd,
    theoreticalArsPrice,
    theoreticalUsdPrice,
    impliedUsaFromArs,
    impliedUsaFromUsd,
    impliedCclVsUsa,
    liquidityWarnings,
  };
}
