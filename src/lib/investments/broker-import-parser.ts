import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import {
  parseFlexibleDate,
  parseFlexibleSignedNumber,
} from "@/lib/finance/spreadsheet-statement-parser";
import { ASSET_CLASS_META, POPULAR_ASSETS_CATALOG } from "@/lib/investments/catalog";
import type { Currency } from "@/types/finance";
import type {
  BrokerId,
  BrokerImportParseResult,
  InvestmentAsset,
  InvestmentAssetClass,
  InvestmentFxType,
  InvestmentTransaction,
  InvestmentTransactionType,
  ParsedBrokerRow,
} from "@/types/investments";

const CATALOG_BY_TICKER = new Map(
  POPULAR_ASSETS_CATALOG.map((s) => [s.ticker.toUpperCase(), s])
);
const CATALOG_BY_USD = new Map(
  POPULAR_ASSETS_CATALOG.filter((s) => Boolean(s.ticker_usd)).map((s) => [
    s.ticker_usd!.toUpperCase(),
    s,
  ])
);

const ALLOWED_CURRENCIES: Currency[] = ["ARS", "USD"];

function normalizeHeader(cell: string): string {
  return cell
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function detectBrokerFromHeadersOrText(
  textSample: string,
  hint?: BrokerId | "AUTO"
): BrokerId {
  if (hint && hint !== "AUTO") return hint;
  const low = textSample.toLowerCase();
  if (/invertironline|\biol\b|boleto nro/.test(low)) return "IOL";
  if (/balanz|comprobante.*balanz|especie\/simbolo/.test(low)) return "BALANZ";
  if (/portfolio personal|\bppi\b/.test(low)) return "PPI";
  if (/bull market|\bbmb\b|bullmarketbrokers/.test(low)) return "BULL_MARKET";
  if (/cocos capital|\bcocos\b/.test(low)) return "COCOS";
  if (/binance|base asset|quote asset|executed|pair/.test(low)) return "BINANCE";
  return "GENERICO";
}

function detectOperationType(raw: string): InvestmentTransactionType | null {
  const clean = normalizeHeader(raw);
  if (!clean) return null;
  if (/dividendo|renta|cupon|amortizacion|dividend|interest|distribution/.test(clean)) {
    return "DIVIDENDO";
  }
  if (/split/.test(clean)) return "SPLIT";
  if (/venta|vendiste|sell|vta\b|suscripcion invers|rescate/.test(clean)) {
    return "VENTA";
  }
  if (/compra|compraste|buy|cmp\b|suscripcion/.test(clean)) {
    return "COMPRA";
  }
  return null;
}

function detectCurrencyAndTickerInfo(
  rawTicker: string,
  rawCurrency?: string
): {
  baseTicker: string;
  moneda: Currency;
  fxTipo: InvestmentFxType;
  assetClass: InvestmentAssetClass;
  quoteUnitDivisor: number;
  ratioCedear: number | null;
  nombreSugerido: string;
} {
  let cleanTicker = rawTicker
    .trim()
    .toUpperCase()
    .replace(/\.(BA|BUE|BCBA)$/i, "")
    .replace(/[^A-Z0-9.\-]/g, "");

  let moneda: Currency = "ARS";
  let inferredCurrencyFromSuffix: Currency | null = null;
  let inferredFx: InvestmentFxType | null = null;

  // Pares Binance tipo BTCUSDT / ETHFDUSD / SOLUSDC
  if (/^[A-Z]{2,10}(USDT|USDC|BUSD|FDUSD|USD)$/.test(cleanTicker)) {
    const baseCrypto = cleanTicker.replace(/(USDT|USDC|BUSD|FDUSD|USD)$/, "");
    if (CATALOG_BY_TICKER.has(baseCrypto) || /BTC|ETH|SOL|ADA|XRP|DOGE|BNB/.test(baseCrypto)) {
      cleanTicker = baseCrypto;
      inferredCurrencyFromSuffix = "USD";
      inferredFx = "CRIPTO";
    }
  } else if (cleanTicker.length >= 4 && (cleanTicker.endsWith("D") || cleanTicker.endsWith("C"))) {
    const base = cleanTicker.slice(0, -1);
    const matchesCatalog = CATALOG_BY_TICKER.has(base) || CATALOG_BY_USD.has(cleanTicker);
    const looksLikeArBondOrCedear =
      /^(AL|GD|AE)[0-9]{2}$/.test(base) ||
      /^[A-Z0-9]{4}O$/.test(base) ||
      matchesCatalog;
    if (looksLikeArBondOrCedear) {
      inferredFx = cleanTicker.endsWith("C") ? "CCL" : "MEP";
      cleanTicker = base;
      inferredCurrencyFromSuffix = "USD";
    }
  }

  const rawCurrClean = normalizeHeader(rawCurrency ?? "");
  if (rawCurrClean) {
    if (/usd|u\$s|dolar|usdt|usdc|meps|ccl|ext/.test(rawCurrClean)) {
      moneda = "USD";
    } else if (/ars|peso|\$|arg/.test(rawCurrClean)) {
      moneda = "ARS";
    }
  } else if (inferredCurrencyFromSuffix) {
    moneda = inferredCurrencyFromSuffix;
  }

  const seed = CATALOG_BY_TICKER.get(cleanTicker);
  let assetClass: InvestmentAssetClass = seed?.asset_class ?? "CEDEAR";
  if (!seed) {
    if (/^(AL|GD|AE|TX|T2|TO|S)[0-9]/.test(cleanTicker)) {
      assetClass = "BONO";
    } else if (/^[A-Z0-9]{4}O$/.test(cleanTicker)) {
      assetClass = "ON";
    } else if (/BTC|ETH|SOL|USDT|USDC|BNB|ADA|XRP/.test(cleanTicker)) {
      assetClass = "CRIPTO";
    } else if (/SPY|QQQ|VOO|DIA|EWZ|IWM|XL|GLD|SLV|ARK/.test(cleanTicker)) {
      assetClass = "ETF";
    }
  }

  const meta = ASSET_CLASS_META[assetClass];
  const quoteUnitDivisor =
    seed?.quote_unit_divisor ?? meta.defaultQuoteUnitDivisor;
  const fxTipo: InvestmentFxType =
    inferredFx ??
    (assetClass === "CRIPTO"
      ? "CRIPTO"
      : moneda === "USD" && (assetClass === "ACCION_US" || assetClass === "ETF")
        ? "USD_DIRECTO"
        : meta.defaultFxType);

  return {
    baseTicker: cleanTicker,
    moneda: ALLOWED_CURRENCIES.includes(moneda) ? moneda : "ARS",
    fxTipo,
    assetClass,
    quoteUnitDivisor,
    ratioCedear: seed?.ratio_cedear ?? null,
    nombreSugerido: seed?.nombre ?? cleanTicker,
  };
}

function findColumnIndex(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h));
    if (idx !== -1) return idx;
  }
  return -1;
}

