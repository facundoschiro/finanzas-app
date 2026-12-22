import type { FinanceStateSnapshot } from "@/lib/demo-data";
import type { MovementTipoFilter } from "@/lib/finance/movement-sorting";
import type { ReconciledStatementLine } from "@/lib/finance/statement-reconciler";
import type {
  calculateCashWalletBalance,
  calculateCoupleReimbursements,
  calculateHouseholdFund,
  getHistoricalUsdSeries,
} from "@/lib/finance/budget";
import type { calculateFutureCommitmentsWithFixed } from "@/lib/finance/fixed-commitments";
import type { getFutureCardCommitments } from "@/lib/finance/installments";
import type {
  Category,
  CreditCard,
  Currency,
  ExchangeRate,
  ExchangeRateType,
  FundOrigin,
  FutureInstallmentReleasePoint,
  PaymentMethod,
  RecurringTemplate,
  ReimbursementMode,
  SavingsDistributionSlice,
  SavingsGoal,
  SavingsGoalType,
  Transaction,
  TransactionStatus,
  TransactionType,
  UnifiedBudgetSummary,
  Workspace,
  WorkspaceSavingsSummary,
} from "@/types/finance";

export const DEMO_STORAGE_KEY = "finanzas_local_v1";
export const LEGACY_DEMO_KEYS = [
  "finanzas_pareja_demo_v1",
  "finanzas_pareja_demo_v2",
  "finanzas_pareja_demo_v3",
  "finanzas_pareja_demo_v4",
];
export const THEME_STORAGE_KEY = "finanzas_theme";
export const SKIPPED_SAVINGS_RESERVE_STORAGE_KEY = "finanzas_skipped_savings_reserve_v1";

export type AppTheme = "light" | "dark";
export type NavTab =
  | "dashboard"
  | "savings"
  | "history"
  | "transactions"
  | "cards"
  | "telegram"
  | "settings";

export type QuadrantFilter =
  | "ALL"
  | "FIJO_NECESARIO"
  | "FIJO_EVITABLE"
  | "VAR_NECESARIO"
  | "VAR_EVITABLE";

const LEGACY_FAKE_SEED_VENTAS = new Set([
  1050, 1080, 1105, 1140, 1165, 1185, 1215, 1030, 1198,
]);

export function isLegacyFakeSeedRate(r: ExchangeRate): boolean {
  const day = r.fecha.slice(8, 10);
  return (
    (day === "13" || day === "15") &&
    LEGACY_FAKE_SEED_VENTAS.has(Math.round(r.venta))
  );
}

export function normalizeDemoSnapshot(
  snapshot: FinanceStateSnapshot
): FinanceStateSnapshot {
  const normalizedGoals: SavingsGoal[] = (snapshot.savingsGoals ?? []).map((g) => ({
    ...g,
    tipo_meta: g.tipo_meta ?? ("OBJETIVO_FIJO" as SavingsGoalType),
    porcentaje_asignacion: g.porcentaje_asignacion ?? 0,
    monto_usado: g.monto_usado ?? 0,
  }));

  return {
    ...snapshot,
    exchangeRates: (snapshot.exchangeRates ?? []).filter(
      (r) => !isLegacyFakeSeedRate(r)
    ),
    inflationRates: snapshot.inflationRates ?? [],
    recurringTemplates: snapshot.recurringTemplates ?? [],
    cardStatementOverrides: snapshot.cardStatementOverrides ?? [],
    savingsGoals: normalizedGoals,
  };
}

export interface AddTransactionInput {
  workspaceId?: string;
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  fx_rate_snapshot?: number;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  fecha: string;
  periodo_presupuestario?: string | null;
  saveAsRecurring?: boolean;
  estado?: TransactionStatus;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
  savingsAllocation?: {
    mode: "AUTO_PCT" | "SINGLE_GOAL" | "UNASSIGNED";
    goalId?: string;
  };
  autoSaveFromIncome?: {
    enabled: boolean;
    pct: number;
    allocationMode?: "AUTO_PCT" | "SINGLE_GOAL" | "UNASSIGNED";
    goalId?: string;
  };
}

export interface QuickTxPreset {
  tipo?: TransactionType;
  metodoPago?: PaymentMethod;
  cardId?: string;
}

export interface SuccessToastMessage {
  message: string;
  actionLabel?: string;
  actionPeriod?: string;
  actionTab?: NavTab;
  onAction?: () => void;
}

export interface AddInstallmentPlanInput {
  card_id: string;
  descripcion: string;
  monto_total: number;
  moneda: Currency;
  cantidad_cuotas: number;
  fecha_compra: string;
  es_fijo?: boolean;
  es_necesario: boolean;
  category_id: string | null;
  first_period_override?: string;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}

export interface UpdateTransactionInput {
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  fx_rate_snapshot?: number;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  fecha: string;
  periodo_presupuestario?: string | null;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}

export interface UpdateInstallmentPlanInput {
  card_id: string;
  descripcion: string;
  monto_total: number;
  moneda: Currency;
  cantidad_cuotas: number;
  fecha_compra: string;
  first_period: string;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  origen_fondos?: FundOrigin | null;
  modo_reintegro?: ReimbursementMode;
}

