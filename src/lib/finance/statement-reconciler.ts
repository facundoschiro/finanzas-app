import { applyKeywordRules, toArs } from "@/lib/finance/budget";
import type {
  ParsedPdfEntry,
  ParsedPdfStatementResult,
} from "@/lib/finance/pdf-statement-parser";
import {
  addMonthsToPeriod,
  formatPeriodLabel,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  Currency,
  Installment,
  InstallmentPlan,
  KeywordRule,
  PaymentMethod,
  Transaction,
  TransactionType,
} from "@/types/finance";

export type ReconcileStatus =
  | "MATCHED"
  | "NEW"
  | "TAX_FEE"
  | "SELF_TRANSFER"
  | "CARD_PAYMENT"
  | "IGNORED";

export interface ReconciledStatementLine {
  id: string;
  fecha: string;
  descripcion: string;
  monto: number;
  moneda: Currency;
  tipo: TransactionType;
  status: ReconcileStatus;
  includeTaxInCardOverride: boolean;
  category_id: string | null;
  es_fijo: boolean;
  es_necesario: boolean;
  metodo_pago: PaymentMethod;
  cuotaActual?: number;
  cantidadCuotas?: number;
  reasonHint?: string;
  matchedTransactionId?: string;
  matchedDescripcion?: string;
  matchedFecha?: string;
  matchedMontoArs?: number;
}

const TAX_KEYWORDS = [
  "impuesto",
  "sello",
  "percep",
  "rg ",
  "rg.",
  "iva ",
  "comision",
  "comisión",
  "mantenimiento",
  "interes",
  "interés",
  "db.rg",
  "iibb",
  "ley 25413",
];

function parseFlexibleAmount(rawToken: string): number {
  let clean = rawToken.replace(/[^0-9.,-]/g, "");
  if (!clean) return NaN;
  clean = clean.replace(/^-/, "");

  const hasCommaDecimal = /,\d{1,2}$/.test(clean);
  if (hasCommaDecimal) {
    clean = clean.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) {
    clean = clean.replace(/\./g, "");
  } else {
    clean = clean.replace(/,/g, "");
  }
  return Number(clean);
}

function normalizeDateToken(token: string | undefined, fallbackPeriod: string): string {
  if (!token) return `${fallbackPeriod}-10`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return token;
  const slashMatch = token.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/);
  if (slashMatch) {
    const day = slashMatch[1].padStart(2, "0");
    const month = slashMatch[2].padStart(2, "0");
    const yearRaw = slashMatch[3];
    const year = yearRaw
      ? yearRaw.length === 2
        ? `20${yearRaw}`
        : yearRaw
      : fallbackPeriod.slice(0, 4);
    return `${year}-${month}-${day}`;
  }
  return `${fallbackPeriod}-10`;
}

interface MatcherCandidate {
  id: string;
  tipo: TransactionType;
  descripcion: string;
  rawDescripcion: string;
  fecha: string;
  moneda: Currency;
  montoOriginal: number;
  montoArs: number;
  isInstallment: boolean;
  cuotaActual?: number;
  cantidadCuotas?: number;
  isAdjacentPeriod?: boolean;
}

const MATCH_STOPWORDS = new Set([
  "de",
  "del",
  "la",
  "las",
  "el",
  "los",
  "en",
  "con",
  "por",
  "para",
  "pago",
  "compra",
  "consumo",
  "tarjeta",
  "cuota",
  "pesos",
  "usd",
  "ars",
]);

function normalizeMerchantText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\bcuota\s*\d+\s*(?:de|\/)\s*\d+\b/g, " ")
    .replace(/\(\s*\d+\s*\/\s*\d+\s*\)/g, " ")
    .replace(/\b\d{1,2}\s*(?:de|\/)\s*\d{1,2}\b/g, " ")
    .replace(/\b(?:merpago|mercadopago|mp|payu|dlo)\s*\*\s*/g, " ")
    .replace(/\bwww\./g, " ")
    .replace(/\.(?:com\.ar|com|net|org|ar)\b/g, " ")
    .replace(
      /\b(?:pago\s+con\s+qr|pago\s+en\s+tienda\s+fisica|transferencia\s+enviada|transferencia\s+recibida)\b/g,
      " "
    )
    .replace(/\b(?:s\.?a\.?|s\.?r\.?l\.?|s\.?a\.?s\.?)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function computeTextSimilarity(a: string, b: string): number {
  const na = normalizeMerchantText(a);
  const nb = normalizeMerchantText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) {
    return 0.88;
  }

  const tokenize = (s: string) =>
    Array.from(
      new Set(
        s
          .split(" ")
          .filter((w) => w.length >= 2 && !MATCH_STOPWORDS.has(w))
      )
    );

  const tokensA = tokenize(na);
  const tokensB = tokenize(nb);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;

  let matches = 0;
  for (const ta of tokensA) {
    const hasMatch = tokensB.some(
      (tb) =>
        ta === tb ||
        (ta.length >= 4 && tb.length >= 4 && (ta.startsWith(tb) || tb.startsWith(ta)))
    );
    if (hasMatch) matches += 1;
  }

  return matches / Math.min(tokensA.length, tokensB.length);
}

