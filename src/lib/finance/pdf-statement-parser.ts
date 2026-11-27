import { addMonthsToPeriod, getCurrentPeriod } from "@/lib/utils";
import type { Currency, PaymentMethod, TransactionType } from "@/types/finance";

export type DetectedStatementFormat =
  | "SANTANDER_VISA"
  | "SANTANDER_VISA_EXCEL"
  | "SANTANDER_ACCOUNT_EXCEL"
  | "MP_CREDIT_CARD"
  | "MP_ACCOUNT"
  | "GENERIC_SPREADSHEET"
  | "AI_PDF"
  | "GENERIC_TEXT";

export interface ColumnMapping {
  dateCol: number | null;
  descriptionCol: number | null;
  amountCol: number | null;
  usdAmountCol: number | null;
  debitCol: number | null;
  creditCol: number | null;
  installmentsCol: number | null;
  currencyHint: Currency;
  sourceKind: "CREDIT_CARD" | "BANK_ACCOUNT";
  invertSign: boolean;
}

export interface SpreadsheetPreviewTable {
  sheetName: string;
  headers: string[];
  headerRowIndex: number;
  sampleRows: string[][];
  totalDataRows: number;
  detectedMapping: ColumnMapping;
}

export interface ParsedPdfEntry {
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: number;
  moneda: Currency;
  tipo: TransactionType;
  metodo_pago: PaymentMethod;
  entryKind:
    | "MOVEMENT"
    | "TAX_FEE"
    | "TAX_CREDIT"
    | "SELF_TRANSFER"
    | "CARD_PAYMENT"
    | "YIELD"
    | "TOLL";
  cuotaActual?: number;
  cantidadCuotas?: number;
}

export interface ParsedPdfStatementResult {
  format: DetectedStatementFormat;
  formatLabel: string;
  accountHolder: string | null;
  statementPeriod: string | null; // YYYY-MM
  closingDate: string | null; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD
  nextClosingDate: string | null;
  nextDueDate: string | null;
  declaredTotalArs: number | null;
  declaredTotalUsd: number | null;
  entries: ParsedPdfEntry[];
  isPartialStatement?: boolean;
  needsColumnMapping?: boolean;
  spreadsheetPreview?: SpreadsheetPreviewTable;
  rawRows?: string[][];
}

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

export function parseArgentineNumber(raw: string): number {
  let clean = raw.replace(/[^0-9.,-]/g, "");
  if (!clean) return NaN;
  const isNeg = clean.startsWith("-");
  clean = clean.replace(/^-/, "");

  if (/,\d{1,2}$/.test(clean)) {
    clean = clean.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
    clean = clean.replace(/\./g, "");
  } else {
    clean = clean.replace(/,/g, "");
  }

  const num = Number(clean);
  if (!Number.isFinite(num)) return NaN;
  return isNeg ? -num : num;
}

