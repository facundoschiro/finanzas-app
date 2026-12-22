import { getEffectiveDivisor, getTransactionAmounts } from "@/lib/investments/portfolio-engine";
import { normalizeFixedIncomeTicker, PRESET_FIXED_INCOME_SCHEDULES } from "@/lib/investments/fixed-income-schedules";
import type { Currency } from "@/types/finance";
import type {
  InvestmentAsset,
  InvestmentAssetClass,
  InvestmentTransaction,
  MarketQuote,
} from "@/types/investments";

export type BbppTaxStatus =
  | "EXENTO_SOBERANO"
  | "REVISAR_ON_ARG"
  | "ACCION_AR_RESP_SUSTITUTO"
  | "GRAVADO_CEDEAR_EXTERIOR";

export interface TaxHoldingDec31Row {
  assetId: string;
  ticker: string;
  nombre: string;
  assetClass: InvestmentAssetClass;
  cantidadDec31: number;
  quoteUnitDivisor: number;
  costoFiscalArs: number;
  costoFiscalUsd: number;
  precioCierreUnitArs: number;
  precioCierreUnitUsd: number;
  valuacionDec31Ars: number;
  valuacionDec31Usd: number;
  diferenciaNoRealizadaArs: number;
  bbppStatus: BbppTaxStatus;
  bbppLabel: string;
  priceSourceNote: string;
}

export interface TaxRealizedSaleRow {
  txId: string;
  fecha: string;
  ticker: string;
  nombre: string;
  assetClass: InvestmentAssetClass;
  cantidadVendida: number;
  precioVentaUnitArs: number;
  ventaBrutaArs: number;
  gastosDeduciblesArs: number;
  costoComputableArs: number;
  resultadoArs: number;
  resultadoUsd: number;
  fuente: "ARGENTINA" | "EXTRANJERA";
}

export interface TaxIncomeEventRow {
  txId: string;
  fecha: string;
  ticker: string;
  nombre: string;
  assetClass: InvestmentAssetClass;
  monedaOriginal: Currency;
  brutoArs: number;
  retencionGastosArs: number;
  netoArs: number;
  netoUsd: number;
  fuente: "ARGENTINA" | "EXTRANJERA";
}

export interface AnnualTaxReport {
  year: number;
  cutoffDate: string; // YYYY-12-31
  referenceFxRate: number;
  holdingsDec31: TaxHoldingDec31Row[];
  realizedSales: TaxRealizedSaleRow[];
  incomeEvents: TaxIncomeEventRow[];
  totals: {
    valuacionDec31Ars: number;
    valuacionDec31Usd: number;
    valuacionGravadaOrientativaArs: number;
    valuacionExentaOrientativaArs: number;
    realizedResultArs: number;
    realizedResultUsd: number;
    realizedArgArs: number;
    realizedExtArs: number;
    incomeNetoArs: number;
    incomeNetoUsd: number;
    incomeArgArs: number;
    incomeExtArs: number;
    gastosDeduciblesTotalesArs: number;
  };
}

