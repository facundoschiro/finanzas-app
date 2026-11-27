import {
  isSelfTransferDescription,
  type ColumnMapping,
  type ParsedPdfEntry,
  type ParsedPdfStatementResult,
  type SpreadsheetPreviewTable,
} from "@/lib/finance/pdf-statement-parser";
import { addMonthsToPeriod, getCurrentPeriod } from "@/lib/utils";
import type { Currency, PaymentMethod, TransactionType } from "@/types/finance";

const SPANISH_MONTHS: Record<string, number> = {
  ene: 1,
  enero: 1,
  feb: 2,
  febrero: 2,
  mar: 3,
  marzo: 3,
  abr: 4,
  abril: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  jul: 7,
  julio: 7,
  ago: 8,
  agosto: 8,
  sep: 9,
  sept: 9,
  septiembre: 9,
  oct: 10,
  octubre: 10,
  nov: 11,
  noviembre: 11,
  dic: 12,
  diciembre: 12,
};

function cleanCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).replace(/\u00a0/g, " ").trim();
}

function cleanDescription(raw: string): string {
  return raw
    .replace(/\t+/g, " - ")
    .replace(/\s+/g, " ")
    .replace(/\s+-\s*$/, "")
    .trim();
}

function normalizeHeaderToken(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parsea números en formato argentino ($1.440.412,20 / $-1.617.145,60 / U$S-86,44)
 * y formato inglés/bancario (-42000.00 / 1,250.50 / 0.21) respetando el signo.
 */
export function parseFlexibleSignedNumber(raw: string): number {
  const trimmed = cleanCell(raw);
  if (!trimmed || !/\d/.test(trimmed)) return NaN;

  const isParenNeg = /^\(.*\)$/.test(trimmed);
  const nonAlpha = trimmed.replace(/[a-zA-Z]/g, "");
  const isNeg = isParenNeg || /-/.test(nonAlpha);

  let clean = trimmed.replace(/[^0-9.,]/g, "");
  if (!clean) return NaN;

  const lastComma = clean.lastIndexOf(",");
  const lastDot = clean.lastIndexOf(".");

  if (lastComma !== -1 && lastDot !== -1) {
    if (lastComma > lastDot) {
      // 1.440.412,20
      clean = clean.replace(/\./g, "").replace(",", ".");
    } else {
      // 1,440,412.20
      clean = clean.replace(/,/g, "");
    }
  } else if (lastComma !== -1) {
    if (/^\d{1,3}(,\d{3})+$/.test(clean)) {
      clean = clean.replace(/,/g, "");
    } else {
      clean = clean.replace(",", ".");
    }
  } else if (lastDot !== -1) {
    if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
      clean = clean.replace(/\./g, "");
    }
  }

  const num = Number(clean);
  if (!Number.isFinite(num)) return NaN;
  return isNeg ? -num : num;
}

/**
 * Convierte fechas de Excel / CSV / bancos (DD/MM/YYYY, DD-MM-YYYY, DD/MM/YY,
 * YYYY-MM-DD, serial Excel o "16/jul") a YYYY-MM-DD.
 */
export function parseFlexibleDate(
  raw: string,
  fallbackPeriod: string
): string | null {
  const text = cleanCell(raw);
  if (!text) return null;

  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    return text.slice(0, 10);
  }

  // DD/MM/YYYY o DD-MM-YYYY o DD/MM/YY
  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s.*)?$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = dmy[3];
    if (year.length === 2) year = `20${year}`;
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // MM/DD/YY si vino de Excel US (solo si el primer grupo > 12 no entró arriba)
  // DD/mes (ej: 16/jul o 5 de noviembre)
  const fallbackYear = Number(fallbackPeriod.slice(0, 4)) || new Date().getFullYear();
  const spanish = text
    .toLowerCase()
    .match(/^(\d{1,2})(?:\s+de\s+|\/)([a-záéíóú]+)(?:\s+de\s+(\d{4}))?/i);
  if (spanish) {
    const day = Number(spanish[1]);
    const month = SPANISH_MONTHS[spanish[2].toLowerCase()];
    const year = spanish[3] ? Number(spanish[3]) : fallbackYear;
    if (day >= 1 && day <= 31 && month) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // Serial numérico de Excel (ej: 46345 -> ~2026)
  if (/^\d{5}(?:\.\d+)?$/.test(text)) {
    const serial = Math.floor(Number(text));
    if (serial >= 35000 && serial <= 65000) {
      const utcMs = Date.UTC(1899, 11, 30) + serial * 86400 * 1000;
      return new Date(utcMs).toISOString().slice(0, 10);
    }
  }

  return null;
}