function normalizeTwoDigitDate(ddmmyy: string): string {
  const [dd, mm, yy] = ddmmyy.split("/");
  const year = yy.length === 2 ? `20${yy}` : yy;
  return `${year}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

function normalizeFourDigitDate(ddmmyyyy: string): string {
  const [dd, mm, yyyy] = ddmmyyyy.split("-");
  return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
}

function parseSpanishDayMonth(
  text: string,
  referenceYear: number,
  referenceMonth?: number
): string | null {
  const m = text
    .toLowerCase()
    .match(/(\d{1,2})(?:\s+de\s+|\/)([a-záéíóú]+)/i);
  if (!m) return null;
  const day = Number(m[1]);
  const monthNum = SPANISH_MONTHS[m[2].toLowerCase()];
  if (!day || !monthNum) return null;

  // Si el resumen es de noviembre/enero y una cuota viene de jul/oct/dic del año anterior
  let year = referenceYear;
  if (referenceMonth && monthNum > referenceMonth + 1) {
    year = referenceYear - 1;
  }
  return `${year}-${String(monthNum).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function detectStatementFormat(text: string): DetectedStatementFormat {
  if (/RESUMEN DE CUENTA EN PESOS/i.test(text) && /DETALLE DE MOVIMIENTOS/i.test(text)) {
    return "MP_ACCOUNT";
  }
  if (/Este es tu resumen de/i.test(text) && /Tarjeta de cr[eé]dito/i.test(text)) {
    return "MP_CREDIT_CARD";
  }
  if (/Santander/i.test(text) || (/Resumen Visa/i.test(text) && /Movimientos de/i.test(text))) {
    return "SANTANDER_VISA";
  }
  return "GENERIC_TEXT";
}

function extractSantanderStatement(text: string): ParsedPdfStatementResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const closingMatch = text.match(/Cierre\s*\nactual\s*\n(\d{2}\/\d{2}\/\d{2})/i);
  const dueMatch = text.match(/Vencimiento\s*\nactual\s*\n(\d{2}\/\d{2}\/\d{2})/i);
  const nextClosingMatch = text.match(/Próximo\s*\ncierre\s*\n(\d{2}\/\d{2}\/\d{2})/i);
  const nextDueMatch = text.match(/Próximo\s*\nvencimiento\s*\n(\d{2}\/\d{2}\/\d{2})/i);

  const closingDate = closingMatch ? normalizeTwoDigitDate(closingMatch[1]) : null;
  const dueDate = dueMatch ? normalizeTwoDigitDate(dueMatch[1]) : null;
  const nextClosingDate = nextClosingMatch
    ? normalizeTwoDigitDate(nextClosingMatch[1])
    : null;
  const nextDueDate = nextDueMatch ? normalizeTwoDigitDate(nextDueMatch[1]) : null;

  const statementPeriod = dueDate
    ? dueDate.slice(0, 7)
    : closingDate
      ? addMonthsToPeriod(closingDate.slice(0, 7), 1)
      : null;

  const totalMatch = text.match(
    /Total a pagar\s*\nEn pesos\s*\n\$\s*([\d.,]+)\s*\nEn dólares\s*\nU\$S\s*([\d.,]+)/i
  );
  const declaredTotalArs = totalMatch ? parseArgentineNumber(totalMatch[1]) : null;
  const declaredTotalUsd = totalMatch ? parseArgentineNumber(totalMatch[2]) : null;

  const holderMatch = text.match(/Movimientos de\s+(.+)/i);
  const accountHolder = holderMatch ? holderMatch[1].trim() : null;

  const entries: ParsedPdfEntry[] = [];
  let section: "NONE" | "PREVIOUS" | "MOVEMENTS" | "TAXES" = "NONE";
  let currentDate = closingDate ?? `${getCurrentPeriod()}-15`;

  for (const line of lines) {
    if (/^Pago anterior y devoluciones/i.test(line)) {
      section = "PREVIOUS";
      continue;
    }
    if (/^Movimientos de /i.test(line)) {
      section = "MOVEMENTS";
      continue;
    }
    if (/^Impuestos, intereses y percepciones/i.test(line)) {
      section = "TAXES";
      continue;
    }
    if (/^Términos y condiciones/i.test(line) || /^Total a pagar/i.test(line)) {
      if (section === "TAXES") {
        section = "NONE";
      }
      continue;
    }
    if (/^Subtotal de /i.test(line) || /^Copia fiel/i.test(line)) {
      continue;
    }
    if (/^FechaDescripción/i.test(line) || /^Visa crédito terminada/i.test(line)) {
      continue;
    }

    // Crédito / bonificación fiscal RG 5617 del bloque anterior
    if (section === "PREVIOUS") {
      const taxCreditMatch = line.match(/^Cr\.?\s*rg\s*5617.*?-\$\s*([\d.,]+)$/i);
      if (taxCreditMatch) {
        const amt = parseArgentineNumber(taxCreditMatch[1]);
        if (Number.isFinite(amt) && amt > 0) {
          entries.push({
            fecha: closingDate ?? currentDate,
            descripcion: "Devolución Percepción RG 5617 (resumen anterior)",
            monto: amt,
            moneda: "ARS",
            tipo: "INGRESO",
            metodo_pago: "CREDITO",
            entryKind: "TAX_CREDIT",
          });
        }
      }
      continue;
    }

    if (section === "MOVEMENTS") {
      // Formato: [DD/MM/YY]? [Descripción] [X de Y]? [Comprobante 6 dig] ($|U$S) [Monto]
      let rest = line;
      const datePrefix = rest.match(/^(\d{2}\/\d{2}\/\d{2})(.+)$/);
      if (datePrefix) {
        currentDate = normalizeTwoDigitDate(datePrefix[1]);
        rest = datePrefix[2].trim();
      }

      const tailMatch = rest.match(/^(.+?)(\d{6})(U\$S|\$)\s*(-?[\d.,]+)$/i);
      if (!tailMatch) continue;

      let rawDesc = tailMatch[1].trim();
      const currencySymbol = tailMatch[3].toUpperCase();
      const amount = Math.abs(parseArgentineNumber(tailMatch[4]));
      if (!Number.isFinite(amount) || amount <= 0) continue;

      let cuotaActual: number | undefined;
      let cantidadCuotas: number | undefined;
      const cuotaMatch = rawDesc.match(/^(.*?)(\d{1,2})\s+de\s+(\d{1,2})$/i);
      if (cuotaMatch) {
        rawDesc = cuotaMatch[1].trim();
        cuotaActual = Number(cuotaMatch[2]);
        cantidadCuotas = Number(cuotaMatch[3]);
      }

      entries.push({
        fecha: currentDate,
        descripcion: rawDesc,
        monto: amount,
        moneda: currencySymbol === "U$S" ? "USD" : "ARS",
        tipo: "EGRESO",
        metodo_pago: "CREDITO",
        entryKind: "MOVEMENT",
        cuotaActual,
        cantidadCuotas,
      });
      continue;
    }

    if (section === "TAXES") {
      let rest = line;
      const datePrefix = rest.match(/^(\d{2}\/\d{2}\/\d{2})(.+)$/);
      if (datePrefix) {
        currentDate = normalizeTwoDigitDate(datePrefix[1]);
        rest = datePrefix[2].trim();
      }
      const taxMatch = rest.match(/^(.+?)(U\$S|\$)\s*(-?[\d.,]+)$/i);
      if (!taxMatch) continue;

      const rawDesc = taxMatch[1].replace(/\$$/, "").trim();
      const amount = Math.abs(parseArgentineNumber(taxMatch[3]));
      if (!Number.isFinite(amount) || amount <= 0) continue;

      entries.push({
        fecha: currentDate,
        descripcion: rawDesc,
        monto: amount,
        moneda: taxMatch[2].toUpperCase() === "U$S" ? "USD" : "ARS",
        tipo: "EGRESO",
        metodo_pago: "CREDITO",
        entryKind: "TAX_FEE",
      });
    }
  }

  return {
    format: "SANTANDER_VISA",
    formatLabel: "Resumen Tarjeta Visa Santander",
    accountHolder,
    statementPeriod,
    closingDate,
    dueDate,
    nextClosingDate,
    nextDueDate,
    declaredTotalArs,
    declaredTotalUsd,
    entries,
  };
}

function extractMpCreditCardStatement(
  text: string,
  fallbackPeriod: string
): ParsedPdfStatementResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const fallbackYear = Number(fallbackPeriod.slice(0, 4)) || new Date().getFullYear();
  const titleMonthMatch = text.match(/Este es tu resumen de\s+([a-záéíóú]+)/i);
  const statementMonthNum = titleMonthMatch
    ? SPANISH_MONTHS[titleMonthMatch[1].toLowerCase()]
    : Number(fallbackPeriod.slice(5, 7));

  const statementPeriod = statementMonthNum
    ? `${fallbackYear}-${String(statementMonthNum).padStart(2, "0")}`
    : fallbackPeriod;

  const cierreLineMatch = text.match(/Fecha de cierre\s*\n([^\n]+)/i);
  const vtoLineMatch = text.match(/Fecha de vencimiento\s*\n([^\n]+)/i);
  const nextCierreMatch = text.match(/Cierre próximo(\d{1,2}\s+de\s+[a-záéíóú]+)/i);
  const nextVtoMatch = text.match(/Vencimiento próximo(\d{1,2}\s+de\s+[a-záéíóú]+)/i);

  const closingDate = cierreLineMatch
    ? parseSpanishDayMonth(cierreLineMatch[1], fallbackYear, statementMonthNum)
    : null;
  const dueDate = vtoLineMatch
    ? parseSpanishDayMonth(vtoLineMatch[1], fallbackYear, statementMonthNum)
    : null;
  const nextClosingDate = nextCierreMatch
    ? parseSpanishDayMonth(nextCierreMatch[1], fallbackYear, statementMonthNum)
    : null;
  const nextDueDate = nextVtoMatch
    ? parseSpanishDayMonth(nextVtoMatch[1], fallbackYear, statementMonthNum)
    : null;

  const totalLineMatch = text.match(/Total a pagar\$\s*([\d.,]+)(?:US\$\s*([\d.,]+))?/i);
  const declaredTotalArs = totalLineMatch
    ? parseArgentineNumber(totalLineMatch[1])
    : null;
  const declaredTotalUsd =
    totalLineMatch && totalLineMatch[2]
      ? parseArgentineNumber(totalLineMatch[2])
      : 0;

  const holderMatch = text.match(/¡Hola,\s*([^!]+)!/i);
  const accountHolder = holderMatch ? holderMatch[1].trim() : null;

  const entries: ParsedPdfEntry[] = [];
  let section: "NONE" | "PREVIOUS" | "CONSUMOS" | "TAXES" = "NONE";

  for (const line of lines) {
    if (/^Composición del saldo del periodo anterior/i.test(line)) {
      section = "PREVIOUS";
      continue;
    }
    if (/^Consumos$/i.test(line)) {
      section = "CONSUMOS";
      continue;
    }
    if (/^Impuestos e intereses/i.test(line)) {
      section = "TAXES";
      continue;
    }
    if (
      /^Pagos anticipados/i.test(line) ||
      /^Ajustes y reembolsos/i.test(line) ||
      /^INFORMACIÓN ADICIONAL/i.test(line)
    ) {
      section = "NONE";
      continue;
    }
    if (/^Subtotal/i.test(line) || /^FechaDescripción/i.test(line)) continue;

    if (section === "CONSUMOS") {
      // Ej: 16/julPAGO TIC4 de 6633126$ 245.677,20
      const rowMatch = line.match(
        /^(\d{1,2}\/[a-z]{3})(.+?)(\d{6})(US\$|\$)\s*(-?[\d.,]+)$/i
      );
      if (!rowMatch) continue;

      const fecha =
        parseSpanishDayMonth(rowMatch[1], fallbackYear, statementMonthNum) ??
        `${statementPeriod}-10`;
      let rawDesc = rowMatch[2].trim();
      const moneda: Currency =
        rowMatch[4].toUpperCase() === "US$" ? "USD" : "ARS";
      const monto = Math.abs(parseArgentineNumber(rowMatch[5]));
      if (!Number.isFinite(monto) || monto <= 0) continue;

      let cuotaActual: number | undefined;
      let cantidadCuotas: number | undefined;
      const cuotaMatch = rawDesc.match(/^(.*?)(\d{1,2})\s+de\s+(\d{1,2})$/i);
      if (cuotaMatch) {
        rawDesc = cuotaMatch[1].trim();
        cuotaActual = Number(cuotaMatch[2]);
        cantidadCuotas = Number(cuotaMatch[3]);
      }

      entries.push({
        fecha,
        descripcion: rawDesc,
        monto,
        moneda,
        tipo: "EGRESO",
        metodo_pago: "CREDITO",
        entryKind: "MOVEMENT",
        cuotaActual,
        cantidadCuotas,
      });
      continue;
    }

    if (section === "TAXES") {
      const taxMatch = line.match(
        /^(\d{1,2}\/[a-z]{3})(.+?)(US\$|\$)\s*(-?[\d.,]+)$/i
      );
      if (!taxMatch) continue;
      const fecha =
        parseSpanishDayMonth(taxMatch[1], fallbackYear, statementMonthNum) ??
        `${statementPeriod}-10`;
      const monto = Math.abs(parseArgentineNumber(taxMatch[4]));
      if (!Number.isFinite(monto) || monto <= 0) continue;

      entries.push({
        fecha,
        descripcion: taxMatch[2].trim(),
        monto,
        moneda: taxMatch[3].toUpperCase() === "US$" ? "USD" : "ARS",
        tipo: "EGRESO",
        metodo_pago: "CREDITO",
        entryKind: "TAX_FEE",
      });
    }
  }

  return {
    format: "MP_CREDIT_CARD",
    formatLabel: "Resumen Tarjeta de Crédito Mercado Pago",
    accountHolder,
    statementPeriod,
    closingDate,
    dueDate,
    nextClosingDate,
    nextDueDate,
    declaredTotalArs,
    declaredTotalUsd,
    entries,
  };
}