function daysBetweenIso(a: string, b: string): number {
  const ma = a.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const mb = b.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!ma || !mb) return Infinity;
  const ta = Date.UTC(Number(ma[1]), Number(ma[2]) - 1, Number(ma[3]));
  const tb = Date.UTC(Number(mb[1]), Number(mb[2]) - 1, Number(mb[3]));
  return Math.abs(ta - tb) / 86_400_000;
}

interface MatchableEntry {
  tipo: TransactionType;
  descripcion: string;
  fecha: string;
  monto: number;
  moneda: Currency;
  cuotaActual?: number;
  cantidadCuotas?: number;
}

function scoreCandidateMatch(
  entry: MatchableEntry,
  candidate: MatcherCandidate,
  currentFxRate: number
): number | null {
  if (candidate.tipo !== entry.tipo) return null;

  const entryIsMulti = Boolean(entry.cantidadCuotas && entry.cantidadCuotas > 1);
  if (entryIsMulti && candidate.isInstallment) {
    if (
      entry.cuotaActual &&
      candidate.cuotaActual &&
      entry.cuotaActual !== candidate.cuotaActual
    ) {
      return null;
    }
    if (
      entry.cantidadCuotas &&
      candidate.cantidadCuotas &&
      entry.cantidadCuotas !== candidate.cantidadCuotas
    ) {
      return null;
    }
  }

  const amountArs = toArs(entry.monto, entry.moneda, currentFxRate);
  let exactAmount = false;
  let amountDiffPct = 1;

  if (candidate.moneda === entry.moneda) {
    const diff = Math.abs(candidate.montoOriginal - entry.monto);
    exactAmount = diff <= (entry.moneda === "USD" ? 0.05 : 1);
    amountDiffPct = diff / Math.max(1, candidate.montoOriginal);
  } else {
    const diff = Math.abs(candidate.montoArs - amountArs);
    exactAmount = diff <= 2;
    amountDiffPct = diff / Math.max(1, candidate.montoArs);
  }

  if (amountDiffPct > 0.02 && Math.abs(candidate.montoArs - amountArs) > 50) {
    return null;
  }

  const textSim = computeTextSimilarity(entry.descripcion, candidate.rawDescripcion);
  const dayDiff = daysBetweenIso(entry.fecha, candidate.fecha);
  const installmentTypeMatches = entryIsMulti === candidate.isInstallment;

  if (candidate.isAdjacentPeriod) {
    if (
      entryIsMulti &&
      candidate.isInstallment &&
      entry.cuotaActual &&
      entry.cantidadCuotas &&
      entry.cuotaActual === candidate.cuotaActual &&
      entry.cantidadCuotas === candidate.cantidadCuotas &&
      exactAmount &&
      textSim >= 0.7
    ) {
      return 800;
    }
    return null;
  }

  if (!installmentTypeMatches && (textSim < 0.7 || !exactAmount)) {
    return null;
  }

  // Regla A: Re-importación / coincidencia exacta de comercio + monto
  if (
    exactAmount &&
    textSim >= 0.85 &&
    (dayDiff <= 3 || (entryIsMulti && candidate.isInstallment))
  ) {
    return 1000 + (installmentTypeMatches ? 50 : 0) - Math.min(dayDiff, 30) * 5;
  }

  // Regla B: Mismo comercio (similitud parcial) + monto cercano en ventana de fechas
  if (
    textSim >= 0.45 &&
    (exactAmount ||
      amountDiffPct <= 0.02 ||
      Math.abs(candidate.montoArs - amountArs) <= 50) &&
    (dayDiff <= 10 || (entryIsMulti && candidate.isInstallment))
  ) {
    return (
      500 +
      textSim * 200 -
      amountDiffPct * 2000 -
      Math.min(dayDiff, 30) * 3
    );
  }

  // Regla C: Carga manual con descripción genérica pero monto exacto en fecha casi igual
  if (exactAmount && dayDiff <= 2 && installmentTypeMatches) {
    return 200 - dayDiff * 20;
  }

  return null;
}