export function parseInstallmentToken(
  raw: string
): { cuotaActual: number; cantidadCuotas: number } | null {
  const text = cleanCell(raw);
  if (!text) return null;
  const match = text.match(/(?:cuota\s*|c\.)?(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})/i);
  if (!match) return null;
  const cuotaActual = Number(match[1]);
  const cantidadCuotas = Number(match[2]);
  if (
    !Number.isFinite(cuotaActual) ||
    !Number.isFinite(cantidadCuotas) ||
    cantidadCuotas < 2 ||
    cantidadCuotas > 60 ||
    cuotaActual < 1 ||
    cuotaActual > cantidadCuotas
  ) {
    return null;
  }
  return { cuotaActual, cantidadCuotas };
}

/**
 * Parsea texto CSV / TSV / punto y coma respetando comillas.
 */
export function parseCsvTextToRows(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, "");
  const lines = cleanText.split(/\r?\n/);
  const sample = lines.slice(0, 15).join("\n");

  const candidates = [";", "\t", "|", ","];
  let delimiter = ",";
  let bestCount = 0;
  for (const cand of candidates) {
    const count = (sample.match(new RegExp(cand === "|" ? "\\|" : cand, "g")) ?? [])
      .length;
    if (count > bestCount) {
      bestCount = count;
      delimiter = cand;
    }
  }

  const rows: string[][] = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    rows.push(cells);
  }

  return rows;
}

function classifyBankMovementKind(params: {
  desc: string;
  isIncome: boolean;
  userFullName?: string | null;
  sourceKind: "CREDIT_CARD" | "BANK_ACCOUNT";
}): {
  entryKind: ParsedPdfEntry["entryKind"];
  metodo_pago: PaymentMethod;
  tipo: TransactionType;
} {
  const { desc, isIncome, userFullName, sourceKind } = params;
  const lower = desc.toLowerCase();

  if (sourceKind === "CREDIT_CARD") {
    if (/^su pago\b|pago de tarjeta|pago m[ií]nimo|pago anterior/i.test(lower)) {
      return {
        entryKind: "CARD_PAYMENT",
        metodo_pago: "CREDITO",
        tipo: isIncome ? "INGRESO" : "EGRESO",
      };
    }
    if (/^cr\.?\s*rg\b|cr[eé]dito\s+rg\b/i.test(lower)) {
      return {
        entryKind: "TAX_CREDIT",
        metodo_pago: "CREDITO",
        tipo: "INGRESO",
      };
    }
    return {
      entryKind: "MOVEMENT",
      metodo_pago: "CREDITO",
      tipo: isIncome ? "INGRESO" : "EGRESO",
    };
  }

  // BANK_ACCOUNT
  let metodo_pago: PaymentMethod = "TRANSFERENCIA";
  if (/extracc?i[oó]n|dep[oó]sito de efectivo|retiro de dinero/i.test(lower)) {
    metodo_pago = "EFECTIVO";
  } else if (/compra con tarjeta de d[eé]bito|pago d[eé]bito/i.test(lower)) {
    metodo_pago = "DEBITO";
  } else if (/mercado\s*pago|pago con qr/i.test(lower)) {
    metodo_pago = "MERCADO_PAGO";
  }

  let entryKind: ParsedPdfEntry["entryKind"] = "MOVEMENT";
  if (/pago de tarjeta|pago autom[aá]tico tarjeta|pago tarjeta visa|pago tarjeta master/i.test(lower)) {
    entryKind = "CARD_PAYMENT";
  } else if (/pago interes por saldo|rendimiento|intereses ganados/i.test(lower)) {
    entryKind = "YIELD";
  } else if (/pago de peaje|telepase/i.test(lower)) {
    entryKind = "TOLL";
  } else if (isSelfTransferDescription(desc, userFullName ?? null)) {
    entryKind = "SELF_TRANSFER";
  } else if (
    !isIncome &&
    /impuesto|sellos|percep|iva\s*rg|db\.rg|iibb|ley\s*25413|comisi[oó]n|mantenimiento/i.test(
      lower
    )
  ) {
    entryKind = "TAX_FEE";
  }

  return {
    entryKind,
    metodo_pago,
    tipo: isIncome ? "INGRESO" : "EGRESO",
  };
}

// ============================================================================
// CAPA 1A: Santander Tarjeta Visa Excel ("Últimos consumos" y "Último resumen")
// ============================================================================