export function isSelfTransferDescription(
  desc: string,
  accountHolder: string | null
): boolean {
  const lower = desc.toLowerCase();
  if (/^ingreso de dinero\b/i.test(lower)) return true;
  if (/entre cuentas propias/i.test(lower)) return true;

  if (
    (lower.includes("transferencia") || lower.includes("transf.")) &&
    accountHolder
  ) {
    const holderTokens = accountHolder
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    const normalizedLower = lower
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    const hits = holderTokens.filter((tok) => normalizedLower.includes(tok));
    if (holderTokens.length > 0 && hits.length >= Math.min(2, holderTokens.length)) {
      return true;
    }
  }
  return false;
}

function extractMpAccountStatement(text: string): ParsedPdfStatementResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const headerIdx = lines.findIndex((l) => /^RESUMEN DE CUENTA EN PESOS/i.test(l));
  const accountHolder =
    headerIdx >= 0 && lines[headerIdx + 1] ? lines[headerIdx + 1].trim() : null;

  const periodMatch = text.match(
    /Del\s+\d{1,2}\s+al\s+\d{1,2}\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})/i
  );
  const statementPeriod = periodMatch
    ? `${periodMatch[2]}-${String(
        SPANISH_MONTHS[periodMatch[1].toLowerCase()] ?? 1
      ).padStart(2, "0")}`
    : null;

  const entries: ParsedPdfEntry[] = [];
  let inDetails = false;
  let currentDate: string | null = null;
  let descBuffer: string[] = [];

  for (const line of lines) {
    if (/^DETALLE DE MOVIMIENTOS/i.test(line)) {
      inDetails = true;
      continue;
    }
    if (!inDetails) continue;

    if (
      /^\d+\/\d+$/.test(line) ||
      /^FechaDescripción/i.test(line) ||
      /^ID de la$/i.test(line) ||
      /^operación$/i.test(line) ||
      /^ValorSaldo$/i.test(line) ||
      /^Fecha de generación:/i.test(line) ||
      /^Mercado Libre S\.R\.L\./i.test(line) ||
      /^de consulta en:/i.test(line)
    ) {
      continue;
    }

    if (/^\d{2}-\d{2}-\d{4}$/.test(line)) {
      currentDate = normalizeFourDigitDate(line);
      descBuffer = [];
      continue;
    }

    // Línea final de fila: ID (8-16 dígitos) + $ Valor + $ Saldo
    const amountLineMatch = line.match(
      /^(\d{8,16})\$\s*(-?[\d.,]+)\$\s*(-?[\d.,]+)$/
    );
    if (amountLineMatch && currentDate) {
      const signedAmount = parseArgentineNumber(amountLineMatch[2]);
      const desc = descBuffer.join(" ").replace(/\s+/g, " ").trim();
      descBuffer = [];
      if (!Number.isFinite(signedAmount) || signedAmount === 0 || !desc) continue;

      const isIncome = signedAmount > 0;
      const absAmount = Math.abs(signedAmount);

      let entryKind: ParsedPdfEntry["entryKind"] = "MOVEMENT";
      if (/^Rendimientos$/i.test(desc)) {
        entryKind = "YIELD";
      } else if (/^Pago de peaje\b/i.test(desc)) {
        entryKind = "TOLL";
      } else if (/^Pago autom[aá]tico Tarjeta de cr[eé]dito/i.test(desc)) {
        entryKind = "CARD_PAYMENT";
      } else if (isIncome && isSelfTransferDescription(desc, accountHolder)) {
        entryKind = "SELF_TRANSFER";
      }

      entries.push({
        fecha: currentDate,
        descripcion: desc,
        monto: absAmount,
        moneda: "ARS",
        tipo: isIncome ? "INGRESO" : "EGRESO",
        metodo_pago: /retiro de dinero/i.test(desc) ? "EFECTIVO" : "MERCADO_PAGO",
        entryKind,
      });
      continue;
    }

    if (currentDate) {
      descBuffer.push(line);
    }
  }

  return {
    format: "MP_ACCOUNT",
    formatLabel: "Resumen de Cuenta / Movimientos Mercado Pago",
    accountHolder,
    statementPeriod,
    closingDate: null,
    dueDate: null,
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
    entries,
  };
}