function assignBestCandidateMatches(
  entries: Array<{ index: number; entry: MatchableEntry }>,
  candidates: MatcherCandidate[],
  currentFxRate: number
): Map<number, MatcherCandidate> {
  const scoredPairs: Array<{
    entryIndex: number;
    candidate: MatcherCandidate;
    score: number;
  }> = [];

  for (const item of entries) {
    for (const candidate of candidates) {
      const score = scoreCandidateMatch(item.entry, candidate, currentFxRate);
      if (score !== null) {
        scoredPairs.push({ entryIndex: item.index, candidate, score });
      }
    }
  }

  scoredPairs.sort(
    (a, b) => b.score - a.score || a.entryIndex - b.entryIndex
  );

  const assigned = new Map<number, MatcherCandidate>();
  const usedEntries = new Set<number>();
  const usedCandidates = new Set<string>();

  for (const pair of scoredPairs) {
    if (usedEntries.has(pair.entryIndex) || usedCandidates.has(pair.candidate.id)) {
      continue;
    }
    usedEntries.add(pair.entryIndex);
    usedCandidates.add(pair.candidate.id);
    assigned.set(pair.entryIndex, pair.candidate);
  }

  return assigned;
}

function buildMatcherCandidates(params: {
  workspaceId: string;
  targetPeriod: string;
  existingTransactions: Transaction[];
  existingInstallments: Installment[];
  existingPlans: InstallmentPlan[];
  currentFxRate: number;
}): MatcherCandidate[] {
  const {
    workspaceId,
    targetPeriod,
    existingTransactions,
    existingInstallments,
    existingPlans,
    currentFxRate,
  } = params;

  const candidates: MatcherCandidate[] = [];

  for (const t of existingTransactions) {
    if (t.workspace_id !== workspaceId) continue;
    if (getEffectiveTransactionPeriod(t) !== targetPeriod) continue;
    candidates.push({
      id: t.id,
      tipo: t.tipo,
      descripcion: t.descripcion,
      rawDescripcion: t.descripcion,
      fecha: t.fecha,
      moneda: t.moneda,
      montoOriginal: t.monto,
      montoArs: toArs(t.monto, t.moneda, t.fx_rate_snapshot || currentFxRate),
      isInstallment: false,
    });
  }

  const planMap = new Map(
    existingPlans.filter((p) => p.workspace_id === workspaceId).map((p) => [p.id, p])
  );
  const prevPeriod = addMonthsToPeriod(targetPeriod, -1);
  const nextPeriod = addMonthsToPeriod(targetPeriod, 1);

  for (const inst of existingInstallments) {
    const plan = planMap.get(inst.plan_id);
    if (!plan) continue;
    const isExactPeriod = inst.periodo_resumen === targetPeriod;
    const isAdjacent =
      !isExactPeriod &&
      plan.cantidad_cuotas > 1 &&
      (inst.periodo_resumen === prevPeriod || inst.periodo_resumen === nextPeriod);
    if (!isExactPeriod && !isAdjacent) continue;

    candidates.push({
      id: inst.id,
      tipo: "EGRESO",
      descripcion: isAdjacent
        ? `${plan.descripcion} (${inst.numero_cuota}/${plan.cantidad_cuotas} — ya en ${formatPeriodLabel(inst.periodo_resumen)})`
        : `${plan.descripcion} (${inst.numero_cuota}/${plan.cantidad_cuotas})`,
      rawDescripcion: plan.descripcion,
      fecha: plan.fecha_compra,
      moneda: plan.moneda,
      montoOriginal: inst.monto_cuota,
      montoArs: toArs(
        inst.monto_cuota,
        plan.moneda,
        inst.fx_rate_snapshot ?? currentFxRate
      ),
      isInstallment: plan.cantidad_cuotas > 1,
      cuotaActual: inst.numero_cuota,
      cantidadCuotas: plan.cantidad_cuotas,
      isAdjacentPeriod: isAdjacent,
    });
  }

  return candidates;
}