function looksLikeSantanderVisaExcel(rows: string[][]): boolean {
  const headText = rows
    .slice(0, 28)
    .map((r) => r.join(" "))
    .join("\n");

  const hasTitle =
    /[uú]ltimos consumos/i.test(headText) ||
    /movimientos del resumen/i.test(headText);
  const hasCard = /tarjeta\s+(visa|mastercard|amex).*terminada en/i.test(headText);
  const hasHeader = rows
    .slice(0, 30)
    .some(
      (r) =>
        r.some((c) => /^fecha$/i.test(cleanCell(c))) &&
        r.some((c) => /^descripci[oó]n$/i.test(cleanCell(c))) &&
        r.some((c) => /monto en pesos/i.test(cleanCell(c)))
    );

  return (hasTitle && hasCard) || (hasCard && hasHeader);
}

export function parseSantanderVisaExcel(
  rows: string[][],
  fallbackPeriod: string
): ParsedPdfStatementResult {
  const topText = rows
    .slice(0, 25)
    .map((r) => r.join(" | "))
    .join("\n");

  const isPartial = /[uú]ltimos consumos/i.test(topText);
  let closingDate: string | null = null;
  let dueDate: string | null = null;
  let nextClosingDate: string | null = null;
  let nextDueDate: string | null = null;
  let declaredTotalArs: number | null = null;
  let declaredTotalUsd: number | null = null;
  let accountHolder: string | null = null;

  for (let i = 0; i < Math.min(rows.length, 30); i += 1) {
    const row = rows[i].map(cleanCell);
    const joined = row.join(" ");

    if (/fecha de cierre/i.test(row[0] ?? "") && /fecha de vencimiento/i.test(row[1] ?? "")) {
      const next = rows[i + 1]?.map(cleanCell) ?? [];
      closingDate = parseFlexibleDate(next[0] ?? "", fallbackPeriod);
      dueDate = parseFlexibleDate(next[1] ?? "", fallbackPeriod);
    }

    if (
      /consumido hasta el momento|total a pagar/i.test(row[0] ?? "") &&
      rows[i + 1]
    ) {
      const next = rows[i + 1].map(cleanCell);
      const ars = parseFlexibleSignedNumber(next[0] ?? "");
      const usd = parseFlexibleSignedNumber(next[1] ?? "");
      if (Number.isFinite(ars)) declaredTotalArs = ars;
      if (Number.isFinite(usd)) declaredTotalUsd = usd;
    }

    const holderRowMatch = joined.match(/Tarjeta de\s+(.+?)\s+-\s+/i);
    if (holderRowMatch) {
      accountHolder = holderRowMatch[1].trim();
    } else if (/^Visa cr[eé]dito/i.test(row[0] ?? "") && row[1]) {
      accountHolder = row[1].replace(/\(Titular\)/i, "").trim();
    }

    if (/cierre:\s*/i.test(row[0] ?? "")) {
      const d = parseFlexibleDate(row[0].replace(/cierre:\s*/i, ""), fallbackPeriod);
      if (d) closingDate = d;
    }
    if (/vencimiento:\s*/i.test(row[0] ?? "")) {
      const d = parseFlexibleDate(
        row[0].replace(/vencimiento:\s*/i, ""),
        fallbackPeriod
      );
      if (d) dueDate = d;
    }
    if (/cierre:\s*/i.test(row[1] ?? "")) {
      nextClosingDate = parseFlexibleDate(
        row[1].replace(/cierre:\s*/i, ""),
        fallbackPeriod
      );
    }
    if (/vencimiento:\s*/i.test(row[1] ?? "")) {
      nextDueDate = parseFlexibleDate(
        row[1].replace(/vencimiento:\s*/i, ""),
        fallbackPeriod
      );
    }
  }

  const statementPeriod = dueDate
    ? dueDate.slice(0, 7)
    : closingDate
      ? addMonthsToPeriod(closingDate.slice(0, 7), 1)
      : fallbackPeriod;

  const entries: ParsedPdfEntry[] = [];
  let section: "NONE" | "PREVIOUS" | "MOVEMENTS" | "TAXES" = "NONE";
  let colMap = {
    fecha: 0,
    desc: 1,
    cuotas: 2,
    ars: 4,
    usd: 5,
  };
  let currentDate = closingDate ?? `${statementPeriod}-10`;

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i].map(cleanCell);
    if (row.every((c) => !c)) continue;

    const first = row[0] ?? "";
    const normalizedFirst = normalizeHeaderToken(first);

    if (/^aviso importante/i.test(normalizedFirst)) {
      section = "NONE";
      continue;
    }

    if (/^pago de tarjeta y devoluciones/i.test(normalizedFirst)) {
      section = "PREVIOUS";
      continue;
    }

    if (/^tarjeta de /i.test(normalizedFirst) || /^movimientos de /i.test(normalizedFirst)) {
      section = "MOVEMENTS";
      continue;
    }

    if (/^otros conceptos|^impuestos, intereses/i.test(normalizedFirst)) {
      section = "TAXES";
      continue;
    }

    if (/^(subtotal|total)\s+de\s+/i.test(normalizedFirst)) {
      section = "NONE";
      continue;
    }

    // Fila de títulos de sección
    if (
      normalizedFirst === "fecha" &&
      row.some((c) => /^descripci[oó]n$/i.test(normalizeHeaderToken(c)))
    ) {
      const findIdx = (rx: RegExp) =>
        row.findIndex((c) => rx.test(normalizeHeaderToken(c)));
      const fechaIdx = findIdx(/^fecha$/);
      const descIdx = findIdx(/^descripcion$/);
      const cuotasIdx = findIdx(/^cuotas$/);
      const arsIdx = findIdx(/pesos/);
      const usdIdx = findIdx(/dolares/);
      colMap = {
        fecha: fechaIdx >= 0 ? fechaIdx : 0,
        desc: descIdx >= 0 ? descIdx : 1,
        cuotas: cuotasIdx >= 0 ? cuotasIdx : 2,
        ars: arsIdx >= 0 ? arsIdx : 4,
        usd: usdIdx >= 0 ? usdIdx : 5,
      };
      continue;
    }

    if (
      section === "TAXES" &&
      normalizedFirst === "descripcion" &&
      row.some((c) => /monto/i.test(normalizeHeaderToken(c)))
    ) {
      continue;
    }

    if (section === "TAXES") {
      const desc = cleanDescription(first);
      const amt = parseFlexibleSignedNumber(row[1] ?? "");
      if (!desc || !Number.isFinite(amt) || amt === 0) continue;

      entries.push({
        fecha: closingDate ?? currentDate,
        descripcion: desc,
        monto: Math.abs(amt),
        moneda: "ARS",
        tipo: amt < 0 ? "INGRESO" : "EGRESO",
        metodo_pago: "CREDITO",
        entryKind: amt < 0 ? "TAX_CREDIT" : "TAX_FEE",
      });
      continue;
    }

    if (section === "PREVIOUS" || section === "MOVEMENTS") {
      const parsedDate = parseFlexibleDate(row[colMap.fecha] ?? "", fallbackPeriod);
      if (parsedDate) {
        currentDate = parsedDate;
      }

      const rawDesc = cleanDescription(row[colMap.desc] ?? "");
      if (!rawDesc) continue;

      const arsVal = parseFlexibleSignedNumber(row[colMap.ars] ?? "");
      const usdVal = parseFlexibleSignedNumber(row[colMap.usd] ?? "");
      const hasUsd = Number.isFinite(usdVal) && usdVal !== 0;
      const hasArs = Number.isFinite(arsVal) && arsVal !== 0;
      if (!hasArs && !hasUsd) continue;

      const signed = hasUsd ? usdVal : arsVal;
      const moneda: Currency = hasUsd ? "USD" : "ARS";
      const isIncome = signed < 0;

      const quota = parseInstallmentToken(row[colMap.cuotas] ?? "");
      const classified = classifyBankMovementKind({
        desc: rawDesc,
        isIncome,
        userFullName: accountHolder,
        sourceKind: "CREDIT_CARD",
      });

      entries.push({
        fecha: currentDate,
        descripcion: rawDesc,
        monto: Math.abs(signed),
        moneda,
        tipo: classified.tipo,
        metodo_pago: classified.metodo_pago,
        entryKind: classified.entryKind,
        cuotaActual: quota?.cuotaActual,
        cantidadCuotas: quota?.cantidadCuotas,
      });
    }
  }

  return {
    format: "SANTANDER_VISA_EXCEL",
    formatLabel: isPartial
      ? "Últimos consumos Tarjeta Santander (Excel — sin cierre)"
      : "Resumen Tarjeta Santander (Excel)",
    accountHolder,
    statementPeriod,
    closingDate,
    dueDate,
    nextClosingDate,
    nextDueDate,
    declaredTotalArs,
    declaredTotalUsd,
    isPartialStatement: isPartial,
    entries,
  };
}

