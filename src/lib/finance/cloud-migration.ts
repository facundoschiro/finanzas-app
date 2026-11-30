import { z } from "zod";
import type { FinanceStateSnapshot } from "@/lib/demo-data";

export interface LocalBackupSummary {
  totalTransactions: number;
  personalTransactions: number;
  sharedTransactions: number;
  creditCards: number;
  installmentPlans: number;
  installments: number;
  savingsGoals: number;
  recurringTemplates: number;
  keywordRules: number;
  customCategories: number;
  cardStatementOverrides: number;
  sharedName: string | null;
  hasSharedData: boolean;
  hasAnyData: boolean;
}

const WorkspaceSchema = z.object({
  id: z.string().min(1),
  nombre: z.string().min(1),
  tipo: z.enum(["PERSONAL", "SHARED"]),
  moneda_principal: z.enum(["ARS", "USD"]).default("ARS"),
  tipo_dolar_referencia: z
    .enum(["MEP", "BLUE", "OFICIAL", "CRIPTO"])
    .default("MEP"),
  telegram_chat_id: z.string().nullable().optional().default(null),
  invite_code: z.string().nullable().optional().default(null),
  pct_ahorro: z.number().min(0).max(100).default(20),
  pct_necesarios: z.number().min(0).max(100).default(50),
  pct_evitables: z.number().min(0).max(100).default(30),
  porcentaje_aporte_default: z.number().min(0).max(100).default(50),
});

const BackupSnapshotSchema = z.object({
  workspaces: z.array(WorkspaceSchema).min(1),
  categories: z.array(z.any()).default([]),
  transactions: z.array(z.any()).default([]),
  creditCards: z.array(z.any()).default([]),
  installmentPlans: z.array(z.any()).default([]),
  installments: z.array(z.any()).default([]),
  exchangeRates: z.array(z.any()).default([]),
  keywordRules: z.array(z.any()).default([]),
  savingsGoals: z.array(z.any()).default([]),
  inflationRates: z.array(z.any()).default([]),
  recurringTemplates: z.array(z.any()).default([]),
  cardStatementOverrides: z.array(z.any()).default([]),
});

export function normalizeCategoryNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function summarizeLocalBackup(
  snapshot: FinanceStateSnapshot
): LocalBackupSummary {
  const personalWsIds = new Set(
    snapshot.workspaces.filter((w) => w.tipo === "PERSONAL").map((w) => w.id)
  );
  const sharedWs = snapshot.workspaces.find((w) => w.tipo === "SHARED") ?? null;
  const sharedWsIds = new Set(
    snapshot.workspaces.filter((w) => w.tipo === "SHARED").map((w) => w.id)
  );

  const personalTransactions = (snapshot.transactions ?? []).filter((t) =>
    personalWsIds.has(t.workspace_id)
  ).length;
  const sharedTransactions = (snapshot.transactions ?? []).filter((t) =>
    sharedWsIds.has(t.workspace_id)
  ).length;

  const sharedHasExtra =
    (snapshot.creditCards ?? []).some((c) => sharedWsIds.has(c.workspace_id)) ||
    (snapshot.installmentPlans ?? []).some((p) =>
      sharedWsIds.has(p.workspace_id)
    ) ||
    (snapshot.savingsGoals ?? []).some((g) => sharedWsIds.has(g.workspace_id)) ||
    (snapshot.recurringTemplates ?? []).some((r) =>
      sharedWsIds.has(r.workspace_id)
    );

  const customCategories = (snapshot.categories ?? []).filter(
    (c) => c.workspace_id !== null
  ).length;

  const totalTransactions = (snapshot.transactions ?? []).length;
  const creditCards = (snapshot.creditCards ?? []).length;
  const installmentPlans = (snapshot.installmentPlans ?? []).length;
  const installments = (snapshot.installments ?? []).length;
  const savingsGoals = (snapshot.savingsGoals ?? []).length;
  const recurringTemplates = (snapshot.recurringTemplates ?? []).length;
  const keywordRules = (snapshot.keywordRules ?? []).length;
  const cardStatementOverrides = (snapshot.cardStatementOverrides ?? []).length;

  const hasAnyData =
    totalTransactions > 0 ||
    creditCards > 0 ||
    installmentPlans > 0 ||
    savingsGoals > 0 ||
    recurringTemplates > 0 ||
    cardStatementOverrides > 0;

  return {
    totalTransactions,
    personalTransactions,
    sharedTransactions,
    creditCards,
    installmentPlans,
    installments,
    savingsGoals,
    recurringTemplates,
    keywordRules,
    customCategories,
    cardStatementOverrides,
    sharedName: sharedWs?.nombre ?? null,
    hasSharedData: sharedTransactions > 0 || sharedHasExtra,
    hasAnyData,
  };
}

export function parseAndValidateLocalBackup(raw: string | unknown):
  | { ok: true; snapshot: FinanceStateSnapshot; summary: LocalBackupSummary }
  | { ok: false; error: string } {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      return {
        ok: false,
        error: "El archivo o respaldo JSON no tiene un formato válido.",
      };
    }
  }

  const parsed = BackupSnapshotSchema.safeParse(obj);
  if (!parsed.success) {
    return {
      ok: false,
      error: "El respaldo no contiene la estructura esperada de Bitácora Financiera.",
    };
  }

  const normalizedSnapshot: FinanceStateSnapshot = {
    mode: "demo",
    currentUser: {
      id: "local-user",
      nombre: "Usuario",
      email: "local@finanzas.app",
      telegram_chat_id: null,
    },
    workspaces: parsed.data.workspaces,
    members: [],
    categories: parsed.data.categories,
    transactions: parsed.data.transactions,
    creditCards: parsed.data.creditCards,
    installmentPlans: parsed.data.installmentPlans,
    installments: parsed.data.installments,
    exchangeRates: parsed.data.exchangeRates,
    keywordRules: parsed.data.keywordRules,
    savingsGoals: parsed.data.savingsGoals,
    inflationRates: parsed.data.inflationRates,
    recurringTemplates: parsed.data.recurringTemplates,
    cardStatementOverrides: parsed.data.cardStatementOverrides,
  };

  return {
    ok: true,
    snapshot: normalizedSnapshot,
    summary: summarizeLocalBackup(normalizedSnapshot),
  };
}