export function reconcileParsedPdfEntries(params: {
  parsed: ParsedPdfStatementResult;
  workspaceId: string;
  targetPeriod: string;
  existingTransactions: Transaction[];
  existingInstallments?: Installment[];
  existingPlans?: InstallmentPlan[];
  rules: KeywordRule[];
  currentFxRate: number;
  consolidateYields?: boolean;
  consolidateTolls?: boolean;
}): ReconciledStatementLine[] {
  const {
    parsed,
    workspaceId,
    targetPeriod,
    existingTransactions,
    existingInstallments = [],
    existingPlans = [],
    rules,
    currentFxRate,
    consolidateYields = true,
    consolidateTolls = true,
  } = params;

  const effectiveEntries: Array<ParsedPdfEntry & { reasonHint?: string }> = [];

  const yieldEntries = parsed.entries.filter((e) => e.entryKind === "YIELD");
  const tollEntries = parsed.entries.filter((e) => e.entryKind === "TOLL");

  if (consolidateYields && yieldEntries.length > 0) {
    const totalYield = Number(
      yieldEntries.reduce((acc, e) => acc + e.monto, 0).toFixed(2)
    );
    const isMp = parsed.format === "MP_ACCOUNT";
    effectiveEntries.push({
      fecha: yieldEntries[yieldEntries.length - 1].fecha,
      descripcion: isMp
        ? `Rendimientos Mercado Pago (${yieldEntries.length} acreditaciones)`
        : `Rendimientos / Intereses (${yieldEntries.length} acreditaciones)`,
      monto: totalYield,
      moneda: yieldEntries[0].moneda ?? "ARS",
      tipo: "INGRESO",
      metodo_pago: isMp ? "MERCADO_PAGO" : yieldEntries[0].metodo_pago,
      entryKind: "MOVEMENT",
      reasonHint: `${yieldEntries.length} rendimientos diarios consolidados`,
    });
  }

  if (consolidateTolls && tollEntries.length > 0) {
    const totalToll = Number(
      tollEntries.reduce((acc, e) => acc + e.monto, 0).toFixed(2)
    );
    effectiveEntries.push({
      fecha: tollEntries[tollEntries.length - 1].fecha,
      descripcion: `Peajes Autopistas (${tollEntries.length} pasadas)`,
      monto: totalToll,
      moneda: "ARS",
      tipo: "EGRESO",
      metodo_pago: "MERCADO_PAGO",
      entryKind: "MOVEMENT",
      reasonHint: `${tollEntries.length} peajes diarios consolidados`,
    });
  }

  for (const e of parsed.entries) {
    if (e.entryKind === "YIELD" && consolidateYields) continue;
    if (e.entryKind === "TOLL" && consolidateTolls) continue;
    effectiveEntries.push(e);
  }

  const candidates = buildMatcherCandidates({
    workspaceId,
    targetPeriod,
    existingTransactions,
    existingInstallments,
    existingPlans,
    currentFxRate,
  });

  const matchableEntries = effectiveEntries
    .map((entry, idx) => ({ index: idx, entry }))
    .filter(
      ({ entry }) =>
        entry.entryKind !== "TAX_FEE" &&
        entry.entryKind !== "TAX_CREDIT" &&
        entry.entryKind !== "SELF_TRANSFER" &&
        entry.entryKind !== "CARD_PAYMENT"
    );

  const matchedByIndex = assignBestCandidateMatches(
    matchableEntries,
    candidates,
    currentFxRate
  );

  return effectiveEntries.map((entry, idx) => {
    const uid = `pdf-${idx}-${entry.fecha}`;

    if (entry.entryKind === "TAX_FEE" || entry.entryKind === "TAX_CREDIT") {
      return {
        id: uid,
        fecha: entry.fecha,
        descripcion: entry.descripcion,
        monto: entry.monto,
        moneda: entry.moneda,
        tipo: entry.entryKind === "TAX_CREDIT" ? "INGRESO" : "EGRESO",
        status: "TAX_FEE",
        includeTaxInCardOverride: true,
        category_id: null,
        es_fijo: true,
        es_necesario: true,
        metodo_pago: entry.metodo_pago,
        reasonHint:
          entry.entryKind === "TAX_CREDIT"
            ? "Devolución/crédito fiscal del resumen (se descuenta)"
            : "Impuesto o cargo del resumen",
      };
    }

    if (entry.entryKind === "SELF_TRANSFER") {
      return {
        id: uid,
        fecha: entry.fecha,
        descripcion: entry.descripcion,
        monto: entry.monto,
        moneda: entry.moneda,
        tipo: entry.tipo,
        status: "SELF_TRANSFER",
        includeTaxInCardOverride: false,
        category_id: null,
        es_fijo: false,
        es_necesario: true,
        metodo_pago: entry.metodo_pago,
        reasonHint: "Transferencia propia / Fondeo interno (evita duplicar ingresos)",
      };
    }

    if (entry.entryKind === "CARD_PAYMENT") {
      return {
        id: uid,
        fecha: entry.fecha,
        descripcion: entry.descripcion,
        monto: entry.monto,
        moneda: entry.moneda,
        tipo: entry.tipo,
        status: "CARD_PAYMENT",
        includeTaxInCardOverride: false,
        category_id: null,
        es_fijo: true,
        es_necesario: true,
        metodo_pago: entry.metodo_pago,
        reasonHint: "Pago de resumen tarjeta (evita duplicar compras ya cargadas)",
      };
    }

    const match = matchedByIndex.get(idx);

    const rule = applyKeywordRules(entry.descripcion, rules, workspaceId);

    return {
      id: uid,
      fecha: entry.fecha,
      descripcion: entry.descripcion,
      monto: entry.monto,
      moneda: entry.moneda,
      tipo: entry.tipo,
      status: match ? "MATCHED" : "NEW",
      includeTaxInCardOverride: false,
      category_id:
        rule?.category_id ??
        (entry.tipo === "INGRESO" ? "cat-sueldo" : null),
      es_fijo: rule?.es_fijo ?? Boolean(entry.cuotaActual),
      es_necesario: rule?.es_necesario ?? true,
      metodo_pago: entry.metodo_pago,
      cuotaActual: entry.cuotaActual,
      cantidadCuotas: entry.cantidadCuotas,
      reasonHint:
        entry.reasonHint ??
        (/retiro de dinero|extracc?i[oó]n|dep[oó]sito de efectivo/i.test(
          entry.descripcion
        )
          ? "Movimiento de efectivo (ignorá si ya usás Arqueo)"
          : undefined),
      matchedTransactionId: match?.id,
      matchedDescripcion: match?.descripcion,
      matchedFecha: match?.fecha,
      matchedMontoArs: match ? Math.round(match.montoArs) : undefined,
    };
  });
}