// ============================================================================
// CAPA 1B: Santander Cuenta Bancaria Excel ("movimientos.xlsx")
// ============================================================================

function findSantanderAccountHeader(rows: string[][]): {
  headerIndex: number;
  dateCol: number;
  descCol: number;
  savingsCol: number;
  checkingCol: number;
  accountCurrency: Currency;
  periodHint: string | null;
} | null {
  let accountCurrency: Currency = "ARS";
  let periodHint: string | null = null;

  for (let i = 0; i < Math.min(rows.length, 30); i += 1) {
    const row = rows[i].map(cleanCell);
    const nonEmpty = row.filter(Boolean);
    if (nonEmpty.length >= 2 && /^moneda$/i.test(nonEmpty[0])) {
      if (/d[oó]lar|usd|u\$s/i.test(nonEmpty[1])) accountCurrency = "USD";
    }
    if (nonEmpty.length >= 2 && /^fecha$/i.test(nonEmpty[0]) && nonEmpty[1].includes("-")) {
      const parts = nonEmpty[1].split("-").map((p) => p.trim());
      const endDate = parseFlexibleDate(parts[parts.length - 1] ?? "", getCurrentPeriod());
      if (endDate) periodHint = endDate.slice(0, 7);
    }

    const norm = row.map(normalizeHeaderToken);
    const dateCol = norm.indexOf("fecha");
    const descCol = norm.indexOf("descripcion");
    const savingsCol = norm.indexOf("caja de ahorro");
    const checkingCol = norm.indexOf("cuenta corriente");

    if (dateCol >= 0 && descCol >= 0 && (savingsCol >= 0 || checkingCol >= 0)) {
      return {
        headerIndex: i,
        dateCol,
        descCol,
        savingsCol,
        checkingCol,
        accountCurrency,
        periodHint,
      };
    }
  }
  return null;
}