function normalizeDateString(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const slashMatch = trimmed.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (slashMatch) {
    const d = Number(slashMatch[1]);
    const m = Number(slashMatch[2]);
    let y = Number(slashMatch[3]);
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const fallback = parseFlexibleDate(trimmed, new Date().toISOString().slice(0, 7));
  return fallback;
}

function parsePositiveAmount(raw: string): number {
  const cleaned = raw
    .replace(/^(ARS|USD|U\$S|US\$|\$)\s*/i, "")
    .replace(/\s*(ARS|USD|USDT|BTC|ETH|VN)$/i, "")
    .trim();
  const num = parseFlexibleSignedNumber(cleaned);
  return num !== null && Number.isFinite(num) ? Math.abs(num) : 0;
}

export function markBrokerImportDuplicates(params: {
  rows: ParsedBrokerRow[];
  existingAssets: InvestmentAsset[];
  existingTransactions: InvestmentTransaction[];
}): ParsedBrokerRow[] {
  const assetTickerById = new Map(
    params.existingAssets.map((a) => [a.id, a.ticker.toUpperCase()])
  );

  const existingKeys = new Set<string>();
  for (const tx of params.existingTransactions) {
    const tk = assetTickerById.get(tx.asset_id) ?? "";
    if (!tk) continue;
    const key = [
      tk,
      tx.fecha,
      tx.tipo,
      tx.moneda,
      Math.round(tx.cantidad * 100),
      Math.round(tx.precio_unitario * 100),
    ].join("|");
    existingKeys.add(key);
  }

  const seenInBatch = new Set<string>();
  return params.rows.map((row) => {
    const key = [
      row.normalizedTicker.toUpperCase(),
      row.fecha,
      row.tipo,
      row.moneda,
      Math.round(row.cantidad * 100),
      Math.round(row.precio_unitario * 100),
    ].join("|");

    if (existingKeys.has(key)) {
      return {
        ...row,
        isDuplicate: true,
        duplicateReason: "Ya existe una operación idéntica en tu Portfolio.",
      };
    }
    if (seenInBatch.has(key)) {
      return {
        ...row,
        isDuplicate: true,
        duplicateReason: "Fila repetida dentro del mismo archivo.",
      };
    }
    seenInBatch.add(key);
    return { ...row, isDuplicate: false, duplicateReason: undefined };
  });
}

/**
 * Parsea planillas Excel/CSV de brokers argentinos (IOL, Balanz, PPI, Bull Market, Cocos, Binance o genérico).
 */
export function parseBrokerSpreadsheetRows(params: {
  rows: string[][];
  brokerHint?: BrokerId | "AUTO";
  existingAssets?: InvestmentAsset[];
  existingTransactions?: InvestmentTransaction[];
}): BrokerImportParseResult {
  const nonEmptyRows = params.rows.filter((r) =>
    r.some((c) => String(c ?? "").trim() !== "")
  );

  if (nonEmptyRows.length < 2) {
    return {
      brokerDetectado: params.brokerHint && params.brokerHint !== "AUTO" ? params.brokerHint : "GENERICO",
      parserUsado: "DETERMINISTICO",
      totalFilasLeidas: 0,
      rows: [],
      warnings: ["No se encontraron filas de movimientos en la planilla."],
    };
  }

  const fullTextSample = nonEmptyRows
    .slice(0, 12)
    .map((r) => r.join(" "))
    .join(" ");
  const broker = detectBrokerFromHeadersOrText(fullTextSample, params.brokerHint);

  // Buscar fila de encabezado dentro de las primeras 15 filas
  let headerIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < Math.min(15, nonEmptyRows.length); i++) {
    const normalized = nonEmptyRows[i].map(normalizeHeader);
    let score = 0;
    if (findColumnIndex(normalized, [/fecha|date|concertacion|liquidacion/]) !== -1) score += 2;
    if (findColumnIndex(normalized, [/especie|ticker|simbolo|activo|symbol|instrumento|pair/]) !== -1) score += 2;
    if (findColumnIndex(normalized, [/tipo|operacion|movimiento|side|compra.*venta/]) !== -1) score += 2;
    if (findColumnIndex(normalized, [/cantidad|nominal|vn\b|qty|executed|units/]) !== -1) score += 1;
    if (findColumnIndex(normalized, [/precio|price|cotizacion/]) !== -1) score += 1;
    if (score > bestScore) {
      bestScore = score;
      headerIdx = i;
    }
  }

  const headers = nonEmptyRows[headerIdx].map(normalizeHeader);
  const colDate = findColumnIndex(headers, [
    /fecha concertacion/,
    /fecha liquidacion/,
    /fecha.*hora/,
    /^fecha$/,
    /date\(utc\)/,
    /date/,
    /dia/,
  ]);
  const colTicker = findColumnIndex(headers, [
    /^especie$/,
    /^ticker$/,
    /^simbolo$/,
    /instrumento/,
    /activo/,
    /pair/,
    /symbol/,
    /descripcion/,
  ]);
  const colType = findColumnIndex(headers, [
    /tipo.*operacion/,
    /^operacion$/,
    /^tipo$/,
    /movimiento/,
    /^side$/,
    /concepto/,
  ]);
  const colQty = findColumnIndex(headers, [
    /^cantidad$/,
    /nominales/,
    /executed/,
    /qty/,
    /unidades/,
    /cant\b/,
  ]);
  const colPrice = findColumnIndex(headers, [
    /precio promedio/,
    /^precio$/,
    /precio unit/,
    /price/,
    /cotizacion/,
  ]);
  const colTotal = findColumnIndex(headers, [
    /monto neto/,
    /importe neto/,
    /^importe$/,
    /^monto$/,
    /^total$/,
    /amount/,
  ]);
  const colCurrency = findColumnIndex(headers, [/^moneda$/, /currency/, /divisa/]);
  const colFee = findColumnIndex(headers, [
    /comision/,
    /arancel/,
    /gastos/,
    /^fee$/,
  ]);
  const colTax = findColumnIndex(headers, [/iva/, /derecho/, /impuesto/, /retencion/]);
  const colNote = findColumnIndex(headers, [/observacion/, /nota/, /detalle/, /boleto/]);

  const parsedRows: ParsedBrokerRow[] = [];
  const warnings: string[] = [];

  if (colDate === -1 || colTicker === -1) {
    warnings.push(
      "No se reconocieron columnas estándar de Fecha y Especie/Ticker."
    );
  }

  for (let i = headerIdx + 1; i < nonEmptyRows.length; i++) {
    const rawRow = nonEmptyRows[i];
    const dateVal = colDate !== -1 ? normalizeDateString(rawRow[colDate] ?? "") : null;
    const rawTickerCell = colTicker !== -1 ? (rawRow[colTicker] ?? "").trim() : "";
    if (!dateVal || !rawTickerCell) continue;

    // Filtrar subtotales o encabezados repetidos
    if (/total|subtotal|saldo/i.test(rawTickerCell)) continue;

    const rawTypeCell = colType !== -1 ? rawRow[colType] ?? "" : "";
    let tipo = detectOperationType(rawTypeCell) ?? detectOperationType(rawTickerCell);
    const qtyRaw = colQty !== -1 ? parsePositiveAmount(rawRow[colQty] ?? "") : 0;
    let priceRaw = colPrice !== -1 ? parsePositiveAmount(rawRow[colPrice] ?? "") : 0;
    const totalRaw = colTotal !== -1 ? parsePositiveAmount(rawRow[colTotal] ?? "") : 0;

    if (!tipo) {
      if (rawTypeCell.trim()) {
        // Inferir si el total es negativo/positivo o saltar si es depósito/extracción de pesos
        if (/deposito|extraccion|transferencia|caucion|fondeo/i.test(rawTypeCell)) {
          continue;
        }
      }
      tipo = "COMPRA";
    }

    if (tipo === "DIVIDENDO") {
      if (priceRaw <= 0 && totalRaw > 0) {
        priceRaw = totalRaw;
      }
    } else if (priceRaw <= 0 && qtyRaw > 0 && totalRaw > 0) {
      priceRaw = totalRaw / qtyRaw;
    }

    if ((tipo === "COMPRA" || tipo === "VENTA") && (qtyRaw <= 0 || priceRaw <= 0)) {
      continue;
    }
    if (tipo === "DIVIDENDO" && priceRaw <= 0) {
      continue;
    }

    // Limpiar ticker cuando viene tipo "CEDEAR AAPL" o "AAPL - Apple Inc."
    const firstTokenMatch = rawTickerCell
      .replace(/^(CEDEAR|BONO|ACCION|ON|LETRA)\s+/i, "")
      .match(/^([A-Za-z0-9.\-]{1,20})/);
    const cleanRawTicker = firstTokenMatch ? firstTokenMatch[1] : rawTickerCell;

    const info = detectCurrencyAndTickerInfo(
      cleanRawTicker,
      colCurrency !== -1 ? rawRow[colCurrency] : undefined
    );

    // Ajuste automático en Bonos/ONs donde algunos brokers exportan precio por 1 VN cuando el total es 100x
    let finalPrice = priceRaw;
    if (
      info.quoteUnitDivisor === 100 &&
      totalRaw > 0 &&
      qtyRaw > 0 &&
      finalPrice < 3 &&
      Math.abs((totalRaw / qtyRaw) * 100 - finalPrice * 100) > 10
    ) {
      finalPrice = finalPrice * 100;
    }

    const fee = colFee !== -1 ? parsePositiveAmount(rawRow[colFee] ?? "") : 0;
    const tax = colTax !== -1 ? parsePositiveAmount(rawRow[colTax] ?? "") : 0;
    const notes = colNote !== -1 ? (rawRow[colNote] ?? "").trim() || null : null;

    const rowWarnings: string[] = [];
    if (colType === -1) {
      rowWarnings.push("Tipo inferido como COMPRA por ausencia de columna Operación.");
    }

    parsedRows.push({
      rowId: `imp-${i}-${info.baseTicker}`,
      sourceLine: i + 1,
      broker,
      ticker: cleanRawTicker.toUpperCase(),
      normalizedTicker: info.baseTicker,
      nombreSugerido: info.nombreSugerido,
      assetClass: info.assetClass,
      tipo,
      fecha: dateVal,
      cantidad: tipo === "DIVIDENDO" ? 0 : Math.round(qtyRaw * 1e6) / 1e6,
      precio_unitario: Math.round(finalPrice * 10000) / 10000,
      moneda: info.moneda,
      comision: Math.round(fee * 100) / 100,
      impuestos: Math.round(tax * 100) / 100,
      fx_rate_snapshot: null,
      fx_rate_tipo: info.fxTipo,
      quote_unit_divisor: info.quoteUnitDivisor,
      ratio_cedear: info.ratioCedear,
      notas: notes ?? `Importado desde ${broker}`,
      isDuplicate: false,
      confidence: rowWarnings.length === 0 ? "ALTA" : "MEDIA",
      warnings: rowWarnings,
    });
  }

  const withDupes = markBrokerImportDuplicates({
    rows: parsedRows,
    existingAssets: params.existingAssets ?? [],
    existingTransactions: params.existingTransactions ?? [],
  });

  return {
    brokerDetectado: broker,
    parserUsado: "DETERMINISTICO",
    totalFilasLeidas: Math.max(0, nonEmptyRows.length - headerIdx - 1),
    rows: withDupes,
    warnings,
  };
}

