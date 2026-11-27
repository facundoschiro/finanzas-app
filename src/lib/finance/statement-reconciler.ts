import { applyKeywordRules, toArs } from "@/lib/finance/budget";
import type {
  ParsedPdfEntry,
  ParsedPdfStatementResult,
} from "@/lib/finance/pdf-statement-parser";
import { getEffectiveTransactionPeriod } from "@/lib/utils";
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

function buildMatcherCandidates(params: {
  workspaceId: string;
  targetPeriod: string;
  existingTransactions: Transaction[];
  existingInstallments: Installment[];
  existingPlans: InstallmentPlan[];
  currentFxRate: number;
}) {
  const {
    workspaceId,
    targetPeriod,
    existingTransactions,
    existingInstallments,
    existingPlans,
    currentFxRate,
  } = params;

  const candidates: Array<{
    id: string;
    tipo: TransactionType;
    descripcion: string;
    fecha: string;
    montoArs: number;
  }> = [];

  for (const t of existingTransactions) {
    if (t.workspace_id !== workspaceId) continue;
    if (getEffectiveTransactionPeriod(t) !== targetPeriod) continue;
    candidates.push({
      id: t.id,
      tipo: t.tipo,
      descripcion: t.descripcion,
      fecha: t.fecha,
      montoArs: toArs(t.monto, t.moneda, t.fx_rate_snapshot || currentFxRate),
    });
  }

  const planMap = new Map(
    existingPlans.filter((p) => p.workspace_id === workspaceId).map((p) => [p.id, p])
  );
  for (const inst of existingInstallments) {
    if (inst.periodo_resumen !== targetPeriod) continue;
    const plan = planMap.get(inst.plan_id);
    if (!plan) continue;
    candidates.push({
      id: inst.id,
      tipo: "EGRESO",
      descripcion: `${plan.descripcion} (${inst.numero_cuota}/${plan.cantidad_cuotas})`,
      fecha: plan.fecha_compra,
      montoArs: toArs(
        inst.monto_cuota,
        plan.moneda,
        inst.fx_rate_snapshot ?? currentFxRate
      ),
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
  const usedMatchIds = new Set<string>();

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

    const amountArs = toArs(entry.monto, entry.moneda, currentFxRate);
    const match = candidates.find((c) => {
      if (usedMatchIds.has(c.id)) return false;
      if (c.tipo !== entry.tipo) return false;
      const tolerance = Math.max(50, c.montoArs * 0.02);
      return Math.abs(c.montoArs - amountArs) <= tolerance;
    });

    if (match) {
      usedMatchIds.add(match.id);
    }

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

  const usedMatchIds = new Set<string>();
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: ReconciledStatementLine[] = [];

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
    const amountArs = toArs(monto, moneda, currentFxRate);

    if (isTax) {
      parsed.push({
        id: `rec-${idx}-${Date.now()}`,
        fecha,
        descripcion,
        monto,
        moneda,
        tipo: "EGRESO",
        status: "TAX_FEE",
        includeTaxInCardOverride: true,
        category_id: null,
        es_fijo: true,
        es_necesario: true,
        metodo_pago: defaultPaymentMethod,
      });
      return;
    }

    const match = candidates.find((c) => {
      if (usedMatchIds.has(c.id)) return false;
      if (c.tipo !== "EGRESO") return false;
      const tolerance = Math.max(50, c.montoArs * 0.02);
      return Math.abs(c.montoArs - amountArs) <= tolerance;
    });

    if (match) {
      usedMatchIds.add(match.id);
    }

    const rule = applyKeywordRules(descripcion, rules, workspaceId);

    parsed.push({
      id: `rec-${idx}-${Date.now()}`,
      fecha,
      descripcion,
      monto,
      moneda,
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
    });
  });

  return parsed;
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