export function parseSantanderAccountExcel(
  rows: string[][],
  fallbackPeriod: string,
  userFullName?: string | null
): ParsedPdfStatementResult | null {
  const headerInfo = findSantanderAccountHeader(rows);
  if (!headerInfo) return null;

  const entries: ParsedPdfEntry[] = [];
  let latestDate: string | null = null;

  for (let i = headerInfo.headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i].map(cleanCell);
    if (row.every((c) => !c)) continue;

    const fecha = parseFlexibleDate(row[headerInfo.dateCol] ?? "", fallbackPeriod);
    const desc = cleanDescription(row[headerInfo.descCol] ?? "");
    if (!fecha || !desc) continue;

    latestDate = latestDate ?? fecha;

    const savAmt =
      headerInfo.savingsCol >= 0
        ? parseFlexibleSignedNumber(row[headerInfo.savingsCol] ?? "")
        : NaN;
    const chkAmt =
      headerInfo.checkingCol >= 0
        ? parseFlexibleSignedNumber(row[headerInfo.checkingCol] ?? "")
        : NaN;

    const signed =
      Number.isFinite(savAmt) && savAmt !== 0
        ? savAmt
        : Number.isFinite(chkAmt) && chkAmt !== 0
          ? chkAmt
          : NaN;

    if (!Number.isFinite(signed) || signed === 0) continue;

    const isIncome = signed > 0;
    const classified = classifyBankMovementKind({
      desc,
      isIncome,
      userFullName,
      sourceKind: "BANK_ACCOUNT",
    });

    entries.push({
      fecha,
      descripcion: desc,
      monto: Math.abs(signed),
      moneda: headerInfo.accountCurrency,
      tipo: classified.tipo,
      metodo_pago: classified.metodo_pago,
      entryKind: classified.entryKind,
    });
  }

  return {
    format: "SANTANDER_ACCOUNT_EXCEL",
    formatLabel: "Movimientos Cuenta Santander (Excel)",
    accountHolder: userFullName ?? null,
    statementPeriod:
      headerInfo.periodHint ?? (latestDate ? latestDate.slice(0, 7) : fallbackPeriod),
    closingDate: null,
    dueDate: null,
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
    entries,
  };
}

// ============================================================================
// CAPA 2: Detector y Mapeador Universal para cualquier Excel / CSV bancario
// ============================================================================