function round(n: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

function classifyBbpp(asset: InvestmentAsset): {
  status: BbppTaxStatus;
  label: string;
} {
  if (asset.asset_class === "BONO" || asset.asset_class === "FCI") {
    const base = normalizeFixedIncomeTicker(asset.ticker);
    if (asset.asset_class === "BONO" || PRESET_FIXED_INCOME_SCHEDULES[base]) {
      return {
        status: "EXENTO_SOBERANO",
        label: "Exento (Títulos Públicos AR - Ley 23.966)",
      };
    }
    return {
      status: "REVISAR_ON_ARG",
      label: "Revisar exención FCI AR (Composición >75% exentos)",
    };
  }
  if (asset.asset_class === "ON") {
    return {
      status: "REVISAR_ON_ARG",
      label: "Revisar ON Ley 23.576 (Colocación por oferta pública)",
    };
  }
  if (asset.asset_class === "ACCION_AR") {
    return {
      status: "ACCION_AR_RESP_SUSTITUTO",
      label: "Acciones AR (Tributa empresa vía Responsable Sustituto)",
    };
  }
  return {
    status: "GRAVADO_CEDEAR_EXTERIOR",
    label: "Gravado (CEDEARs / Exterior / Cripto según alícuota vigente)",
  };
}

function classifySource(assetClass: InvestmentAssetClass): "ARGENTINA" | "EXTRANJERA" {
  if (
    assetClass === "BONO" ||
    assetClass === "ON" ||
    assetClass === "ACCION_AR" ||
    assetClass === "FCI"
  ) {
    return "ARGENTINA";
  }
  return "EXTRANJERA";
}

/**
 * Reconstruye la foto patrimonial al 31/12 y el detalle de compraventas y rentas del ejercicio YYYY.
 */
export function buildAnnualTaxReport(params: {
  year: number;
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  quotesByAssetId: Record<string, MarketQuote>;
  referenceFxRate: number;
}): AnnualTaxReport {
  const safeYear = Math.max(2000, Math.min(2100, Math.round(params.year)));
  const startDate = `${safeYear}-01-01`;
  const cutoffDate = `${safeYear}-12-31`;
  const safeFx = params.referenceFxRate > 0 ? params.referenceFxRate : 1;

  const assetById = new Map(params.assets.map((a) => [a.id, a]));
  const sortedTxs = [...params.transactions]
    .filter((tx) => tx.fecha <= cutoffDate)
    .sort((a, b) => a.fecha.localeCompare(b.fecha));

  interface LotState {
    cantidad: number;
    costoArs: number;
    costoUsd: number;
    lastUnitArs: number;
    lastUnitUsd: number;
  }

  const stateByAsset = new Map<string, LotState>();
  const realizedSales: TaxRealizedSaleRow[] = [];
  const incomeEvents: TaxIncomeEventRow[] = [];
  let gastosDeduciblesTotalesArs = 0;

  for (const tx of sortedTxs) {
    const asset = assetById.get(tx.asset_id);
    if (!asset) continue;

    const divisor = getEffectiveDivisor(asset.quote_unit_divisor);
    const amounts = getTransactionAmounts(tx, divisor);
    const state = stateByAsset.get(asset.id) ?? {
      cantidad: 0,
      costoArs: 0,
      costoUsd: 0,
      lastUnitArs: 0,
      lastUnitUsd: 0,
    };

    if (tx.tipo === "SPLIT") {
      const factor = tx.split_factor && tx.split_factor > 0 ? tx.split_factor : 1;
      state.cantidad *= factor;
      state.lastUnitArs /= factor;
      state.lastUnitUsd /= factor;
      stateByAsset.set(asset.id, state);
      continue;
    }

    if (tx.tipo === "COMPRA") {
      state.cantidad += tx.cantidad;
      state.costoArs += amounts.brutoArs + amounts.gastosArs;
      state.costoUsd += amounts.brutoUsd + amounts.gastosUsd;
      if (tx.cantidad > 0) {
        state.lastUnitArs = amounts.brutoArs / tx.cantidad;
        state.lastUnitUsd = amounts.brutoUsd / tx.cantidad;
      }
      stateByAsset.set(asset.id, state);
      if (tx.fecha >= startDate) {
        gastosDeduciblesTotalesArs += amounts.gastosArs;
      }
      continue;
    }

    if (tx.tipo === "VENTA") {
      const prevQty = Math.max(0, state.cantidad);
      const sellQty = Math.min(prevQty, Math.max(0, tx.cantidad));
      const ratio = prevQty > 0 ? sellQty / prevQty : 0;
      const costSoldArs = state.costoArs * ratio;
      const costSoldUsd = state.costoUsd * ratio;

      state.cantidad = Math.max(0, prevQty - sellQty);
      state.costoArs = Math.max(0, state.costoArs - costSoldArs);
      state.costoUsd = Math.max(0, state.costoUsd - costSoldUsd);
      if (tx.cantidad > 0) {
        state.lastUnitArs = amounts.brutoArs / tx.cantidad;
        state.lastUnitUsd = amounts.brutoUsd / tx.cantidad;
      }
      stateByAsset.set(asset.id, state);

      if (tx.fecha >= startDate && sellQty > 0) {
        const netSaleArs = amounts.brutoArs - amounts.gastosArs;
        const netSaleUsd = amounts.brutoUsd - amounts.gastosUsd;
        gastosDeduciblesTotalesArs += amounts.gastosArs;

        realizedSales.push({
          txId: tx.id,
          fecha: tx.fecha,
          ticker: asset.ticker,
          nombre: asset.nombre,
          assetClass: asset.asset_class,
          cantidadVendida: round(sellQty, 6),
          precioVentaUnitArs: round(
            tx.cantidad > 0 ? amounts.brutoArs / tx.cantidad : 0,
            4
          ),
          ventaBrutaArs: round(amounts.brutoArs, 2),
          gastosDeduciblesArs: round(amounts.gastosArs, 2),
          costoComputableArs: round(costSoldArs, 2),
          resultadoArs: round(netSaleArs - costSoldArs, 2),
          resultadoUsd: round(netSaleUsd - costSoldUsd, 2),
          fuente: classifySource(asset.asset_class),
        });
      }
      continue;
    }

    if (tx.tipo === "DIVIDENDO" && tx.fecha >= startDate) {
      const netArs = Math.max(0, amounts.brutoArs - amounts.gastosArs);
      const netUsd = Math.max(0, amounts.brutoUsd - amounts.gastosUsd);
      gastosDeduciblesTotalesArs += amounts.gastosArs;

      incomeEvents.push({
        txId: tx.id,
        fecha: tx.fecha,
        ticker: asset.ticker,
        nombre: asset.nombre,
        assetClass: asset.asset_class,
        monedaOriginal: tx.moneda,
        brutoArs: round(amounts.brutoArs, 2),
        retencionGastosArs: round(amounts.gastosArs, 2),
        netoArs: round(netArs, 2),
        netoUsd: round(netUsd, 2),
        fuente: classifySource(asset.asset_class),
      });
    }
  }

  const holdingsDec31: TaxHoldingDec31Row[] = [];
  for (const [assetId, st] of stateByAsset.entries()) {
    if (st.cantidad <= 1e-6) continue;
    const asset = assetById.get(assetId);
    if (!asset) continue;

    const divisor = getEffectiveDivisor(asset.quote_unit_divisor);
    const quote = params.quotesByAssetId[assetId];
    let unitArs = st.lastUnitArs;
    let unitUsd = st.lastUnitUsd;
    let priceSourceNote = "Último precio operado hasta 31/12";

    if (asset.precio_manual_ars && asset.precio_manual_ars > 0) {
      unitArs = asset.precio_manual_ars / divisor;
      unitUsd = unitArs / safeFx;
      priceSourceNote = "Precio manual ARS";
    } else if (asset.precio_manual_usd && asset.precio_manual_usd > 0) {
      unitUsd = asset.precio_manual_usd / divisor;
      unitArs = unitUsd * safeFx;
      priceSourceNote = "Precio manual USD";
    } else if (quote && quote.price > 0) {
      const qArs = quote.currency === "ARS" ? quote.price : quote.price * safeFx;
      const qUsd =
        quote.priceUsd && quote.priceUsd > 0
          ? quote.priceUsd
          : quote.currency === "USD"
            ? quote.price
            : qArs / safeFx;
      unitArs = qArs / divisor;
      unitUsd = qUsd / divisor;
      priceSourceNote = "Cotización vigente de mercado (verificar cierre AFIP)";
    } else if (quote?.priceUsd && quote.priceUsd > 0) {
      unitUsd = quote.priceUsd / divisor;
      unitArs = unitUsd * safeFx;
      priceSourceNote = "Cotización vigente USD (verificar cierre AFIP)";
    }

    const valArs = st.cantidad * unitArs;
    const valUsd = st.cantidad * unitUsd;
    const bbpp = classifyBbpp(asset);

    holdingsDec31.push({
      assetId,
      ticker: asset.ticker,
      nombre: asset.nombre,
      assetClass: asset.asset_class,
      cantidadDec31: round(st.cantidad, 6),
      quoteUnitDivisor: divisor,
      costoFiscalArs: round(st.costoArs, 2),
      costoFiscalUsd: round(st.costoUsd, 2),
      precioCierreUnitArs: round(unitArs * divisor, 4),
      precioCierreUnitUsd: round(unitUsd * divisor, 4),
      valuacionDec31Ars: round(valArs, 2),
      valuacionDec31Usd: round(valUsd, 2),
      diferenciaNoRealizadaArs: round(valArs - st.costoArs, 2),
      bbppStatus: bbpp.status,
      bbppLabel: bbpp.label,
      priceSourceNote,
    });
  }

  holdingsDec31.sort((a, b) => b.valuacionDec31Ars - a.valuacionDec31Ars);

  const valuacionDec31Ars = round(
    holdingsDec31.reduce((acc, r) => acc + r.valuacionDec31Ars, 0),
    2
  );
  const valuacionDec31Usd = round(
    holdingsDec31.reduce((acc, r) => acc + r.valuacionDec31Usd, 0),
    2
  );
  const valuacionExentaOrientativaArs = round(
    holdingsDec31
      .filter((r) => r.bbppStatus === "EXENTO_SOBERANO" || r.bbppStatus === "ACCION_AR_RESP_SUSTITUTO")
      .reduce((acc, r) => acc + r.valuacionDec31Ars, 0),
    2
  );
  const valuacionGravadaOrientativaArs = round(
    valuacionDec31Ars - valuacionExentaOrientativaArs,
    2
  );

  const realizedResultArs = round(
    realizedSales.reduce((acc, r) => acc + r.resultadoArs, 0),
    2
  );
  const realizedResultUsd = round(
    realizedSales.reduce((acc, r) => acc + r.resultadoUsd, 0),
    2
  );
  const realizedArgArs = round(
    realizedSales
      .filter((r) => r.fuente === "ARGENTINA")
      .reduce((acc, r) => acc + r.resultadoArs, 0),
    2
  );
  const realizedExtArs = round(
    realizedSales
      .filter((r) => r.fuente === "EXTRANJERA")
      .reduce((acc, r) => acc + r.resultadoArs, 0),
    2
  );

  const incomeNetoArs = round(
    incomeEvents.reduce((acc, r) => acc + r.netoArs, 0),
    2
  );
  const incomeNetoUsd = round(
    incomeEvents.reduce((acc, r) => acc + r.netoUsd, 0),
    2
  );
  const incomeArgArs = round(
    incomeEvents
      .filter((r) => r.fuente === "ARGENTINA")
      .reduce((acc, r) => acc + r.netoArs, 0),
    2
  );
  const incomeExtArs = round(
    incomeEvents
      .filter((r) => r.fuente === "EXTRANJERA")
      .reduce((acc, r) => acc + r.netoArs, 0),
    2
  );

  return {
    year: safeYear,
    cutoffDate,
    referenceFxRate: round(safeFx, 2),
    holdingsDec31,
    realizedSales,
    incomeEvents,
    totals: {
      valuacionDec31Ars,
      valuacionDec31Usd,
      valuacionGravadaOrientativaArs,
      valuacionExentaOrientativaArs,
      realizedResultArs,
      realizedResultUsd,
      realizedArgArs,
      realizedExtArs,
      incomeNetoArs,
      incomeNetoUsd,
      incomeArgArs,
      incomeExtArs,
      gastosDeduciblesTotalesArs: round(gastosDeduciblesTotalesArs, 2),
    },
  };
}

function csvEscape(v: string | number): string {
  const s = String(v);
  if (/[",\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportTaxReportToCsv(report: AnnualTaxReport): string {
  const lines: string[] = [];
  lines.push(`Reporte Fiscal Inversiones - Año ${report.year} (Cierre ${report.cutoffDate})`);
  lines.push("");
  lines.push("SECCION 1: TENENCIAS AL 31/12 (BIENES PERSONALES - ORIENTATIVO)");
  lines.push(
    [
      "Ticker",
      "Nombre",
      "Clase",
      "Cantidad",
      "Costo Fiscal ARS",
      "Costo Fiscal USD",
      "Valuacion ARS",
      "Valuacion USD",
      "Clasificacion Orientativa BBPP",
    ].join(",")
  );
  for (const h of report.holdingsDec31) {
    lines.push(
      [
        h.ticker,
        h.nombre,
        h.assetClass,
        h.cantidadDec31,
        h.costoFiscalArs,
        h.costoFiscalUsd,
        h.valuacionDec31Ars,
        h.valuacionDec31Usd,
        h.bbppLabel,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  lines.push("");
  lines.push("SECCION 2: VENTAS REALIZADAS EN EL EJERCICIO (GANANCIAS / CEDULAR)");
  lines.push(
    [
      "Fecha",
      "Ticker",
      "Fuente",
      "Cantidad",
      "Venta Bruta ARS",
      "Costo Computable ARS",
      "Gastos Deducibles ARS",
      "Resultado ARS",
      "Resultado USD",
    ].join(",")
  );
  for (const s of report.realizedSales) {
    lines.push(
      [
        s.fecha,
        s.ticker,
        s.fuente,
        s.cantidadVendida,
        s.ventaBrutaArs,
        s.costoComputableArs,
        s.gastosDeduciblesArs,
        s.resultadoArs,
        s.resultadoUsd,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  lines.push("");
  lines.push("SECCION 3: DIVIDENDOS Y CUPONES COBRADOS");
  lines.push(
    ["Fecha", "Ticker", "Fuente", "Moneda", "Bruto ARS", "Gastos/Retenciones ARS", "Neto ARS", "Neto USD"].join(",")
  );
  for (const d of report.incomeEvents) {
    lines.push(
      [
        d.fecha,
        d.ticker,
        d.fuente,
        d.monedaOriginal,
        d.brutoArs,
        d.retencionGastosArs,
        d.netoArs,
        d.netoUsd,
      ]
        .map(csvEscape)
        .join(",")
    );
  }
  return lines.join("\n");
}

export function exportTaxReportToMarkdown(report: AnnualTaxReport): string {
  const rows: string[] = [
    `# Reporte Impositivo Anual — Año ${report.year} (Cierre ${report.cutoffDate})`,
    "",
    `> **Aviso orientativo:** Los importes y encuadres fiscales aquí listados son informativos y deben ser validados por un contador matriculado con los comprobantes oficiales y cotizaciones BNA/AFIP de cierre.`,
    "",
    `## Resumen Ejecutivo`,
    `- **Tenencia total al 31/12:** ARS ${report.totals.valuacionDec31Ars.toLocaleString("es-AR")} (USD ${report.totals.valuacionDec31Usd.toLocaleString("en-US")})`,
    `- **Exento / Resp. Sustituto (orientativo):** ARS ${report.totals.valuacionExentaOrientativaArs.toLocaleString("es-AR")}`,
    `- **Gravado (orientativo):** ARS ${report.totals.valuacionGravadaOrientativaArs.toLocaleString("es-AR")}`,
    `- **Resultado por Compraventa:** ARS ${report.totals.realizedResultArs.toLocaleString("es-AR")} (Fuente AR: ${report.totals.realizedArgArs.toLocaleString("es-AR")} | Fuente Ext: ${report.totals.realizedExtArs.toLocaleString("es-AR")})`,
    `- **Rentas Netas (Dividendos y Cupones):** ARS ${report.totals.incomeNetoArs.toLocaleString("es-AR")} (USD ${report.totals.incomeNetoUsd.toLocaleString("en-US")})`,
    `- **Gastos / Comisiones Deducibles del año:** ARS ${report.totals.gastosDeduciblesTotalesArs.toLocaleString("es-AR")}`,
    "",
    `## Tenencias al 31/12/${report.year}`,
    "| Ticker | Clase | Cantidad | Costo ARS | Valuación ARS | Tratamiento Orientativo |",
    "|---|---|---:|---:|---:|---|",
    ...report.holdingsDec31.map(
      (h) =>
        `| ${h.ticker} | ${h.assetClass} | ${h.cantidadDec31} | ${h.costoFiscalArs.toLocaleString("es-AR")} | ${h.valuacionDec31Ars.toLocaleString("es-AR")} | ${h.bbppLabel} |`
    ),
    "",
    `## Compraventas Cerradas (${report.realizedSales.length})`,
    "| Fecha | Ticker | Fuente | Resultado ARS | Resultado USD |",
    "|---|---|---|---:|---:|",
    ...report.realizedSales.map(
      (s) =>
        `| ${s.fecha} | ${s.ticker} | ${s.fuente} | ${s.resultadoArs.toLocaleString("es-AR")} | ${s.resultadoUsd.toLocaleString("en-US")} |`
    ),
    "",
    `## Rentas / Dividendos / Cupones (${report.incomeEvents.length})`,
    "| Fecha | Ticker | Fuente | Neto ARS | Neto USD |",
    "|---|---|---|---:|---:|",
    ...report.incomeEvents.map(
      (d) =>
        `| ${d.fecha} | ${d.ticker} | ${d.fuente} | ${d.netoArs.toLocaleString("es-AR")} | ${d.netoUsd.toLocaleString("en-US")} |`
    ),
  ];
  return rows.join("\n");
}