/**
 * Parsea texto plano extraído de boletos PDF de brokers argentinos (IOL, Balanz, PPI, etc.).
 */
export function parseBrokerPdfTextDeterministic(params: {
  text: string;
  brokerHint?: BrokerId | "AUTO";
  existingAssets?: InvestmentAsset[];
  existingTransactions?: InvestmentTransaction[];
}): BrokerImportParseResult {
  const broker = detectBrokerFromHeadersOrText(params.text, params.brokerHint);
  const lines = params.text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Buscar fecha global del boleto por si las líneas individuales no la repiten
  let globalDate: string | null = null;
  const dateHeader = params.text.match(/(\d{2}[\/\-]\d{2}[\/\-]\d{4})/);
  if (dateHeader) {
    globalDate = normalizeDateString(dateHeader[1]);
  }

  const rows: ParsedBrokerRow[] = [];
  const rowPattern =
    /(?:(\d{2}[\/\-]\d{2}[\/\-]\d{2,4})\s+)?(COMPRA|VENTA|DIVIDENDO|RENTA|CUPON|BUY|SELL)\s+([A-Z0-9.\-]{2,14})\s+([\d.,]+)\s+(?:(ARS|USD|U\$S|\$)\s*)?([\d.,]+)/i;

  lines.forEach((line, idx) => {
    const match = line.match(rowPattern);
    if (!match) return;

    const fecha = normalizeDateString(match[1] ?? "") ?? globalDate;
    if (!fecha) return;
    const tipo = detectOperationType(match[2]) ?? "COMPRA";
    const rawTicker = match[3].toUpperCase();
    const qty = parsePositiveAmount(match[4]);
    const price = parsePositiveAmount(match[6]);
    if ((tipo === "COMPRA" || tipo === "VENTA") && (qty <= 0 || price <= 0)) return;

    const info = detectCurrencyAndTickerInfo(rawTicker, match[5]);
    rows.push({
      rowId: `pdf-${idx}-${info.baseTicker}`,
      sourceLine: idx + 1,
      broker,
      ticker: rawTicker,
      normalizedTicker: info.baseTicker,
      nombreSugerido: info.nombreSugerido,
      assetClass: info.assetClass,
      tipo,
      fecha,
      cantidad: tipo === "DIVIDENDO" ? 0 : qty,
      precio_unitario: price,
      moneda: info.moneda,
      comision: 0,
      impuestos: 0,
      fx_rate_snapshot: null,
      fx_rate_tipo: info.fxTipo,
      quote_unit_divisor: info.quoteUnitDivisor,
      ratio_cedear: info.ratioCedear,
      notas: `Boleto PDF ${broker}`,
      isDuplicate: false,
      confidence: "MEDIA",
      warnings: ["Verificar comisiones/derechos del boleto PDF."],
    });
  });

  return {
    brokerDetectado: broker,
    parserUsado: "DETERMINISTICO",
    totalFilasLeidas: lines.length,
    rows: markBrokerImportDuplicates({
      rows,
      existingAssets: params.existingAssets ?? [],
      existingTransactions: params.existingTransactions ?? [],
    }),
    warnings: [],
  };
}