const DATE_HEADER_RX = /^(fecha|fec\.?|f\.?\s*op|date|dia|fecha\s+valor|fecha\s+op)/i;
const DESC_HEADER_RX = /(descrip|concepto|detalle|comercio|establecimiento|movimiento|operacion|motivo|referencia|glosa)/i;
const BALANCE_HEADER_RX = /^(saldo|balance|disponible|saldo\s+actual|saldo\s+final)/i;
const RECEIPT_HEADER_RX = /^(comprobante|nro|numero|cupon|referencia|id|codigo|cod|sucursal)/i;
const USD_HEADER_RX = /(u\$s|us\$|usd|dolar|dolares|moneda\s+extranjera)/i;
const ARS_AMOUNT_HEADER_RX = /^(monto|importe|valor|total|pesos|monto\s+en\s+pesos|importe\s+pesos|monto\s+\$|\$)$/i;
const DEBIT_HEADER_RX = /(debito|egreso|salida|gasto|cargo|debe|extraccion)/i;
const CREDIT_HEADER_RX = /(credito|ingreso|entrada|abono|haber|deposito)/i;
const INSTALLMENT_HEADER_RX = /(cuota|cuotas|plan)/i;

function trimCompactRows(rows: string[][], maxRows = 1500): string[][] {
  const nonEmpty = rows
    .map((r) => r.map(cleanCell))
    .filter((r) => r.some((c) => c !== ""))
    .slice(0, maxRows);

  if (nonEmpty.length === 0) return [];

  let minCol = Infinity;
  let maxCol = 0;
  for (const r of nonEmpty) {
    r.forEach((cell, idx) => {
      if (cell !== "") {
        if (idx < minCol) minCol = idx;
        if (idx > maxCol) maxCol = idx;
      }
    });
  }
  if (!Number.isFinite(minCol) || maxCol < minCol) return [];

  return nonEmpty.map((r) =>
    Array.from({ length: maxCol - minCol + 1 }, (_, i) => r[minCol + i] ?? "")
  );
}

export function detectGenericTable(
  rawInputRows: string[][],
  sheetName: string,
  fileName?: string
): SpreadsheetPreviewTable {
  const rows = trimCompactRows(rawInputRows);
  let bestRowIdx = -1;
  let bestScore = 0;

  for (let i = 0; i < Math.min(rows.length, 40); i += 1) {
    const row = rows[i];
    if (row.filter(Boolean).length < 2) continue;

    let score = 0;
    for (const cell of row) {
      const n = normalizeHeaderToken(cell);
      if (!n) continue;
      if (DATE_HEADER_RX.test(n)) score += 3;
      if (DESC_HEADER_RX.test(n)) score += 3;
      if (
        ARS_AMOUNT_HEADER_RX.test(n) ||
        USD_HEADER_RX.test(n) ||
        DEBIT_HEADER_RX.test(n) ||
        CREDIT_HEADER_RX.test(n)
      ) {
        score += 2;
      }
      if (INSTALLMENT_HEADER_RX.test(n)) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      bestRowIdx = i;
    }
  }

  const headerRowIndex = bestScore >= 4 ? bestRowIdx : -1;
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const headers =
    headerRowIndex >= 0
      ? Array.from({ length: maxCols }, (_, idx) => rows[headerRowIndex][idx] || `Col ${idx + 1}`)
      : Array.from({ length: maxCols }, (_, idx) => `Columna ${String.fromCharCode(65 + idx)}`);

  const dataRows = headerRowIndex >= 0 ? rows.slice(headerRowIndex + 1) : rows;
  const sampleRows = dataRows.slice(0, 5);

  let dateCol: number | null = null;
  let descriptionCol: number | null = null;
  let amountCol: number | null = null;
  let usdAmountCol: number | null = null;
  let debitCol: number | null = null;
  let creditCol: number | null = null;
  let installmentsCol: number | null = null;

  if (headerRowIndex >= 0) {
    headers.forEach((h, idx) => {
      const n = normalizeHeaderToken(h);
      if (!n || BALANCE_HEADER_RX.test(n)) return;

      if (dateCol === null && DATE_HEADER_RX.test(n)) {
        dateCol = idx;
      } else if (descriptionCol === null && DESC_HEADER_RX.test(n) && !RECEIPT_HEADER_RX.test(n)) {
        descriptionCol = idx;
      } else if (installmentsCol === null && INSTALLMENT_HEADER_RX.test(n)) {
        installmentsCol = idx;
      } else if (usdAmountCol === null && USD_HEADER_RX.test(n) && !/total/i.test(n)) {
        usdAmountCol = idx;
      } else if (debitCol === null && DEBIT_HEADER_RX.test(n)) {
        debitCol = idx;
      } else if (creditCol === null && CREDIT_HEADER_RX.test(n)) {
        creditCol = idx;
      } else if (
        amountCol === null &&
        (ARS_AMOUNT_HEADER_RX.test(n) || /monto|importe|pesos/i.test(n))
      ) {
        amountCol = idx;
      }
    });
  } else if (dataRows.length > 0) {
    // Heurística por forma de valores (ej: CSV sin fila de encabezados)
    for (let col = 0; col < maxCols; col += 1) {
      const colSamples = dataRows.slice(0, 8).map((r) => r[col] ?? "").filter(Boolean);
      if (colSamples.length === 0) continue;

      const dateHits = colSamples.filter((v) => parseFlexibleDate(v, getCurrentPeriod())).length;
      const numHits = colSamples.filter((v) => Number.isFinite(parseFlexibleSignedNumber(v))).length;

      if (dateCol === null && dateHits >= Math.ceil(colSamples.length * 0.6)) {
        dateCol = col;
      } else if (amountCol === null && numHits >= Math.ceil(colSamples.length * 0.6)) {
        amountCol = col;
      } else if (descriptionCol === null) {
        descriptionCol = col;
      }
    }
  }

  const allText = `${fileName ?? ""} ${sheetName} ${headers.join(" ")}`.toLowerCase();
  const isCard =
    installmentsCol !== null ||
    /visa|master|amex|tarjeta|cr[eé]dito|resumen|consumos/i.test(allText);

  const currencyHint: Currency =
    usdAmountCol !== null && amountCol === null && /usd|u\$s|d[oó]lar/i.test(allText)
      ? "USD"
      : "ARS";

  // En resúmenes de tarjeta muchos bancos ponen consumos positivos (ej: $18.500)
  // y en cuentas bancarias ponen egresos negativos (-42000).
  const invertSign = isCard;

  return {
    sheetName,
    headers,
    headerRowIndex,
    sampleRows,
    totalDataRows: dataRows.length,
    detectedMapping: {
      dateCol,
      descriptionCol,
      amountCol,
      usdAmountCol,
      debitCol,
      creditCol,
      installmentsCol,
      currencyHint,
      sourceKind: isCard ? "CREDIT_CARD" : "BANK_ACCOUNT",
      invertSign,
    },
  };
}