/**
 * Extrae movimientos desde cualquier PDF de banco o billetera no reconocido
 * buscando filas con fecha + descripción + importe al final de la línea.
 */
export function parseGenericTextStatement(
  text: string,
  fallbackPeriod = getCurrentPeriod()
): ParsedPdfStatementResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const entries: ParsedPdfEntry[] = [];
  const defaultYear = Number(fallbackPeriod.slice(0, 4)) || new Date().getFullYear();

  for (const line of lines) {
    if (
      /^(fecha|date|detalle|descripci[oó]n|concepto|saldo|total|subtotal|p[aá]gina)/i.test(
        line
      )
    ) {
      continue;
    }
    const rowMatch = line.match(
      /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\s+(.+?)\s+(-?\s*(?:U\$S|US\$|USD|\$)?\s*-?[\d.,]+)$/i
    );
    if (!rowMatch) continue;

    const rawDate = rowMatch[1];
    let fecha = `${fallbackPeriod}-10`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      fecha = rawDate;
    } else if (/^\d{1,2}-\d{1,2}-\d{4}$/.test(rawDate)) {
      fecha = normalizeFourDigitDate(rawDate);
    } else if (/^\d{1,2}\/\d{1,2}\/\d{2,4}$/.test(rawDate)) {
      const [dd, mm, yy] = rawDate.split("/");
      const yyyy = yy.length === 2 ? `20${yy}` : yy;
      fecha = `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
    } else {
      const parsedMonth = parseSpanishDayMonth(rawDate, defaultYear);
      if (parsedMonth) fecha = parsedMonth;
    }

    let desc = rowMatch[2].trim();
    const rawAmount = rowMatch[3].trim();
    const moneda: Currency = /(u\$s|us\$|usd)/i.test(rawAmount) ? "USD" : "ARS";
    const signed = parseArgentineNumber(rawAmount);
    if (!Number.isFinite(signed) || signed === 0 || !desc) continue;

    let cuotaActual: number | undefined;
    let cantidadCuotas: number | undefined;
    const cuotaMatch = desc.match(/^(.*?)(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})$/i);
    if (cuotaMatch && Number(cuotaMatch[3]) > 1 && Number(cuotaMatch[3]) <= 48) {
      desc = cuotaMatch[1].trim();
      cuotaActual = Number(cuotaMatch[2]);
      cantidadCuotas = Number(cuotaMatch[3]);
    }

    const lower = desc.toLowerCase();
    let entryKind: ParsedPdfEntry["entryKind"] = "MOVEMENT";
    if (/pago de tarjeta|su pago|pago autom[aá]tico tarjeta/i.test(lower)) {
      entryKind = "CARD_PAYMENT";
    } else if (/impuesto|sellos|percep|iva\s*rg|db\.rg|comisi[oó]n|iibb/i.test(lower)) {
      entryKind = "TAX_FEE";
    } else if (/rendimiento|interes por saldo/i.test(lower)) {
      entryKind = "YIELD";
    }

    entries.push({
      fecha,
      descripcion: desc,
      monto: Math.abs(signed),
      moneda,
      tipo: signed > 0 && /cr[eé]dito|acredit|devoluci|rendimiento|promo|reintegro|recibid|deposito|sueldo/i.test(lower)
        ? "INGRESO"
        : "EGRESO",
      metodo_pago: "CREDITO",
      entryKind,
      cuotaActual,
      cantidadCuotas,
    });
  }

  return {
    format: "GENERIC_TEXT",
    formatLabel: "PDF genérico (detección automática de texto)",
    accountHolder: null,
    statementPeriod: fallbackPeriod,
    closingDate: null,
    dueDate: null,
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
    entries,
  };
}

export function parsePdfStatementText(
  text: string,
  fallbackPeriod = getCurrentPeriod()
): ParsedPdfStatementResult {
  const format = detectStatementFormat(text);
  if (format === "SANTANDER_VISA") {
    return extractSantanderStatement(text);
  }
  if (format === "MP_CREDIT_CARD") {
    return extractMpCreditCardStatement(text, fallbackPeriod);
  }
  if (format === "MP_ACCOUNT") {
    return extractMpAccountStatement(text);
  }
  return parseGenericTextStatement(text, fallbackPeriod);
}