const AiBrokerRowSchema = z.object({
  ticker: z.string().min(1).max(20),
  tipo: z.enum(["COMPRA", "VENTA", "DIVIDENDO", "SPLIT"]),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  cantidad: z.number().min(0),
  precio_unitario: z.number().min(0),
  moneda: z.enum(["ARS", "USD"]).default("ARS"),
  comision: z.number().min(0).default(0),
  impuestos: z.number().min(0).default(0),
});

const AiBrokerResponseSchema = z.object({
  broker: z
    .enum(["IOL", "BALANZ", "PPI", "BULL_MARKET", "COCOS", "BINANCE", "GENERICO"])
    .default("GENERICO"),
  operations: z.array(AiBrokerRowSchema).default([]),
});

/**
 * Fallback opcional con Gemini 2.5 Flash para boletos PDF de brokers sin formato tabular estándar.
 */
export async function parseBrokerPdfWithGeminiFallback(params: {
  text: string;
  existingAssets?: InvestmentAsset[];
  existingTransactions?: InvestmentTransaction[];
}): Promise<BrokerImportParseResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const trimmed = params.text.trim().slice(0, 22000);
  if (trimmed.length < 30) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: { responseMimeType: "application/json" },
    });

    const prompt = `Sos un extractor contable de boletos y resúmenes de brokers bursátiles argentinos (IOL, Balanz, PPI, Bull Market, Cocos) y Binance.
Devolvé exclusivamente un JSON válido:
{
  "broker": "IOL" | "BALANZ" | "PPI" | "BULL_MARKET" | "COCOS" | "BINANCE" | "GENERICO",
  "operations": [
    {
      "ticker": "AAPL o AL30D etc.",
      "tipo": "COMPRA" | "VENTA" | "DIVIDENDO" | "SPLIT",
      "fecha": "YYYY-MM-DD",
      "cantidad": number,
      "precio_unitario": number (en bonos expresar cada 100 VN si el boleto cotiza cada 100),
      "moneda": "ARS" | "USD",
      "comision": number,
      "impuestos": number
    }
  ]
}
Ignorá cauciones, transferencias de efectivo, saldos y subtotales.

Texto del boleto/resumen:
${trimmed}`;

    const result = await model.generateContent(prompt);
    const rawJson = result.response.text().match(/\{[\s\S]*\}/);
    if (!rawJson) return null;

    const validated = AiBrokerResponseSchema.parse(JSON.parse(rawJson[0]));
    if (validated.operations.length === 0) return null;

    const rows: ParsedBrokerRow[] = validated.operations.map((op, idx) => {
      const info = detectCurrencyAndTickerInfo(op.ticker, op.moneda);
      return {
        rowId: `ai-${idx}-${info.baseTicker}`,
        sourceLine: idx + 1,
        broker: validated.broker,
        ticker: op.ticker.toUpperCase(),
        normalizedTicker: info.baseTicker,
        nombreSugerido: info.nombreSugerido,
        assetClass: info.assetClass,
        tipo: op.tipo,
        fecha: op.fecha,
        cantidad: op.cantidad,
        precio_unitario: op.precio_unitario,
        moneda: info.moneda,
        comision: op.comision,
        impuestos: op.impuestos,
        fx_rate_snapshot: null,
        fx_rate_tipo: info.fxTipo,
        quote_unit_divisor: info.quoteUnitDivisor,
        ratio_cedear: info.ratioCedear,
        notas: `Extraído vía IA (${validated.broker})`,
        isDuplicate: false,
        confidence: "MEDIA",
        warnings: ["Extraído desde PDF con Gemini Flash; revisar cifras antes de confirmar."],
      };
    });

    return {
      brokerDetectado: validated.broker,
      parserUsado: "GEMINI_PDF",
      totalFilasLeidas: rows.length,
      rows: markBrokerImportDuplicates({
        rows,
        existingAssets: params.existingAssets ?? [],
        existingTransactions: params.existingTransactions ?? [],
      }),
      warnings: [],
    };
  } catch {
    return null;
  }
}