export function parseRowsWithColumnMapping(params: {
  rows: string[][];
  headerRowIndex: number;
  mapping: ColumnMapping;
  sheetName: string;
  fallbackPeriod: string;
  userFullName?: string | null;
  formatLabel?: string;
}): ParsedPdfStatementResult {
  const {
    rows: rawInputRows,
    headerRowIndex,
    mapping,
    sheetName,
    fallbackPeriod,
    userFullName,
    formatLabel,
  } = params;

  const rows = trimCompactRows(rawInputRows);
  const startIdx = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;
  const entries: ParsedPdfEntry[] = [];
  let currentDate = `${fallbackPeriod}-10`;

  const hasAmountCol =
    mapping.amountCol !== null ||
    mapping.usdAmountCol !== null ||
    mapping.debitCol !== null ||
    mapping.creditCol !== null;

  for (let i = startIdx; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.every((c) => !c)) continue;

    const firstText = normalizeHeaderToken(row.find(Boolean) ?? "");
    if (
      /^(total|subtotal|saldo\s+anterior|saldo\s+final|aviso\s+importante|p[aá]gina)/i.test(
        firstText
      )
    ) {
      continue;
    }

    if (mapping.dateCol !== null) {
      const d = parseFlexibleDate(row[mapping.dateCol] ?? "", fallbackPeriod);
      if (d) currentDate = d;
    }

    let rawDesc =
      mapping.descriptionCol !== null
        ? cleanDescription(row[mapping.descriptionCol] ?? "")
        : row.filter((_, idx) => idx !== mapping.dateCol).join(" ").trim();

    if (!rawDesc || /^(fecha|descripci[oó]n|concepto)$/i.test(normalizeHeaderToken(rawDesc))) {
      continue;
    }

    let cuotaActual: number | undefined;
    let cantidadCuotas: number | undefined;
    if (mapping.installmentsCol !== null) {
      const q = parseInstallmentToken(row[mapping.installmentsCol] ?? "");
      if (q) {
        cuotaActual = q.cuotaActual;
        cantidadCuotas = q.cantidadCuotas;
      }
    } else {
      const inlineQ = rawDesc.match(/^(.*?)(\d{1,2}\s*(?:de|\/)\s*\d{1,2})$/i);
      if (inlineQ) {
        const q = parseInstallmentToken(inlineQ[2]);
        if (q) {
          rawDesc = inlineQ[1].trim();
          cuotaActual = q.cuotaActual;
          cantidadCuotas = q.cantidadCuotas;
        }
      }
    }

    let monto = NaN;
    let moneda: Currency = mapping.currencyHint;
    let isIncome = false;

    const arsVal =
      mapping.amountCol !== null ? parseFlexibleSignedNumber(row[mapping.amountCol] ?? "") : NaN;
    const usdVal =
      mapping.usdAmountCol !== null
        ? parseFlexibleSignedNumber(row[mapping.usdAmountCol] ?? "")
        : NaN;
    const debitVal =
      mapping.debitCol !== null ? parseFlexibleSignedNumber(row[mapping.debitCol] ?? "") : NaN;
    const creditVal =
      mapping.creditCol !== null ? parseFlexibleSignedNumber(row[mapping.creditCol] ?? "") : NaN;

    if (Number.isFinite(usdVal) && usdVal !== 0) {
      monto = Math.abs(usdVal);
      moneda = "USD";
      isIncome = mapping.invertSign ? usdVal < 0 : usdVal > 0;
    } else if (Number.isFinite(debitVal) && debitVal !== 0) {
      monto = Math.abs(debitVal);
      isIncome = false;
    } else if (Number.isFinite(creditVal) && creditVal !== 0) {
      monto = Math.abs(creditVal);
      isIncome = true;
    } else if (Number.isFinite(arsVal) && arsVal !== 0) {
      monto = Math.abs(arsVal);
      if (mapping.amountCol !== null && /(u\$s|us\$|usd)/i.test(row[mapping.amountCol] ?? "")) {
        moneda = "USD";
      }
      isIncome = mapping.invertSign ? arsVal < 0 : arsVal > 0;
    }

    if (!Number.isFinite(monto) || monto <= 0) continue;

    const classified = classifyBankMovementKind({
      desc: rawDesc,
      isIncome,
      userFullName,
      sourceKind: mapping.sourceKind,
    });

    entries.push({
      fecha: currentDate,
      descripcion: rawDesc,
      monto,
      moneda,
      tipo: classified.tipo,
      metodo_pago: classified.metodo_pago,
      entryKind: classified.entryKind,
      cuotaActual,
      cantidadCuotas,
    });
  }

  const preview = detectGenericTable(rows, sheetName);
  preview.headerRowIndex = headerRowIndex;
  preview.detectedMapping = mapping;

  const needsColumnMapping =
    !hasAmountCol || mapping.descriptionCol === null || entries.length === 0;

  const firstPeriod = entries[0]?.fecha.slice(0, 7) ?? fallbackPeriod;

  return {
    format: "GENERIC_SPREADSHEET",
    formatLabel:
      formatLabel ?? `Planilla genérica (${sheetName || "Excel / CSV"})`,
    accountHolder: userFullName ?? null,
    statementPeriod: firstPeriod || fallbackPeriod,
    closingDate: null,
    dueDate: null,
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
    entries,
    needsColumnMapping,
    spreadsheetPreview: preview,
    rawRows: rows,
  };
}