export function parseAndReconcileStatement(params: {
  rawText: string;
  workspaceId: string;
  targetPeriod: string; // YYYY-MM
  defaultPaymentMethod: PaymentMethod;
  existingTransactions: Transaction[];
  existingInstallments?: Installment[];
  existingPlans?: InstallmentPlan[];
  rules: KeywordRule[];
  currentFxRate: number;
}): ReconciledStatementLine[] {
  const {
    rawText,
    workspaceId,
    targetPeriod,
    defaultPaymentMethod,
    existingTransactions,
    existingInstallments = [],
    existingPlans = [],
    rules,
    currentFxRate,
  } = params;

  const candidates = buildMatcherCandidates({
    workspaceId,
    targetPeriod,
    existingTransactions,
    existingInstallments,
    existingPlans,
    currentFxRate,
  });

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  interface RawParsedTextRow {
    idx: number;
    fecha: string;
    descripcion: string;
    monto: number;
    moneda: Currency;
    isTax: boolean;
  }

  const rawRows: RawParsedTextRow[] = [];

  lines.forEach((line, idx) => {
    if (/^(fecha|date|detalle|descripcion|concepto)/i.test(line)) return;

    let fecha = `${targetPeriod}-10`;
    let descripcion = line;
    let monto = NaN;
    let moneda: Currency = /\b(usd|u\$s)\b/i.test(line) ? "USD" : "ARS";

    const delimiter = line.includes(";")
      ? ";"
      : line.includes("\t")
        ? "\t"
        : line.includes("|")
          ? "|"
          : null;

    if (delimiter) {
      const parts = line.split(delimiter).map((p) => p.trim());
      if (parts.length >= 2) {
        const datePart = parts.find((p) =>
          /^\d{4}-\d{2}-\d{2}$|^\d{1,2}[/-]\d{1,2}/.test(p)
        );
        if (datePart) fecha = normalizeDateToken(datePart, targetPeriod);
        const amountPart = [...parts]
          .reverse()
          .find((p) => /\d/.test(p) && p !== datePart);
        if (amountPart) monto = parseFlexibleAmount(amountPart);
        const descParts = parts.filter((p) => p !== datePart && p !== amountPart);
        descripcion = descParts.join(" ").trim() || "Movimiento importado";
      }
    } else {
      const dateMatch = line.match(
        /^(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?)\s+(.+)$/
      );
      let rest = line;
      if (dateMatch) {
        fecha = normalizeDateToken(dateMatch[1], targetPeriod);
        rest = dateMatch[2];
      }
      const amountMatch = rest.match(/(-?\s*(?:usd|u\$s|\$)?\s*[\d.,]+)\s*$/i);
      if (amountMatch) {
        if (/\b(usd|u\$s)\b/i.test(amountMatch[1])) moneda = "USD";
        monto = parseFlexibleAmount(amountMatch[1]);
        descripcion = rest.slice(0, amountMatch.index).trim();
      }
    }

    if (!Number.isFinite(monto) || monto <= 0 || !descripcion) return;

    const lowerDesc = descripcion.toLowerCase();
    const isTax = TAX_KEYWORDS.some((kw) => lowerDesc.includes(kw));
    rawRows.push({ idx, fecha, descripcion, monto, moneda, isTax });
  });

  const nonTaxMatchables = rawRows
    .map((row, rowIdx) => ({ row, rowIdx }))
    .filter(({ row }) => !row.isTax)
    .map(({ row, rowIdx }) => ({
      index: rowIdx,
      entry: {
        tipo: "EGRESO" as const,
        fecha: row.fecha,
        descripcion: row.descripcion,
        monto: row.monto,
        moneda: row.moneda,
      },
    }));

  const matchedByRowIdx = assignBestCandidateMatches(
    nonTaxMatchables,
    candidates,
    currentFxRate
  );

  return rawRows.map((row, rowIdx) => {
    if (row.isTax) {
      return {
        id: `rec-${row.idx}-${Date.now()}`,
        fecha: row.fecha,
        descripcion: row.descripcion,
        monto: row.monto,
        moneda: row.moneda,
        tipo: "EGRESO",
        status: "TAX_FEE",
        includeTaxInCardOverride: true,
        category_id: null,
        es_fijo: true,
        es_necesario: true,
        metodo_pago: defaultPaymentMethod,
      };
    }

    const match = matchedByRowIdx.get(rowIdx);
    const rule = applyKeywordRules(row.descripcion, rules, workspaceId);

    return {
      id: `rec-${row.idx}-${Date.now()}`,
      fecha: row.fecha,
      descripcion: row.descripcion,
      monto: row.monto,
      moneda: row.moneda,
      tipo: "EGRESO",
      status: match ? "MATCHED" : "NEW",
      includeTaxInCardOverride: false,
      category_id: rule?.category_id ?? null,
      es_fijo: rule?.es_fijo ?? false,
      es_necesario: rule?.es_necesario ?? true,
      metodo_pago: defaultPaymentMethod,
      matchedTransactionId: match?.id,
      matchedDescripcion: match?.descripcion,
      matchedFecha: match?.fecha,
      matchedMontoArs: match ? Math.round(match.montoArs) : undefined,
    };
  });
}

export function buildSampleStatementForPeriod(period: string): string {
  const [year, month] = period.split("-");
  const mm = month || "11";
  const yyyy = year || "2026";
  return `05/${mm}/${yyyy};Prepaga y Obra Social;$168.000
09/${mm}/${yyyy};Farmacity Vitaminas y Remedios;$32.400
10/${mm}/${yyyy};PedidosYa Cena;$54.000
12/${mm}/${yyyy};Alimento Gatos Balanceado 15kg;$35.500
14/${mm}/${yyyy};YPF Estación de Servicio;$48.200
15/${mm}/${yyyy};Impuesto de Sellos y Cargo Resumen;$6.850`;
}

export const SAMPLE_STATEMENT_TEXT = buildSampleStatementForPeriod("2026-11");