export interface FinanceContextValue {
  state: FinanceStateSnapshot;
  activeWorkspace: Workspace;
  activeWorkspaceId: string;
  setActiveWorkspaceId: (id: string) => void;
  selectedPeriod: string;
  setSelectedPeriod: (period: string) => void;
  displayCurrency: Currency;
  setDisplayCurrency: (currency: Currency) => void;
  theme: AppTheme;
  toggleTheme: () => void;
  activeNavTab: NavTab;
  setActiveNavTab: (tab: NavTab) => void;
  transactionsTipoFilter: MovementTipoFilter;
  setTransactionsTipoFilter: (tipo: MovementTipoFilter) => void;
  transactionsQuadrantFilter: QuadrantFilter;
  setTransactionsQuadrantFilter: (q: QuadrantFilter) => void;
  transactionsCategoryFilter: string;
  setTransactionsCategoryFilter: (categoryId: string) => void;
  navigateToTransactionsWithQuadrant: (q: QuadrantFilter) => void;
  navigateToTransactionsWithFilter: (filter: {
    quadrant?: QuadrantFilter;
    category?: string;
    tipo?: MovementTipoFilter;
  }) => void;
  reconcileModalOpen: boolean;
  reconcileInitialSource: "CREDIT_CARD" | "MERCADO_PAGO";
  openReconcileModal: (source?: "CREDIT_CARD" | "MERCADO_PAGO") => void;
  closeReconcileModal: () => void;
  quickTxModalOpen: boolean;
  quickTxPreset: QuickTxPreset | null;
  openQuickTxModal: (preset?: QuickTxPreset) => void;
  closeQuickTxModal: () => void;
  lastSuccessToast: SuccessToastMessage | null;
  showSuccessToast: (toast: SuccessToastMessage) => void;
  clearSuccessToast: () => void;
  beltTighteningMode: boolean;
  setBeltTighteningMode: (val: boolean) => void;
  isSavingsReserveSkipped: boolean;
  setSavingsReserveSkippedForPeriod: (
    skipped: boolean,
    period?: string,
    workspaceId?: string
  ) => void;
  latestRatesMap: Record<ExchangeRateType, number>;
  currentFxRate: number;
  ratesLoading: boolean;
  refreshLiveRates: (showFeedback?: boolean) => Promise<void>;
  updateTransactionFxRate: (txId: string, newRate: number) => Promise<void>;
  syncPeriodUsdRates: (
    period: string,
    newRate: number,
    workspaceId?: string
  ) => Promise<number>;
  inflationLoading: boolean;
  refreshInflationRates: () => Promise<void>;
  upsertInflationRate: (periodo: string, ipc_mensual_pct: number) => Promise<void>;
  budgetSummary: UnifiedBudgetSummary;
  reimbursements: ReturnType<typeof calculateCoupleReimbursements>;
  householdFund: ReturnType<typeof calculateHouseholdFund>;
  savingsSummary: WorkspaceSavingsSummary;
  cashWallet: ReturnType<typeof calculateCashWalletBalance>;
  futureCommitments: ReturnType<typeof getFutureCardCommitments>;
  futureCommitmentsWithFixed: ReturnType<
    typeof calculateFutureCommitmentsWithFixed
  >;
  futureInstallmentReleases: FutureInstallmentReleasePoint[];
  historicalUsdSeries: ReturnType<typeof getHistoricalUsdSeries>;
  lastAlertMessage: string | null;
  clearAlertMessage: () => void;
  addTransaction: (input: AddTransactionInput) => Promise<Transaction | null>;
  updateTransaction: (
    txId: string,
    input: UpdateTransactionInput
  ) => Promise<{ ok: boolean; error?: string }>;
  toggleTransactionFijo: (txId: string) => Promise<void>;
  toggleTransactionNecesario: (txId: string) => Promise<void>;
  toggleInstallmentPlanFijo: (planId: string) => Promise<void>;
  toggleInstallmentPlanNecesario: (planId: string) => Promise<void>;
  updateTransactionCategory: (txId: string, categoryId: string | null) => Promise<void>;
  updateInstallmentPlanCategory: (planId: string, categoryId: string | null) => Promise<void>;
  updateInstallmentPlan: (
    planId: string,
    input: UpdateInstallmentPlanInput
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteTransaction: (txId: string) => Promise<void>;
  clearTransactionsBulk: (params: {
    transactionIds: string[];
    planIds?: string[];
    overrideIds?: string[];
    includePeriodCardItems?: { period: string };
  }) => Promise<{ deletedTransactions: number; deletedPlans: number }>;
  confirmPendingTransaction: (txId: string, newMonto?: number) => Promise<void>;
  createSharedContribution: (params: {
    monto: number;
    moneda: Currency;
    descripcion?: string;
  }) => Promise<void>;
  reconcileCashWallet: (
    actualPhysicalArs: number,
    workspaceId?: string
  ) => Promise<{
    adjusted: boolean;
    differenceArs: number;
  }>;
  addCreditCard: (input: {
    nombre: string;
    dia_cierre_habitual: number;
    dia_vencimiento_habitual: number;
  }) => Promise<void>;
  updateCreditCard: (
    cardId: string,
    patch: Partial<
      Pick<CreditCard, "nombre" | "dia_cierre_habitual" | "dia_vencimiento_habitual">
    >
  ) => Promise<void>;
  deleteCreditCard: (cardId: string) => Promise<void>;
  upsertCardStatementOverride: (input: {
    card_id: string;
    periodo: string;
    fecha_cierre_real: string | null;
    fecha_vencimiento_real: string | null;
    impuestos_resumen_ars: number;
  }) => Promise<void>;
  addInstallmentPlan: (input: AddInstallmentPlanInput) => Promise<void>;
  deleteInstallmentPlan: (planId: string) => Promise<void>;
  markStatementPaid: (cardId: string, period: string) => Promise<void>;
  addRecurringTemplate: (input: {
    tipo: TransactionType;
    descripcion: string;
    monto: number;
    moneda: Currency;
    category_id: string | null;
    metodo_pago: PaymentMethod;
    es_necesario: boolean;
    dia_habitual: number;
    workspaceId?: string;
  }) => Promise<void>;
  updateRecurringTemplate: (
    templateId: string,
    patch: Partial<RecurringTemplate>
  ) => Promise<void>;
  deleteRecurringTemplate: (templateId: string) => Promise<void>;
  confirmRecurringTemplateForPeriod: (params: {
    templateId: string;
    period: string;
    customMonto?: number;
    updateBaseAmount?: boolean;
    autoSavePct?: number;
    autoSaveAllocMode?: "AUTO_PCT" | "UNASSIGNED";
  }) => Promise<void>;
  importReconciledStatementItems: (params: {
    cardId?: string;
    period: string;
    closingDate?: string | null;
    dueDate?: string | null;
    newLines: ReconciledStatementLine[];
    taxLines: ReconciledStatementLine[];
  }) => Promise<{ ok: boolean; importedCount: number; taxAddedArs: number; error?: string }>;
  settleReimbursements: () => Promise<void>;
  addSavingsGoal: (input: {
    nombre: string;
    tipo_meta?: SavingsGoalType;
    monto_objetivo: number | null;
    monto_asignado: number;
    moneda: Currency;
    porcentaje_asignacion?: number;
    icono?: string;
    color?: string;
  }) => Promise<void>;
  updateSavingsGoal: (
    goalId: string,
    patch: Partial<
      Pick<
        SavingsGoal,
        | "nombre"
        | "tipo_meta"
        | "monto_objetivo"
        | "moneda"
        | "porcentaje_asignacion"
        | "icono"
        | "color"
        | "completada"
      >
    >
  ) => Promise<void>;
  deleteSavingsGoal: (goalId: string) => Promise<void>;
  allocateToSavingsGoal: (goalId: string, delta: number) => Promise<void>;
  withdrawFromSavingsGoal: (
    goalId: string,
    amount: number,
    mode: "USE" | "RELEASE",
    markCompleted?: boolean
  ) => Promise<void>;
  transferBetweenSavingsGoals: (
    fromGoalId: string,
    toGoalId: string,
    amountInFromCurrency: number
  ) => Promise<void>;
  distributeSavingsByPercentages: (
    amount: number,
    currency: Currency
  ) => Promise<SavingsDistributionSlice[]>;
  allocateSavingsManually: (
    entries: Array<{ goalId: string; amountInGoalCurrency: number }>
  ) => Promise<number>;
  updateWorkspaceConfig: (patch: Partial<Workspace>) => Promise<void>;
  updateMemberContributionPct: (memberId: string, pct: number) => Promise<void>;
  updateProfileTelegramId: (telegramChatId: string) => Promise<void>;
  addKeywordRule: (input: {
    palabra_clave: string;
    category_id: string;
    es_fijo: boolean;
    es_necesario: boolean;
  }) => Promise<void>;
  deleteKeywordRule: (ruleId: string) => Promise<void>;
  addCategory: (input: {
    nombre: string;
    color: string;
    es_fijo_default?: boolean;
    es_necesario_default?: boolean;
  }) => Promise<Category | null>;
  deleteCategory: (categoryId: string) => Promise<void>;
  refreshCloudState: () => Promise<void>;
  createSharedWorkspace: (
    nombre: string,
    porcentajeAporte?: number
  ) => Promise<{ ok: boolean; error?: string; workspace?: Workspace }>;
  joinSharedWorkspace: (
    inviteCode: string
  ) => Promise<{ ok: boolean; error?: string }>;
  regenerateInviteCode: (
    workspaceId: string
  ) => Promise<{ ok: boolean; code?: string; error?: string }>;
  leaveSharedWorkspace: (
    workspaceId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  removeWorkspaceMember: (
    workspaceId: string,
    memberUserId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  importLocalBackupToCloud: (
    snapshot: unknown,
    options?: { importShared?: boolean }
  ) => Promise<{
    ok: boolean;
    error?: string;
    counts?: Record<string, number>;
  }>;
  signOutAccount: () => Promise<void>;
  resetDemoData: () => void;
}