export function parseSpreadsheetStatement(params: {
  rows: string[][];
  sheetName: string;
  fallbackPeriod?: string;
  fileName?: string;
  userFullName?: string | null;
}): ParsedPdfStatementResult {
  const {
    rows: inputRows,
    sheetName,
    fallbackPeriod = getCurrentPeriod(),
    fileName,
    userFullName,
  } = params;

  const rows = trimCompactRows(inputRows);

  // Capa 1A: Santander Visa Excel (Últimos consumos o Resumen)
  if (looksLikeSantanderVisaExcel(rows)) {
    const res = parseSantanderVisaExcel(rows, fallbackPeriod);
    if (res.entries.length > 0) {
      return res;
    }
  }

  // Capa 1B: Santander Movimientos de Cuenta Excel
  const santanderAcc = parseSantanderAccountExcel(rows, fallbackPeriod, userFullName);
  if (santanderAcc && santanderAcc.entries.length > 0) {
    return santanderAcc;
  }

  // Capa 2: Detector + Mapeador Genérico para cualquier banco (Galicia, BBVA, Brubank, etc.)
  const preview = detectGenericTable(rows, sheetName, fileName);
  return parseRowsWithColumnMapping({
    rows,
    headerRowIndex: preview.headerRowIndex,
    mapping: preview.detectedMapping,
    sheetName,
    fallbackPeriod,
    userFullName,
    formatLabel: `Planilla universal (${fileName ?? sheetName})`,
  });
}
