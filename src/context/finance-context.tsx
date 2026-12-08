"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  confirmPendingTransactionAction,
  createInstallmentPlanAction,
  createSharedContributionAction,
  createSharedWorkspaceAction,
  createTransactionAction,
  importLocalBackupAction,
  importReconciledStatementAction,
  joinSharedWorkspaceAction,
  leaveSharedWorkspaceAction,
  markStatementPaidAction,
  reconcileCashWalletAction,
  regenerateInviteCodeAction,
  reloadCloudDataAction,
  removeWorkspaceMemberAction,
  settleReimbursementsAction,
  updateInstallmentPlanAction,
  updateTransactionAction,
} from "@/actions/finance-actions";
import { buildCleanStateSnapshot, type FinanceStateSnapshot } from "@/lib/demo-data";
import {
  applyKeywordRules,
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateCoupleReimbursements,
  calculateHouseholdFund,
  calculateUnifiedBudget,
  getHistoricalUsdSeries,
  toArs,
} from "@/lib/finance/budget";
import {
  DEFAULT_FALLBACK_RATES,
  getLatestExchangeRate,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import {
  generateInstallments,
  getFutureCardCommitments,
  getFutureInstallmentReleases,
  rebuildInstallmentsForPlanEdit,
  suggestFirstStatementPeriod,
} from "@/lib/finance/installments";
import { calculateFutureCommitmentsWithFixed } from "@/lib/finance/fixed-commitments";
import {
  calculateProportionalDistribution,
  calculateWorkspaceSavingsSummary,
  convertGoalCurrency,
} from "@/lib/finance/savings";
import type { MovementTipoFilter } from "@/lib/finance/movement-sorting";
import {
  partitionStatementLinesForImport,
  type ReconciledStatementLine,
} from "@/lib/finance/statement-reconciler";
import { createClient } from "@/lib/supabase/client";
import {
  addMonthsToPeriod,
  getCurrentPeriod,
  getEffectiveTransactionPeriod,
  getTodayIso,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  Category,
  CreditCard,
  Currency,
  ExchangeRate,
  ExchangeRateType,
  FundOrigin,
  FutureInstallmentReleasePoint,
  InflationRate,
  Installment,
  InstallmentPlan,
  KeywordRule,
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

const DEMO_STORAGE_KEY = "finanzas_local_v1";
const LEGACY_DEMO_KEYS = [
  "finanzas_pareja_demo_v1",
  "finanzas_pareja_demo_v2",
  "finanzas_pareja_demo_v3",
  "finanzas_pareja_demo_v4",
];
const THEME_STORAGE_KEY = "finanzas_theme";
const SKIPPED_SAVINGS_RESERVE_STORAGE_KEY = "finanzas_skipped_savings_reserve_v1";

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

function isLegacyFakeSeedRate(r: ExchangeRate): boolean {
  const day = r.fecha.slice(8, 10);
  return (
    (day === "13" || day === "15") &&
    LEGACY_FAKE_SEED_VENTAS.has(Math.round(r.venta))
  );
}

function normalizeDemoSnapshot(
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

interface FinanceContextValue {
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
  // Mutaciones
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

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({
  initialData,
  children,
}: {
  initialData: FinanceStateSnapshot | null;
  children: React.ReactNode;
}) {
  const [state, setState] = useState<FinanceStateSnapshot>(() => {
    if (initialData) {
      return {
        ...initialData,
        inflationRates: initialData.inflationRates ?? [],
        recurringTemplates: initialData.recurringTemplates ?? [],
        cardStatementOverrides: initialData.cardStatementOverrides ?? [],
      };
    }
    return buildCleanStateSnapshot();
  });

  const [activeWorkspaceId, setActiveWorkspaceIdState] = useState<string>(
    () => state.workspaces[0]?.id ?? "ws-personal"
  );
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() =>
    getCurrentPeriod()
  );
  const [displayCurrency, setDisplayCurrency] = useState<Currency>("ARS");
  const [theme, setTheme] = useState<AppTheme>("light");
  const [activeNavTab, setActiveNavTab] = useState<NavTab>("dashboard");
  const [transactionsTipoFilter, setTransactionsTipoFilter] =
    useState<MovementTipoFilter>("ALL");
  const [transactionsQuadrantFilter, setTransactionsQuadrantFilter] =
    useState<QuadrantFilter>("ALL");
  const [transactionsCategoryFilter, setTransactionsCategoryFilter] =
    useState<string>("ALL");
  const [reconcileModalOpen, setReconcileModalOpen] = useState<boolean>(false);
  const [reconcileInitialSource, setReconcileInitialSource] = useState<
    "CREDIT_CARD" | "MERCADO_PAGO"
  >("CREDIT_CARD");
  const [quickTxModalOpen, setQuickTxModalOpen] = useState<boolean>(false);
  const [quickTxPreset, setQuickTxPreset] = useState<QuickTxPreset | null>(null);
  const [lastSuccessToast, setLastSuccessToast] =
    useState<SuccessToastMessage | null>(null);
  const [beltTighteningMode, setBeltTighteningMode] = useState<boolean>(false);
  const [skippedReserveKeys, setSkippedReserveKeys] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SKIPPED_SAVINGS_RESERVE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setSkippedReserveKeys(
            parsed.filter((k): k is string => typeof k === "string")
          );
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const openReconcileModal = useCallback(
    (source: "CREDIT_CARD" | "MERCADO_PAGO" = "CREDIT_CARD") => {
      setReconcileInitialSource(source);
      setReconcileModalOpen(true);
    },
    []
  );
  const closeReconcileModal = useCallback(() => {
    setReconcileModalOpen(false);
  }, []);

  const openQuickTxModal = useCallback((preset?: QuickTxPreset) => {
    setQuickTxPreset(preset ?? null);
    setQuickTxModalOpen(true);
  }, []);

  const closeQuickTxModal = useCallback(() => {
    setQuickTxModalOpen(false);
    setQuickTxPreset(null);
  }, []);

  const showSuccessToast = useCallback((toast: SuccessToastMessage) => {
    setLastSuccessToast(toast);
  }, []);

  const clearSuccessToast = useCallback(() => {
    setLastSuccessToast(null);
  }, []);

  useEffect(() => {
    if (!lastSuccessToast) return;
    const timer = window.setTimeout(() => {
      setLastSuccessToast(null);
    }, 7500);
    return () => window.clearTimeout(timer);
  }, [lastSuccessToast]);
  const [ratesLoading, setRatesLoading] = useState<boolean>(false);
  const [inflationLoading, setInflationLoading] = useState<boolean>(false);
  const [lastAlertMessage, setLastAlertMessage] = useState<string | null>(null);

  useEffect(() => {
    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const navigateToTransactionsWithFilter = useCallback(
    (filter: {
      quadrant?: QuadrantFilter;
      category?: string;
      tipo?: MovementTipoFilter;
    }) => {
      setTransactionsTipoFilter(filter.tipo ?? "ALL");
      setTransactionsQuadrantFilter(filter.quadrant ?? "ALL");
      setTransactionsCategoryFilter(filter.category ?? "ALL");
      setActiveNavTab("transactions");
    },
    []
  );

  const navigateToTransactionsWithQuadrant = useCallback(
    (q: QuadrantFilter) => {
      navigateToTransactionsWithFilter({ quadrant: q, category: "ALL" });
    },
    [navigateToTransactionsWithFilter]
  );

  // Cargar persistencia local en Modo Demo + limpiar versiones previas + leer workspace URL
  const hasHydratedDemoRef = useRef(false);
  useEffect(() => {
    try {
      if (state.mode === "demo") {
        for (const legacyKey of LEGACY_DEMO_KEYS) {
          window.localStorage.removeItem(legacyKey);
        }
        const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as FinanceStateSnapshot;
          if (parsed?.workspaces?.length) {
            const normalized = normalizeDemoSnapshot(parsed);
            const today = getTodayIso();
            setState((prev) => {
              const hasTodayInLocal = normalized.exchangeRates.some(
                (r) => r.fecha === today
              );
              if (hasTodayInLocal) return normalized;
              const todayFromSsr = prev.exchangeRates.filter(
                (r) => r.fecha === today
              );
              return {
                ...normalized,
                exchangeRates:
                  todayFromSsr.length > 0
                    ? [...todayFromSsr, ...normalized.exchangeRates]
                    : normalized.exchangeRates.length > 0
                      ? normalized.exchangeRates
                      : prev.exchangeRates,
              };
            });
          }
        }
      }

      const params = new URLSearchParams(window.location.search);
      const wsFromUrl = params.get("ws");
      if (wsFromUrl && state.workspaces.some((w) => w.id === wsFromUrl)) {
        setActiveWorkspaceIdState(wsFromUrl);
      }
    } catch {
      // Ignore malformed storage
    } finally {
      hasHydratedDemoRef.current = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasHydratedDemoRef.current) return;
    if (state.mode === "demo") {
      try {
        window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [state]);

  const setActiveWorkspaceId = useCallback((id: string) => {
    setActiveWorkspaceIdState(id);
    const url = new URL(window.location.href);
    url.searchParams.set("ws", id);
    window.history.replaceState({}, "", url.toString());
  }, []);

  const activeWorkspace = useMemo(
    () =>
      state.workspaces.find((w) => w.id === activeWorkspaceId) ??
      state.workspaces[0],
    [state.workspaces, activeWorkspaceId]
  );

  const isSavingsReserveSkipped = useMemo(
    () => skippedReserveKeys.includes(`${activeWorkspace.id}:${selectedPeriod}`),
    [skippedReserveKeys, activeWorkspace.id, selectedPeriod]
  );

  const setSavingsReserveSkippedForPeriod = useCallback(
    (skipped: boolean, period?: string, workspaceId?: string) => {
      const key = `${workspaceId ?? activeWorkspace.id}:${period ?? selectedPeriod}`;
      setSkippedReserveKeys((prev) => {
        const next = skipped
          ? prev.includes(key)
            ? prev
            : [...prev, key]
          : prev.filter((k) => k !== key);
        try {
          window.localStorage.setItem(
            SKIPPED_SAVINGS_RESERVE_STORAGE_KEY,
            JSON.stringify(next)
          );
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [activeWorkspace.id, selectedPeriod]
  );

  const latestRatesMap = useMemo(() => {
    if (state.exchangeRates.length === 0) return DEFAULT_FALLBACK_RATES;
    return getLatestRatesMap(state.exchangeRates);
  }, [state.exchangeRates]);

  const currentFxRate = useMemo(() => {
    return getLatestExchangeRate(
      state.exchangeRates,
      activeWorkspace?.tipo_dolar_referencia ?? "MEP"
    );
  }, [state.exchangeRates, activeWorkspace]);

  const updateTransactionFxRate = useCallback(
    async (txId: string, newRate: number) => {
      if (!Number.isFinite(newRate) || newRate <= 0) return;
      const rounded = Number(newRate.toFixed(2));

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, fx_rate_snapshot: rounded } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ fx_rate_snapshot: rounded })
          .eq("id", txId);
      }
    },
    [state.mode]
  );

  const syncPeriodUsdRates = useCallback(
    async (
      period: string,
      newRate: number,
      workspaceId?: string
    ): Promise<number> => {
      if (!Number.isFinite(newRate) || newRate <= 0) return 0;
      const rounded = Number(newRate.toFixed(2));
      const targetWsId = workspaceId ?? activeWorkspace.id;

      const matchingIds = state.transactions
        .filter(
          (t) =>
            t.workspace_id === targetWsId &&
            t.moneda === "USD" &&
            getEffectiveTransactionPeriod(t) === period &&
            Math.abs(t.fx_rate_snapshot - rounded) > 0.5
        )
        .map((t) => t.id);

      if (matchingIds.length === 0) return 0;

      const idSet = new Set(matchingIds);
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          idSet.has(t.id) ? { ...t, fx_rate_snapshot: rounded } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ fx_rate_snapshot: rounded })
          .in("id", matchingIds);
      }

      return matchingIds.length;
    },
    [state.mode, state.transactions, activeWorkspace.id]
  );

  const refreshLiveRates = useCallback(
    async (showFeedback = false) => {
      setRatesLoading(true);
      try {
        const res = await fetch("/api/exchange-rates", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as { items?: ExchangeRate[] };
        if (json.items && json.items.length > 0) {
          const today = getTodayIso();
          const freshItems = json.items;
          setState((prev) => {
            const filtered = prev.exchangeRates.filter(
              (r) => r.fecha !== today && !isLegacyFakeSeedRate(r)
            );
            return {
              ...prev,
              exchangeRates: [...freshItems, ...filtered],
            };
          });

          if (state.mode === "supabase") {
            const sb = createClient();
            if (sb) {
              try {
                await sb.rpc("upsert_daily_exchange_rates", {
                  p_rates: freshItems,
                });
              } catch {
                // Ignorar error silencioso si la tabla no pudo actualizarse
              }
            }
          }

          if (showFeedback) {
            const refType = activeWorkspace.tipo_dolar_referencia;
            const freshRate = getLatestExchangeRate(freshItems, refType, today);
            const outdatedCount = state.transactions.filter(
              (t) =>
                t.workspace_id === activeWorkspace.id &&
                t.moneda === "USD" &&
                getEffectiveTransactionPeriod(t) === selectedPeriod &&
                Math.abs(t.fx_rate_snapshot - freshRate) > 1
            ).length;

            if (outdatedCount > 0) {
              const targetWsId = activeWorkspace.id;
              const targetPeriod = selectedPeriod;
              showSuccessToast({
                message: `Dólar ${refType} actualizado a $${freshRate.toLocaleString("es-AR")}. Hay ${outdatedCount} movimiento${outdatedCount > 1 ? "s" : ""} en USD de este mes con otra cotización.`,
                actionLabel: `Actualizar a $${freshRate.toLocaleString("es-AR")}`,
                onAction: () => {
                  void syncPeriodUsdRates(targetPeriod, freshRate, targetWsId).then(
                    (updated) => {
                      if (updated > 0) {
                        showSuccessToast({
                          message: `Se ${updated === 1 ? "actualizó" : "actualizaron"} ${updated} movimiento${updated > 1 ? "s" : ""} en USD al TC $${freshRate.toLocaleString("es-AR")}.`,
                        });
                      }
                    }
                  );
                },
              });
            } else {
              showSuccessToast({
                message: `Dólar ${refType} actualizado a $${freshRate.toLocaleString("es-AR")}.`,
              });
            }
          }
        }
      } finally {
        setRatesLoading(false);
      }
    },
    [
      state.mode,
      activeWorkspace.id,
      activeWorkspace.tipo_dolar_referencia,
      selectedPeriod,
      state.transactions,
      showSuccessToast,
      syncPeriodUsdRates,
    ]
  );

  const autoFetchDoneRef = useRef(false);
  useEffect(() => {
    if (autoFetchDoneRef.current) return;
    const today = getTodayIso();
    const hasToday = state.exchangeRates.some((r) => r.fecha === today);
    if (!hasToday) {
      autoFetchDoneRef.current = true;
      void refreshLiveRates(false);
    }
  }, [state.exchangeRates, refreshLiveRates]);

  const refreshInflationRates = useCallback(async () => {
    setInflationLoading(true);
    try {
      const res = await fetch("/api/inflation", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { items?: InflationRate[] };
      if (json.items && json.items.length > 0) {
        setState((prev) => {
          const map = new Map(
            prev.inflationRates.map((r) => [r.periodo, r.ipc_mensual_pct])
          );
          for (const item of json.items!) {
            map.set(item.periodo, item.ipc_mensual_pct);
          }
          const merged: InflationRate[] = Array.from(map.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([periodo, ipc_mensual_pct]) => ({ periodo, ipc_mensual_pct }));

          return {
            ...prev,
            inflationRates: merged,
          };
        });
      }
    } finally {
      setInflationLoading(false);
    }
  }, []);

  const upsertInflationRate = useCallback(
    async (periodo: string, ipc_mensual_pct: number) => {
      setState((prev) => {
        const exists = prev.inflationRates.some((r) => r.periodo === periodo);
        const nextRates = exists
          ? prev.inflationRates.map((r) =>
              r.periodo === periodo ? { ...r, ipc_mensual_pct } : r
            )
          : [...prev.inflationRates, { periodo, ipc_mensual_pct }].sort((a, b) =>
              a.periodo.localeCompare(b.periodo)
            );
        return { ...prev, inflationRates: nextRates };
      });

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("inflation_rates")
          .upsert({ periodo, ipc_mensual_pct }, { onConflict: "periodo" });
      }
    },
    [state.mode]
  );

  const budgetSummary = useMemo(
    () =>
      calculateUnifiedBudget({
        workspace: activeWorkspace,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        cards: state.creditCards,
        period: selectedPeriod,
        displayCurrency,
        currentFxRate,
        statementOverrides: state.cardStatementOverrides,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.creditCards,
      selectedPeriod,
      displayCurrency,
      currentFxRate,
      state.cardStatementOverrides,
    ]
  );

  const reimbursements = useMemo(
    () =>
      calculateCoupleReimbursements({
        workspaceId: activeWorkspace.id,
        members: state.members,
        transactions: state.transactions,
        plans: state.installmentPlans,
        currentFxRate,
      }),
    [
      activeWorkspace.id,
      state.members,
      state.transactions,
      state.installmentPlans,
      currentFxRate,
    ]
  );

  const householdFund = useMemo(
    () =>
      calculateHouseholdFund({
        workspaceId: activeWorkspace.id,
        transactions: state.transactions,
        goals: state.savingsGoals,
        currentFxRate,
      }),
    [activeWorkspace.id, state.transactions, state.savingsGoals, currentFxRate]
  );

  const savingsSummary = useMemo(
    () =>
      calculateWorkspaceSavingsSummary({
        workspace: activeWorkspace,
        transactions: state.transactions,
        goals: state.savingsGoals,
        currentFxRate,
        currentPeriod: selectedPeriod,
        householdFund: activeWorkspace.tipo === "SHARED" ? householdFund : undefined,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.savingsGoals,
      currentFxRate,
      selectedPeriod,
      householdFund,
    ]
  );

  const cashWallet = useMemo(
    () => calculateCashWalletBalance(state.transactions, activeWorkspace.id),
    [state.transactions, activeWorkspace.id]
  );

  const futureCommitments = useMemo(
    () =>
      getFutureCardCommitments({
        plans: state.installmentPlans,
        installments: state.installments,
        cards: state.creditCards,
        workspaceId: activeWorkspace.id,
        startPeriod: selectedPeriod,
        monthsCount: 12,
        currentFxRate,
      }),
    [
      state.installmentPlans,
      state.installments,
      state.creditCards,
      activeWorkspace.id,
      selectedPeriod,
      currentFxRate,
    ]
  );

  const futureCommitmentsWithFixed = useMemo(
    () =>
      calculateFutureCommitmentsWithFixed({
        workspaceId: activeWorkspace.id,
        startPeriod: selectedPeriod,
        currentFxRate,
        futureCommitments,
        recurringTemplates: state.recurringTemplates,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        categories: state.categories,
      }),
    [
      activeWorkspace.id,
      selectedPeriod,
      currentFxRate,
      futureCommitments,
      state.recurringTemplates,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.categories,
    ]
  );

  const futureInstallmentReleases = useMemo(
    () =>
      getFutureInstallmentReleases({
        plans: state.installmentPlans,
        installments: state.installments,
        cards: state.creditCards,
        workspaceId: activeWorkspace.id,
        startPeriod: selectedPeriod,
        monthsCount: 12,
        currentFxRate,
      }),
    [
      state.installmentPlans,
      state.installments,
      state.creditCards,
      activeWorkspace.id,
      selectedPeriod,
      currentFxRate,
    ]
  );

  const historicalUsdSeries = useMemo(
    () =>
      getHistoricalUsdSeries({
        workspaceId: activeWorkspace.id,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        statementOverrides: state.cardStatementOverrides,
        endPeriod: selectedPeriod,
        currentFxRate,
      }),
    [
      activeWorkspace.id,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.cardStatementOverrides,
      selectedPeriod,
      currentFxRate,
    ]
  );

  const clearAlertMessage = useCallback(() => setLastAlertMessage(null), []);

  // =========================================================================
  // MUTACIONES
  // =========================================================================

  const addRecurringTemplate = useCallback(
    async (input: {
      tipo: TransactionType;
      descripcion: string;
      monto: number;
      moneda: Currency;
      category_id: string | null;
      metodo_pago: PaymentMethod;
      es_necesario: boolean;
      dia_habitual: number;
      workspaceId?: string;
    }) => {
      const targetWsId = input.workspaceId ?? activeWorkspace.id;

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("recurring_templates")
          .insert({
            workspace_id: targetWsId,
            tipo: input.tipo,
            descripcion: input.descripcion,
            monto: input.monto,
            moneda: input.moneda,
            category_id: input.category_id,
            metodo_pago: input.metodo_pago,
            es_necesario: input.es_necesario,
            dia_habitual: input.dia_habitual,
            activo: true,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            recurringTemplates: [...prev.recurringTemplates, data as RecurringTemplate],
          }));
        }
        return;
      }

      const tpl: RecurringTemplate = {
        id: `tpl-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: targetWsId,
        tipo: input.tipo,
        descripcion: input.descripcion,
        monto: input.monto,
        moneda: input.moneda,
        category_id: input.category_id,
        metodo_pago: input.metodo_pago,
        es_necesario: input.es_necesario,
        dia_habitual: Math.min(31, Math.max(1, Math.round(input.dia_habitual))),
        activo: true,
      };
      setState((prev) => ({
        ...prev,
        recurringTemplates: [...prev.recurringTemplates, tpl],
      }));
    },
    [state.mode, activeWorkspace.id]
  );

  const updateRecurringTemplate = useCallback(
    async (templateId: string, patch: Partial<RecurringTemplate>) => {
      setState((prev) => ({
        ...prev,
        recurringTemplates: prev.recurringTemplates.map((t) =>
          t.id === templateId ? { ...t, ...patch } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("recurring_templates").update(patch).eq("id", templateId);
      }
    },
    [state.mode]
  );

  const deleteRecurringTemplate = useCallback(
    async (templateId: string) => {
      setState((prev) => ({
        ...prev,
        recurringTemplates: prev.recurringTemplates.filter((t) => t.id !== templateId),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("recurring_templates").delete().eq("id", templateId);
      }
    },
    [state.mode]
  );

  const applyGoalBalanceUpdates = useCallback(
    async (
      updates: Array<{
        goalId: string;
        nextAsignado: number;
        nextUsado?: number;
        completada: boolean;
      }>
    ) => {
      if (updates.length === 0) return;

      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) => {
          const u = updates.find((x) => x.goalId === g.id);
          if (!u) return g;
          return {
            ...g,
            monto_asignado: u.nextAsignado,
            monto_usado: u.nextUsado ?? (g.monto_usado ?? 0),
            completada: u.completada,
          };
        }),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        if (sb) {
          await Promise.all(
            updates.map((u) => {
              const payload: Record<string, unknown> = {
                monto_asignado: u.nextAsignado,
                completada: u.completada,
              };
              if (u.nextUsado !== undefined) {
                payload.monto_usado = u.nextUsado;
              }
              return sb.from("savings_goals").update(payload).eq("id", u.goalId);
            })
          );
        }
      }
    },
    [state.mode]
  );

  const allocateSavingsForTransaction = useCallback(
    async (params: {
      workspaceId: string;
      amount: number;
      currency: Currency;
      fxRate: number;
      allocation?: AddTransactionInput["savingsAllocation"];
    }) => {
      const { workspaceId, amount, currency, fxRate, allocation } = params;
      if (!allocation || allocation.mode === "UNASSIGNED") return;
      const wsGoals = state.savingsGoals.filter(
        (g) => g.workspace_id === workspaceId
      );
      if (wsGoals.length === 0) return;

      const buildUpdatedEntry = (goal: SavingsGoal, delta: number) => {
        const roundVal = (v: number) =>
          goal.moneda === "USD" ? Number(v.toFixed(2)) : Math.round(v);
        const nextAsignado = Math.max(0, roundVal(goal.monto_asignado + delta));
        const completada =
          goal.monto_objetivo !== null && goal.monto_objetivo > 0
            ? nextAsignado >= goal.monto_objetivo
            : goal.completada;
        return {
          goalId: goal.id,
          nextAsignado,
          completada,
        };
      };

      if (allocation.mode === "AUTO_PCT") {
        const slices = calculateProportionalDistribution({
          amount,
          currency,
          goals: wsGoals,
          fxRate,
        });
        const updates = slices
          .map((slice) => {
            const goal = wsGoals.find((g) => g.id === slice.goalId);
            return goal ? buildUpdatedEntry(goal, slice.deltaInGoalCurrency) : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
        await applyGoalBalanceUpdates(updates);
      } else if (allocation.mode === "SINGLE_GOAL" && allocation.goalId) {
        const goal = wsGoals.find((g) => g.id === allocation.goalId);
        if (!goal) return;
        const delta = convertGoalCurrency(amount, currency, goal.moneda, fxRate);
        if (delta > 0) {
          await applyGoalBalanceUpdates([buildUpdatedEntry(goal, delta)]);
        }
      }
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const insertTransactionCore = useCallback(
    async (input: AddTransactionInput): Promise<Transaction | null> => {
      const targetWs =
        (input.workspaceId
          ? state.workspaces.find((w) => w.id === input.workspaceId)
          : undefined) ?? activeWorkspace;

      const ruleMatch = !input.category_id
        ? applyKeywordRules(
            input.descripcion,
            state.keywordRules,
            targetWs.id
          )
        : null;

      const finalCategoryId = input.category_id ?? ruleMatch?.category_id ?? null;
      const finalFijo = ruleMatch ? ruleMatch.es_fijo : input.es_fijo;
      const finalNecesario = ruleMatch ? ruleMatch.es_necesario : input.es_necesario;

      if (input.saveAsRecurring) {
        const dayNum = Number(input.fecha.split("-")[2]) || 1;
        await addRecurringTemplate({
          workspaceId: targetWs.id,
          tipo: input.tipo,
          descripcion: input.descripcion,
          monto: input.monto,
          moneda: input.moneda,
          category_id: finalCategoryId,
          metodo_pago: input.metodo_pago,
          es_necesario: finalNecesario,
          dia_habitual: dayNum,
        });
      }

      if (state.mode === "supabase") {
        const {
          savingsAllocation,
          autoSaveFromIncome: _ignoredAutoSave,
          ...txFields
        } = input;
        void _ignoredAutoSave;
        const res = await createTransactionAction({
          workspace_id: targetWs.id,
          ...txFields,
          category_id: finalCategoryId,
          es_fijo: finalFijo,
          es_necesario: finalNecesario,
        });
        if (res.ok && "transaction" in res && res.transaction) {
          setState((prev) => ({
            ...prev,
            transactions: [res.transaction!, ...prev.transactions],
          }));
          if (res.transaction.tipo === "AHORRO" && savingsAllocation) {
            await allocateSavingsForTransaction({
              workspaceId: targetWs.id,
              amount: res.transaction.monto,
              currency: res.transaction.moneda,
              fxRate: res.transaction.fx_rate_snapshot,
              allocation: savingsAllocation,
            });
          }
          return res.transaction;
        }
        return null;
      }

      const isShared = targetWs.tipo === "SHARED";
      const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
      const modo = isShared
        ? origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA"
        : "NO_APLICA";

      const fx =
        typeof input.fx_rate_snapshot === "number" && input.fx_rate_snapshot > 0
          ? Number(input.fx_rate_snapshot.toFixed(2))
          : getLatestExchangeRate(
              state.exchangeRates,
              targetWs.tipo_dolar_referencia,
              input.fecha
            );

      const created: Transaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: targetWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: input.tipo,
        descripcion: input.descripcion,
        monto: input.monto,
        moneda: input.moneda,
        fx_rate_snapshot: fx,
        es_fijo: finalFijo,
        es_necesario: finalNecesario,
        category_id: finalCategoryId,
        metodo_pago: input.metodo_pago,
        fecha: input.fecha,
        periodo_presupuestario:
          input.periodo_presupuestario ?? input.fecha.slice(0, 7),
        estado: input.estado ?? "CONFIRMADO",
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro:
          isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
            ? "PENDIENTE"
            : "NO_APLICA",
        linked_transaction_id: null,
      };

      setState((prev) => {
        const nextTxs = [created, ...prev.transactions];
        if (created.tipo === "EGRESO" && !created.es_necesario) {
          const effPeriod =
            created.periodo_presupuestario ?? created.fecha.slice(0, 7);
          const nextBudget = calculateUnifiedBudget({
            workspace: targetWs,
            transactions: nextTxs,
            plans: prev.installmentPlans,
            installments: prev.installments,
            cards: prev.creditCards,
            period: effPeriod,
            displayCurrency,
            currentFxRate: fx,
            statementOverrides: prev.cardStatementOverrides,
          });
          if (nextBudget.alertaEvitables80) {
            const pct = Math.round(
              (nextBudget.evitablesGastado / Math.max(1, nextBudget.evitablesTope)) *
                100
            );
            setLastAlertMessage(
              `Alerta: Tus gastos evitables en ${targetWs.nombre} llegaron al ${pct}% del presupuesto del mes.`
            );
          }
        }
        return { ...prev, transactions: nextTxs };
      });

      if (created.tipo === "AHORRO" && input.savingsAllocation) {
        await allocateSavingsForTransaction({
          workspaceId: targetWs.id,
          amount: created.monto,
          currency: created.moneda,
          fxRate: fx,
          allocation: input.savingsAllocation,
        });
      }

      return created;
    },
    [
      state,
      activeWorkspace,
      displayCurrency,
      addRecurringTemplate,
      allocateSavingsForTransaction,
    ]
  );

  const addTransaction = useCallback(
    async (input: AddTransactionInput): Promise<Transaction | null> => {
      const created = await insertTransactionCore(input);
      if (
        created &&
        created.tipo === "INGRESO" &&
        input.autoSaveFromIncome?.enabled &&
        input.autoSaveFromIncome.pct > 0
      ) {
        const pct = input.autoSaveFromIncome.pct;
        const saveAmount =
          created.moneda === "USD"
            ? Number(((created.monto * pct) / 100).toFixed(2))
            : Math.round((created.monto * pct) / 100);
        if (saveAmount > 0) {
          const savingsCatId =
            state.categories.find((c) => /ahorro/i.test(c.nombre))?.id ?? null;
          await insertTransactionCore({
            workspaceId: created.workspace_id,
            tipo: "AHORRO",
            descripcion: `Ahorro automático (${pct}% de ${created.descripcion})`,
            monto: saveAmount,
            moneda: created.moneda,
            fx_rate_snapshot: created.fx_rate_snapshot,
            es_fijo: true,
            es_necesario: true,
            category_id: savingsCatId,
            metodo_pago: created.metodo_pago,
            fecha: created.fecha,
            periodo_presupuestario:
              created.periodo_presupuestario ?? created.fecha.slice(0, 7),
            saveAsRecurring: false,
            estado: "CONFIRMADO",
            savingsAllocation: {
              mode: input.autoSaveFromIncome.allocationMode ?? "UNASSIGNED",
              goalId: input.autoSaveFromIncome.goalId,
            },
          });
        }
      }
      return created;
    },
    [insertTransactionCore, state.categories]
  );

  const confirmRecurringTemplateForPeriod = useCallback(
    async (params: {
      templateId: string;
      period: string;
      customMonto?: number;
      updateBaseAmount?: boolean;
      autoSavePct?: number;
      autoSaveAllocMode?: "AUTO_PCT" | "UNASSIGNED";
    }) => {
      const tpl = state.recurringTemplates.find((t) => t.id === params.templateId);
      if (!tpl) return;

      const finalMonto =
        params.customMonto && params.customMonto > 0 ? params.customMonto : tpl.monto;

      if (params.updateBaseAmount && finalMonto !== tpl.monto) {
        await updateRecurringTemplate(tpl.id, { monto: finalMonto });
      }

      const day = String(Math.min(28, Math.max(1, tpl.dia_habitual))).padStart(2, "0");
      await addTransaction({
        workspaceId: tpl.workspace_id,
        tipo: tpl.tipo,
        descripcion: tpl.descripcion,
        monto: finalMonto,
        moneda: tpl.moneda,
        es_fijo: true,
        es_necesario: tpl.es_necesario,
        category_id: tpl.category_id,
        metodo_pago: tpl.metodo_pago,
        fecha: `${params.period}-${day}`,
        periodo_presupuestario: params.period,
        estado: "CONFIRMADO",
        autoSaveFromIncome:
          tpl.tipo === "INGRESO" && params.autoSavePct && params.autoSavePct > 0
            ? {
                enabled: true,
                pct: params.autoSavePct,
                allocationMode: params.autoSaveAllocMode ?? "UNASSIGNED",
              }
            : undefined,
      });
    },
    [state.recurringTemplates, updateRecurringTemplate, addTransaction]
  );

  const toggleTransactionFijo = useCallback(
    async (txId: string) => {
      const target = state.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextVal = !target.es_fijo;

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, es_fijo: nextVal } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ es_fijo: nextVal })
          .eq("id", txId);
      }
    },
    [state.transactions, state.mode]
  );

  const toggleTransactionNecesario = useCallback(
    async (txId: string) => {
      const target = state.transactions.find((t) => t.id === txId);
      if (!target) return;
      const nextVal = !target.es_necesario;

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, es_necesario: nextVal } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ es_necesario: nextVal })
          .eq("id", txId);
      }
    },
    [state.transactions, state.mode]
  );

  const toggleInstallmentPlanFijo = useCallback(
    async (planId: string) => {
      const target = state.installmentPlans.find((p) => p.id === planId);
      if (!target) return;
      const nextVal = !Boolean(target.es_fijo);

      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? { ...p, es_fijo: nextVal } : p
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("installment_plans")
          .update({ es_fijo: nextVal })
          .eq("id", planId);
      }
    },
    [state.installmentPlans, state.mode]
  );

  const toggleInstallmentPlanNecesario = useCallback(
    async (planId: string) => {
      const target = state.installmentPlans.find((p) => p.id === planId);
      if (!target) return;
      const nextVal = !target.es_necesario;

      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? { ...p, es_necesario: nextVal } : p
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("installment_plans")
          .update({ es_necesario: nextVal })
          .eq("id", planId);
      }
    },
    [state.installmentPlans, state.mode]
  );

  const updateTransactionCategory = useCallback(
    async (txId: string, categoryId: string | null) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId ? { ...t, category_id: categoryId } : t
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("transactions")
          .update({ category_id: categoryId })
          .eq("id", txId);
      }
    },
    [state.mode]
  );

  const updateInstallmentPlanCategory = useCallback(
    async (planId: string, categoryId: string | null) => {
      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? { ...p, category_id: categoryId } : p
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("installment_plans")
          .update({ category_id: categoryId })
          .eq("id", planId);
      }
    },
    [state.mode]
  );

  const updateTransaction = useCallback(
    async (
      txId: string,
      input: UpdateTransactionInput
    ): Promise<{ ok: boolean; error?: string }> => {
      const existing = state.transactions.find((t) => t.id === txId);
      if (!existing) {
        return { ok: false, error: "Movimiento no encontrado." };
      }

      if (state.mode === "supabase") {
        const res = await updateTransactionAction({
          id: txId,
          workspace_id: existing.workspace_id,
          ...input,
        });
        if (!res.ok) {
          return { ok: false, error: "error" in res ? res.error : "Error al actualizar." };
        }
        setState((prev) => ({
          ...prev,
          transactions: prev.transactions.map((t) =>
            t.id === txId ? res.transaction : t
          ),
        }));
        return { ok: true };
      }

      const ws =
        state.workspaces.find((w) => w.id === existing.workspace_id) ??
        activeWorkspace;
      const fxRate =
        typeof input.fx_rate_snapshot === "number" && input.fx_rate_snapshot > 0
          ? input.fx_rate_snapshot
          : getLatestExchangeRate(
              state.exchangeRates,
              ws.tipo_dolar_referencia,
              input.fecha
            );
      const isShared = ws.tipo === "SHARED";
      const origen =
        isShared && input.tipo === "EGRESO"
          ? (input.origen_fondos ?? "BOLSILLO_PERSONAL")
          : isShared
            ? (input.origen_fondos ?? "POZO_COMUN")
            : null;
      const modo =
        isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA";
      const estadoReintegro =
        isShared && input.tipo === "EGRESO" && origen === "BOLSILLO_PERSONAL"
          ? existing.estado_reintegro === "REINTEGRADO"
            ? "REINTEGRADO"
            : "PENDIENTE"
          : "NO_APLICA";

      const updated: Transaction = {
        ...existing,
        tipo: input.tipo,
        descripcion: input.descripcion.trim(),
        monto: input.monto,
        moneda: input.moneda,
        fx_rate_snapshot: fxRate,
        es_fijo: input.tipo === "EGRESO" ? Boolean(input.es_fijo) : true,
        es_necesario: input.tipo === "EGRESO" ? Boolean(input.es_necesario) : true,
        category_id: input.category_id,
        metodo_pago: input.metodo_pago,
        fecha: input.fecha,
        periodo_presupuestario:
          input.periodo_presupuestario || input.fecha.slice(0, 7),
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro: estadoReintegro,
      };

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) => (t.id === txId ? updated : t)),
      }));
      return { ok: true };
    },
    [state.transactions, state.workspaces, state.exchangeRates, state.mode, activeWorkspace]
  );

  const updateInstallmentPlan = useCallback(
    async (
      planId: string,
      input: UpdateInstallmentPlanInput
    ): Promise<{ ok: boolean; error?: string }> => {
      const existing = state.installmentPlans.find((p) => p.id === planId);
      if (!existing) {
        return { ok: false, error: "Compra en tarjeta no encontrada." };
      }

      if (state.mode === "supabase") {
        const res = await updateInstallmentPlanAction({
          id: planId,
          workspace_id: existing.workspace_id,
          ...input,
        });
        if (!res.ok) {
          return { ok: false, error: "error" in res ? res.error : "Error al actualizar." };
        }
        setState((prev) => ({
          ...prev,
          installmentPlans: prev.installmentPlans.map((p) =>
            p.id === planId ? res.plan : p
          ),
          installments: [
            ...prev.installments.filter((i) => i.plan_id !== planId),
            ...res.installments,
          ],
        }));
        return { ok: true };
      }

      const ws =
        state.workspaces.find((w) => w.id === existing.workspace_id) ??
        activeWorkspace;
      const isShared = ws.tipo === "SHARED";
      const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
      const modo =
        isShared && origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA";
      const estadoReintegro =
        isShared && origen === "BOLSILLO_PERSONAL"
          ? existing.estado_reintegro === "REINTEGRADO"
            ? "REINTEGRADO"
            : "PENDIENTE"
          : "NO_APLICA";

      const cuotas = Math.max(1, Math.min(36, Math.floor(input.cantidad_cuotas || 1)));
      const updatedPlan: InstallmentPlan = {
        ...existing,
        card_id: input.card_id,
        descripcion: input.descripcion.trim(),
        monto_total: input.monto_total,
        moneda: input.moneda,
        cantidad_cuotas: cuotas,
        fecha_compra: input.fecha_compra,
        es_fijo: Boolean(input.es_fijo),
        es_necesario: Boolean(input.es_necesario),
        category_id: input.category_id,
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro: estadoReintegro,
      };

      const prevInsts = state.installments
        .filter((i) => i.plan_id === planId)
        .sort((a, b) => a.numero_cuota - b.numero_cuota);
      const prevFirstPeriod = prevInsts[0]?.periodo_resumen ?? input.first_period;
      const needsRebuild =
        Math.abs(existing.monto_total - input.monto_total) > 0.009 ||
        existing.cantidad_cuotas !== cuotas ||
        prevFirstPeriod !== input.first_period ||
        prevInsts.length !== cuotas;

      const nextInsts = needsRebuild
        ? rebuildInstallmentsForPlanEdit(updatedPlan, input.first_period, prevInsts)
        : prevInsts;

      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.map((p) =>
          p.id === planId ? updatedPlan : p
        ),
        installments: [
          ...prev.installments.filter((i) => i.plan_id !== planId),
          ...nextInsts,
        ],
      }));
      return { ok: true };
    },
    [
      state.installmentPlans,
      state.installments,
      state.workspaces,
      state.mode,
      activeWorkspace,
    ]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      const target = state.transactions.find((t) => t.id === txId);
      const linkedId = target?.linked_transaction_id;

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter(
          (t) => t.id !== txId && t.id !== linkedId
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("transactions").delete().eq("id", txId);
        if (linkedId) {
          await sb?.from("transactions").delete().eq("id", linkedId);
        }
      }
    },
    [state.transactions, state.mode]
  );

  const clearTransactionsBulk = useCallback(
    async (params: {
      transactionIds: string[];
      planIds?: string[];
      overrideIds?: string[];
      includePeriodCardItems?: { period: string };
    }): Promise<{ deletedTransactions: number; deletedPlans: number }> => {
      const txIdsToDelete = new Set<string>(params.transactionIds);
      for (const t of state.transactions) {
        if (txIdsToDelete.has(t.id) && t.linked_transaction_id) {
          txIdsToDelete.add(t.linked_transaction_id);
        }
      }

      const planIdsToDelete = new Set<string>(params.planIds ?? []);
      const overrideIdsToDelete = new Set<string>(params.overrideIds ?? []);
      const targetPeriod = params.includePeriodCardItems?.period;

      if (targetPeriod) {
        const wsPlanIds = new Set(
          state.installmentPlans
            .filter((p) => p.workspace_id === activeWorkspace.id)
            .map((p) => p.id)
        );
        for (const inst of state.installments) {
          if (
            inst.periodo_resumen === targetPeriod &&
            wsPlanIds.has(inst.plan_id)
          ) {
            planIdsToDelete.add(inst.plan_id);
          }
        }
        for (const ov of state.cardStatementOverrides) {
          if (
            ov.workspace_id === activeWorkspace.id &&
            ov.periodo === targetPeriod
          ) {
            overrideIdsToDelete.add(ov.id);
          }
        }
      }

      if (
        txIdsToDelete.size === 0 &&
        planIdsToDelete.size === 0 &&
        overrideIdsToDelete.size === 0
      ) {
        return { deletedTransactions: 0, deletedPlans: 0 };
      }

      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => !txIdsToDelete.has(t.id)),
        installmentPlans:
          planIdsToDelete.size > 0
            ? prev.installmentPlans.filter((p) => !planIdsToDelete.has(p.id))
            : prev.installmentPlans,
        installments:
          planIdsToDelete.size > 0
            ? prev.installments.filter((i) => !planIdsToDelete.has(i.plan_id))
            : prev.installments,
        cardStatementOverrides:
          overrideIdsToDelete.size > 0
            ? prev.cardStatementOverrides.filter(
                (o) => !overrideIdsToDelete.has(o.id)
              )
            : prev.cardStatementOverrides,
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        if (txIdsToDelete.size > 0) {
          await sb
            ?.from("transactions")
            .delete()
            .in("id", Array.from(txIdsToDelete));
        }
        if (planIdsToDelete.size > 0) {
          await sb
            ?.from("installment_plans")
            .delete()
            .in("id", Array.from(planIdsToDelete));
        }
        if (overrideIdsToDelete.size > 0) {
          await sb
            ?.from("card_statement_overrides")
            .delete()
            .in("id", Array.from(overrideIdsToDelete));
        }
      }

      return {
        deletedTransactions: params.transactionIds.length,
        deletedPlans: planIdsToDelete.size,
      };
    },
    [
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.cardStatementOverrides,
      state.mode,
      activeWorkspace.id,
    ]
  );

  const deleteInstallmentPlan = useCallback(
    async (planId: string) => {
      setState((prev) => ({
        ...prev,
        installmentPlans: prev.installmentPlans.filter((p) => p.id !== planId),
        installments: prev.installments.filter((i) => i.plan_id !== planId),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("installment_plans").delete().eq("id", planId);
      }
    },
    [state.mode]
  );

  const confirmPendingTransaction = useCallback(
    async (txId: string, newMonto?: number) => {
      setState((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txId
            ? {
                ...t,
                estado: "CONFIRMADO",
                monto: newMonto && newMonto > 0 ? newMonto : t.monto,
              }
            : t
        ),
      }));

      if (state.mode === "supabase") {
        await confirmPendingTransactionAction(txId, newMonto);
      }
    },
    [state.mode]
  );

  const createSharedContribution = useCallback(
    async (params: { monto: number; moneda: Currency; descripcion?: string }) => {
      const personalWs = state.workspaces.find((w) => w.tipo === "PERSONAL");
      const sharedWs = state.workspaces.find((w) => w.tipo === "SHARED");
      if (!personalWs || !sharedWs) return;

      if (state.mode === "supabase") {
        const res = await createSharedContributionAction({
          personalWorkspaceId: personalWs.id,
          sharedWorkspaceId: sharedWs.id,
          monto: params.monto,
          moneda: params.moneda,
          descripcion: params.descripcion,
        });
        if (res.ok && "personalTx" in res && res.personalTx && res.sharedTx) {
          setState((prev) => ({
            ...prev,
            transactions: [
              res.sharedTx as Transaction,
              res.personalTx as Transaction,
              ...prev.transactions,
            ],
          }));
        }
        return;
      }

      const today = getTodayIso();
      const fx = getLatestExchangeRate(
        state.exchangeRates,
        sharedWs.tipo_dolar_referencia,
        today
      );
      const personalId = `tx-${crypto.randomUUID().slice(0, 8)}`;
      const sharedId = `tx-${crypto.randomUUID().slice(0, 8)}`;

      const personalTx: Transaction = {
        id: personalId,
        workspace_id: personalWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: "EGRESO",
        descripcion: params.descripcion || `Aporte a ${sharedWs.nombre}`,
        monto: params.monto,
        moneda: params.moneda,
        fx_rate_snapshot: fx,
        es_fijo: true,
        es_necesario: true,
        category_id: "cat-aporte",
        metodo_pago: "TRANSFERENCIA",
        fecha: today,
        periodo_presupuestario: today.slice(0, 7),
        estado: "CONFIRMADO",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: sharedId,
      };

      const sharedTx: Transaction = {
        id: sharedId,
        workspace_id: sharedWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: "INGRESO",
        descripcion: `Aporte de ${state.currentUser.nombre}`,
        monto: params.monto,
        moneda: params.moneda,
        fx_rate_snapshot: fx,
        es_fijo: true,
        es_necesario: true,
        category_id: "cat-aporte",
        metodo_pago: "TRANSFERENCIA",
        fecha: today,
        periodo_presupuestario: today.slice(0, 7),
        estado: "CONFIRMADO",
        origen_fondos: "POZO_COMUN",
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: personalId,
      };

      setState((prev) => ({
        ...prev,
        transactions: [sharedTx, personalTx, ...prev.transactions],
      }));
    },
    [state]
  );

  const reconcileCashWallet = useCallback(
    async (actualPhysicalArs: number, workspaceId?: string) => {
      const targetWs =
        (workspaceId
          ? state.workspaces.find((w) => w.id === workspaceId)
          : undefined) ?? activeWorkspace;
      const theoretical =
        targetWs.id === activeWorkspace.id
          ? cashWallet.saldoTeoricoArs
          : calculateCashWalletBalance(state.transactions, targetWs.id)
              .saldoTeoricoArs;

      const adj = buildCashReconciliationAdjustment({
        theoreticalArs: theoretical,
        actualPhysicalArs,
      });

      if (!adj.needsAdjustment) {
        return { adjusted: false, differenceArs: 0 };
      }

      if (state.mode === "supabase") {
        const res = await reconcileCashWalletAction({
          workspaceId: targetWs.id,
          actualPhysicalArs,
        });
        if (res.ok && "transaction" in res && res.transaction) {
          setState((prev) => ({
            ...prev,
            transactions: [res.transaction!, ...prev.transactions],
          }));
        }
        return { adjusted: true, differenceArs: adj.differenceArs };
      }

      const today = getTodayIso();
      const fx = getLatestExchangeRate(
        state.exchangeRates,
        targetWs.tipo_dolar_referencia,
        today
      );
      const tx: Transaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: targetWs.id,
        created_by_user_id: state.currentUser.id,
        paid_by_user_id: state.currentUser.id,
        tipo: adj.tipo,
        descripcion: adj.descripcion,
        monto: adj.monto,
        moneda: "ARS",
        fx_rate_snapshot: fx,
        es_fijo: false,
        es_necesario: false,
        category_id: null,
        metodo_pago: "EFECTIVO",
        fecha: today,
        periodo_presupuestario: today.slice(0, 7),
        estado: "CONFIRMADO",
        origen_fondos: targetWs.tipo === "SHARED" ? "BOLSILLO_PERSONAL" : null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: null,
      };

      setState((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
      }));

      return { adjusted: true, differenceArs: adj.differenceArs };
    },
    [cashWallet.saldoTeoricoArs, state, activeWorkspace]
  );

  const addCreditCard = useCallback(
    async (input: {
      nombre: string;
      dia_cierre_habitual: number;
      dia_vencimiento_habitual: number;
    }) => {
      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("credit_cards")
          .insert({
            workspace_id: activeWorkspace.id,
            owner_user_id: state.currentUser.id,
            ...input,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            creditCards: [...prev.creditCards, data as CreditCard],
          }));
        }
        return;
      }

      const card: CreditCard = {
        id: `card-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        owner_user_id: state.currentUser.id,
        ...input,
      };
      setState((prev) => ({
        ...prev,
        creditCards: [...prev.creditCards, card],
      }));
    },
    [state.mode, state.currentUser.id, activeWorkspace.id]
  );

  const updateCreditCard = useCallback(
    async (
      cardId: string,
      patch: Partial<
        Pick<
          CreditCard,
          "nombre" | "dia_cierre_habitual" | "dia_vencimiento_habitual"
        >
      >
    ) => {
      setState((prev) => ({
        ...prev,
        creditCards: prev.creditCards.map((c) =>
          c.id === cardId ? { ...c, ...patch } : c
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("credit_cards").update(patch).eq("id", cardId);
      }
    },
    [state.mode]
  );

  const deleteCreditCard = useCallback(
    async (cardId: string) => {
      const removedPlanIds = new Set(
        state.installmentPlans
          .filter((p) => p.card_id === cardId)
          .map((p) => p.id)
      );
      setState((prev) => ({
        ...prev,
        creditCards: prev.creditCards.filter((c) => c.id !== cardId),
        installmentPlans: prev.installmentPlans.filter(
          (p) => p.card_id !== cardId
        ),
        installments: prev.installments.filter(
          (i) => !removedPlanIds.has(i.plan_id)
        ),
        cardStatementOverrides: prev.cardStatementOverrides.filter(
          (o) => o.card_id !== cardId
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("credit_cards").delete().eq("id", cardId);
      }
    },
    [state.mode, state.installmentPlans]
  );

  const upsertCardStatementOverride = useCallback(
    async (input: {
      card_id: string;
      periodo: string;
      fecha_cierre_real: string | null;
      fecha_vencimiento_real: string | null;
      impuestos_resumen_ars: number;
    }) => {
      const existing = state.cardStatementOverrides.find(
        (o) =>
          o.workspace_id === activeWorkspace.id &&
          o.card_id === input.card_id &&
          o.periodo === input.periodo
      );

      if (existing) {
        const updated: CardStatementOverride = {
          ...existing,
          ...input,
        };
        setState((prev) => ({
          ...prev,
          cardStatementOverrides: prev.cardStatementOverrides.map((o) =>
            o.id === existing.id ? updated : o
          ),
        }));
      } else {
        const created: CardStatementOverride = {
          id: `ov-${crypto.randomUUID().slice(0, 8)}`,
          workspace_id: activeWorkspace.id,
          ...input,
        };
        setState((prev) => ({
          ...prev,
          cardStatementOverrides: [...prev.cardStatementOverrides, created],
        }));
      }

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data: upserted } = await sb!
          .from("card_statement_overrides")
          .upsert(
            {
              workspace_id: activeWorkspace.id,
              ...input,
            },
            { onConflict: "card_id,periodo" }
          )
          .select("*")
          .single();

        if (upserted) {
          const row = upserted as CardStatementOverride;
          setState((prev) => ({
            ...prev,
            cardStatementOverrides: [
              ...prev.cardStatementOverrides.filter(
                (o) =>
                  !(o.card_id === row.card_id && o.periodo === row.periodo)
              ),
              row,
            ],
          }));
        }
      }
    },
    [state.mode, state.cardStatementOverrides, activeWorkspace.id]
  );

  const importReconciledStatementItems = useCallback(
    async (params: {
      cardId?: string;
      period: string;
      closingDate?: string | null;
      dueDate?: string | null;
      newLines: ReconciledStatementLine[];
      taxLines: ReconciledStatementLine[];
    }): Promise<{
      ok: boolean;
      importedCount: number;
      taxAddedArs: number;
      error?: string;
    }> => {
      const activeNewLines = params.newLines.filter((l) => l.status === "NEW");
      const activeTaxes = params.taxLines.filter(
        (l) => l.status === "TAX_FEE" && l.includeTaxInCardOverride
      );

      if (state.mode === "supabase") {
        const serializeLine = (l: ReconciledStatementLine) => ({
          tipo: l.tipo,
          descripcion: l.descripcion,
          monto: l.monto,
          moneda: l.moneda,
          es_fijo: Boolean(l.es_fijo),
          es_necesario: Boolean(l.es_necesario),
          category_id: l.category_id ?? null,
          metodo_pago: l.metodo_pago,
          fecha: l.fecha,
          cuotaActual: l.cuotaActual,
          cantidadCuotas: l.cantidadCuotas,
        });

        const res = await importReconciledStatementAction({
          workspaceId: activeWorkspace.id,
          cardId: params.cardId ?? null,
          period: params.period,
          closingDate: params.closingDate ?? null,
          dueDate: params.dueDate ?? null,
          fallbackFxRate: currentFxRate,
          newLines: activeNewLines.map(serializeLine),
          taxLines: activeTaxes.map(serializeLine),
        });

        if (!res.ok) {
          return {
            ok: false,
            importedCount: 0,
            taxAddedArs: 0,
            error: res.error ?? "No se pudieron importar los movimientos.",
          };
        }

        const savedOverride = res.cardStatementOverride;
        setState((prev) => ({
          ...prev,
          transactions:
            res.transactions.length > 0
              ? [...res.transactions, ...prev.transactions]
              : prev.transactions,
          installmentPlans:
            res.plans.length > 0
              ? [...res.plans, ...prev.installmentPlans]
              : prev.installmentPlans,
          installments:
            res.installments.length > 0
              ? [...prev.installments, ...res.installments]
              : prev.installments,
          cardStatementOverrides: savedOverride
            ? [
                ...prev.cardStatementOverrides.filter(
                  (o) =>
                    !(
                      o.card_id === savedOverride.card_id &&
                      o.periodo === savedOverride.periodo
                    )
                ),
                savedOverride,
              ]
            : prev.cardStatementOverrides,
        }));

        return {
          ok: true,
          importedCount: res.importedCount,
          taxAddedArs: Math.max(0, res.taxAddedArs),
        };
      }

      // Modo Demo (localStorage)
      let importedCount = 0;
      const latestDemoRate = getLatestExchangeRate(
        state.exchangeRates,
        activeWorkspace.tipo_dolar_referencia,
        `${params.period}-10`
      );
      const netTaxDeltaArs = activeTaxes.reduce(
        (acc, t) =>
          acc +
          (t.tipo === "INGRESO" ? -1 : 1) *
            toArs(t.monto, t.moneda, latestDemoRate),
        0
      );

      const createdTxs: Transaction[] = [];
      const createdPlans: InstallmentPlan[] = [];
      const createdInsts: Installment[] = [];
      const isShared = activeWorkspace.tipo === "SHARED";

      const { planSpecs, txSpecs } = partitionStatementLinesForImport({
        lines: activeNewLines,
        cardId: params.cardId ?? null,
        period: params.period,
        fallbackDate: `${params.period}-10`,
      });

      for (const { line, cantidadCuotas, firstPeriod, fechaCompra } of planSpecs) {
        if (!params.cardId) continue;
        const fx = getLatestExchangeRate(
          state.exchangeRates,
          activeWorkspace.tipo_dolar_referencia,
          fechaCompra
        );
        const origen = isShared ? "BOLSILLO_PERSONAL" : null;
        const plan: InstallmentPlan = {
          id: `plan-${crypto.randomUUID().slice(0, 8)}`,
          workspace_id: activeWorkspace.id,
          card_id: params.cardId,
          paid_by_user_id: state.currentUser.id,
          descripcion: line.descripcion,
          monto_total: Number((line.monto * cantidadCuotas).toFixed(2)),
          moneda: line.moneda,
          cantidad_cuotas: cantidadCuotas,
          fecha_compra: fechaCompra,
          es_fijo: Boolean(line.es_fijo),
          es_necesario: line.es_necesario,
          category_id: line.category_id,
          origen_fondos: origen,
          modo_reintegro: isShared ? "DESDE_POZO" : "NO_APLICA",
          estado_reintegro: isShared ? "PENDIENTE" : "NO_APLICA",
        };
        const generated = generateInstallments(plan, firstPeriod).map((inst) =>
          inst.periodo_resumen < params.period
            ? {
                ...inst,
                estado: "PAGADA" as const,
                fx_rate_snapshot: fx,
                paid_at: `${inst.periodo_resumen}-28T12:00:00Z`,
              }
            : inst
        );
        createdPlans.push(plan);
        createdInsts.push(...generated);
        importedCount += 1;
      }

      for (const line of txSpecs) {
        const fx = getLatestExchangeRate(
          state.exchangeRates,
          activeWorkspace.tipo_dolar_referencia,
          line.fecha
        );
        const origen = isShared ? "BOLSILLO_PERSONAL" : null;
        createdTxs.push({
          id: `tx-${crypto.randomUUID().slice(0, 8)}`,
          workspace_id: activeWorkspace.id,
          created_by_user_id: state.currentUser.id,
          paid_by_user_id: state.currentUser.id,
          tipo: line.tipo,
          descripcion: line.descripcion,
          monto: line.monto,
          moneda: line.moneda,
          fx_rate_snapshot: fx,
          es_fijo: line.es_fijo,
          es_necesario: line.es_necesario,
          category_id: line.category_id,
          metodo_pago: line.metodo_pago,
          fecha: line.fecha,
          periodo_presupuestario: params.period,
          estado: "CONFIRMADO",
          origen_fondos: origen,
          modo_reintegro:
            isShared && line.tipo === "EGRESO" ? "DESDE_POZO" : "NO_APLICA",
          estado_reintegro:
            isShared && line.tipo === "EGRESO" ? "PENDIENTE" : "NO_APLICA",
          linked_transaction_id: null,
        });
        importedCount += 1;
      }

      if (!params.cardId && activeTaxes.length > 0) {
        for (const tax of activeTaxes) {
          const fx = getLatestExchangeRate(
            state.exchangeRates,
            activeWorkspace.tipo_dolar_referencia,
            tax.fecha
          );
          createdTxs.push({
            id: `tx-${crypto.randomUUID().slice(0, 8)}`,
            workspace_id: activeWorkspace.id,
            created_by_user_id: state.currentUser.id,
            paid_by_user_id: state.currentUser.id,
            tipo: tax.tipo,
            descripcion: tax.descripcion,
            monto: tax.monto,
            moneda: tax.moneda,
            fx_rate_snapshot: fx,
            es_fijo: true,
            es_necesario: true,
            category_id: null,
            metodo_pago: tax.metodo_pago,
            fecha: tax.fecha,
            periodo_presupuestario: params.period,
            estado: "CONFIRMADO",
            origen_fondos: null,
            modo_reintegro: "NO_APLICA",
            estado_reintegro: "NO_APLICA",
            linked_transaction_id: null,
          });
          importedCount += 1;
        }
      }

      setState((prev) => ({
        ...prev,
        transactions: [...createdTxs, ...prev.transactions],
        installmentPlans: [...createdPlans, ...prev.installmentPlans],
        installments: [...prev.installments, ...createdInsts],
      }));

      if (
        params.cardId &&
        (activeTaxes.length > 0 || params.closingDate || params.dueDate)
      ) {
        const existing = state.cardStatementOverrides.find(
          (o) =>
            o.workspace_id === activeWorkspace.id &&
            o.card_id === params.cardId &&
            o.periodo === params.period
        );
        await upsertCardStatementOverride({
          card_id: params.cardId,
          periodo: params.period,
          fecha_cierre_real:
            params.closingDate ?? existing?.fecha_cierre_real ?? null,
          fecha_vencimiento_real:
            params.dueDate ?? existing?.fecha_vencimiento_real ?? null,
          impuestos_resumen_ars: Math.max(
            0,
            (existing?.impuestos_resumen_ars ?? 0) + Math.round(netTaxDeltaArs)
          ),
        });
      }

      return {
        ok: true,
        importedCount,
        taxAddedArs: params.cardId ? Math.round(Math.max(0, netTaxDeltaArs)) : 0,
      };
    },
    [
      state.mode,
      state.exchangeRates,
      state.currentUser.id,
      state.cardStatementOverrides,
      activeWorkspace,
      upsertCardStatementOverride,
    ]
  );

  const addInstallmentPlan = useCallback(
    async (input: AddInstallmentPlanInput) => {
      if (state.mode === "supabase") {
        const res = await createInstallmentPlanAction({
          workspace_id: activeWorkspace.id,
          ...input,
        });
        if (res.ok && "plan" in res && res.plan && res.installments) {
          setState((prev) => ({
            ...prev,
            installmentPlans: [res.plan!, ...prev.installmentPlans],
            installments: [...prev.installments, ...res.installments!],
          }));
        }
        return;
      }

      const card = state.creditCards.find((c) => c.id === input.card_id);
      const firstPeriod =
        input.first_period_override ||
        suggestFirstStatementPeriod(
          input.fecha_compra,
          card?.dia_cierre_habitual ?? 20,
          card?.dia_vencimiento_habitual ?? 5
        );

      const isShared = activeWorkspace.tipo === "SHARED";
      const origen = isShared ? (input.origen_fondos ?? "BOLSILLO_PERSONAL") : null;
      const modo = isShared
        ? origen === "BOLSILLO_PERSONAL"
          ? (input.modo_reintegro ?? "DESDE_POZO")
          : "NO_APLICA"
        : "NO_APLICA";

      const plan: InstallmentPlan = {
        id: `plan-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        card_id: input.card_id,
        paid_by_user_id: state.currentUser.id,
        descripcion: input.descripcion,
        monto_total: input.monto_total,
        moneda: input.moneda,
        cantidad_cuotas: input.cantidad_cuotas,
        fecha_compra: input.fecha_compra,
        es_fijo: Boolean(input.es_fijo),
        es_necesario: input.es_necesario,
        category_id: input.category_id,
        origen_fondos: origen,
        modo_reintegro: modo,
        estado_reintegro:
          isShared && origen === "BOLSILLO_PERSONAL" ? "PENDIENTE" : "NO_APLICA",
      };

      const createdInsts = generateInstallments(plan, firstPeriod);
      setState((prev) => ({
        ...prev,
        installmentPlans: [plan, ...prev.installmentPlans],
        installments: [...prev.installments, ...createdInsts],
      }));
    },
    [state.mode, state.creditCards, state.currentUser.id, activeWorkspace]
  );

  const markStatementPaid = useCallback(
    async (cardId: string, period: string) => {
      const sealedRate = getLatestExchangeRate(
        state.exchangeRates,
        activeWorkspace.tipo_dolar_referencia,
        getTodayIso()
      );
      const planIds = new Set(
        state.installmentPlans
          .filter((p) => p.workspace_id === activeWorkspace.id && p.card_id === cardId)
          .map((p) => p.id)
      );

      setState((prev) => ({
        ...prev,
        installments: prev.installments.map((inst) =>
          planIds.has(inst.plan_id) &&
          inst.periodo_resumen === period &&
          inst.estado === "PENDIENTE"
            ? {
                ...inst,
                estado: "PAGADA",
                fx_rate_snapshot: sealedRate,
                paid_at: new Date().toISOString(),
              }
            : inst
        ),
      }));

      if (state.mode === "supabase") {
        await markStatementPaidAction({
          workspaceId: activeWorkspace.id,
          cardId,
          period,
          dolarTipo: activeWorkspace.tipo_dolar_referencia,
        });
      }
    },
    [state.mode, state.exchangeRates, state.installmentPlans, activeWorkspace]
  );

  const settleReimbursements = useCallback(async () => {
    const txSet = new Set(reimbursements.pendingTransactionIds);
    const planSet = new Set(reimbursements.pendingPlanIds);

    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) =>
        txSet.has(t.id) ? { ...t, estado_reintegro: "REINTEGRADO" } : t
      ),
      installmentPlans: prev.installmentPlans.map((p) =>
        planSet.has(p.id) ? { ...p, estado_reintegro: "REINTEGRADO" } : p
      ),
    }));

    if (state.mode === "supabase") {
      await settleReimbursementsAction({
        workspaceId: activeWorkspace.id,
        transactionIds: reimbursements.pendingTransactionIds,
        planIds: reimbursements.pendingPlanIds,
      });
    }
  }, [state.mode, reimbursements, activeWorkspace.id]);

  const addSavingsGoal = useCallback(
    async (input: {
      nombre: string;
      tipo_meta?: SavingsGoalType;
      monto_objetivo: number | null;
      monto_asignado: number;
      moneda: Currency;
      porcentaje_asignacion?: number;
      icono?: string;
      color?: string;
    }) => {
      const tipoMeta = input.tipo_meta ?? "OBJETIVO_FIJO";
      const pct = input.porcentaje_asignacion ?? 0;
      const icono = input.icono ?? "piggy-bank";
      const color = input.color ?? "#10b981";
      const completada =
        input.monto_objetivo !== null &&
        input.monto_objetivo > 0 &&
        input.monto_asignado >= input.monto_objetivo;

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("savings_goals")
          .insert({
            workspace_id: activeWorkspace.id,
            nombre: input.nombre,
            tipo_meta: tipoMeta,
            monto_objetivo: input.monto_objetivo,
            monto_asignado: input.monto_asignado,
            monto_usado: 0,
            moneda: input.moneda,
            porcentaje_asignacion: pct,
            icono,
            color,
            completada,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            savingsGoals: [...prev.savingsGoals, data as SavingsGoal],
          }));
        }
        return;
      }

      const goal: SavingsGoal = {
        id: `goal-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        nombre: input.nombre,
        tipo_meta: tipoMeta,
        monto_objetivo: input.monto_objetivo,
        monto_asignado: input.monto_asignado,
        monto_usado: 0,
        moneda: input.moneda,
        porcentaje_asignacion: pct,
        icono,
        color,
        completada,
      };
      setState((prev) => ({
        ...prev,
        savingsGoals: [...prev.savingsGoals, goal],
      }));
    },
    [state.mode, activeWorkspace.id]
  );

  const updateSavingsGoal = useCallback(
    async (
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
    ) => {
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target) return;
      const merged = { ...target, ...patch };
      const completada =
        patch.completada !== undefined
          ? patch.completada
          : merged.monto_objetivo !== null &&
              merged.monto_objetivo > 0 &&
              merged.monto_asignado >= merged.monto_objetivo;

      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.map((g) =>
          g.id === goalId ? { ...g, ...patch, completada } : g
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("savings_goals")
          .update({ ...patch, completada })
          .eq("id", goalId);
      }
    },
    [state.mode, state.savingsGoals]
  );

  const deleteSavingsGoal = useCallback(
    async (goalId: string) => {
      setState((prev) => ({
        ...prev,
        savingsGoals: prev.savingsGoals.filter((g) => g.id !== goalId),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("savings_goals").delete().eq("id", goalId);
      }
    },
    [state.mode]
  );

  const allocateToSavingsGoal = useCallback(
    async (goalId: string, delta: number) => {
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target) return;
      const rawNext = target.monto_asignado + delta;
      const nextAssigned = Math.max(
        0,
        target.moneda === "USD" ? Number(rawNext.toFixed(2)) : Math.round(rawNext)
      );
      const completada =
        target.monto_objetivo !== null && target.monto_objetivo > 0
          ? nextAssigned >= target.monto_objetivo
          : target.completada;

      await applyGoalBalanceUpdates([
        { goalId, nextAsignado: nextAssigned, completada },
      ]);
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const withdrawFromSavingsGoal = useCallback(
    async (
      goalId: string,
      amount: number,
      mode: "USE" | "RELEASE",
      markCompleted?: boolean
    ) => {
      const target = state.savingsGoals.find((g) => g.id === goalId);
      if (!target || !Number.isFinite(amount) || amount <= 0) return;
      const actual = Math.min(amount, target.monto_asignado);
      const roundVal = (v: number) =>
        target.moneda === "USD" ? Number(v.toFixed(2)) : Math.round(v);
      const nextAssigned = Math.max(0, roundVal(target.monto_asignado - actual));
      const nextUsado =
        mode === "USE"
          ? Math.max(0, roundVal((target.monto_usado ?? 0) + actual))
          : target.monto_usado ?? 0;
      const completada = markCompleted ?? target.completada;

      await applyGoalBalanceUpdates([
        { goalId, nextAsignado: nextAssigned, nextUsado, completada },
      ]);
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const transferBetweenSavingsGoals = useCallback(
    async (
      fromGoalId: string,
      toGoalId: string,
      amountInFromCurrency: number
    ) => {
      if (
        fromGoalId === toGoalId ||
        !Number.isFinite(amountInFromCurrency) ||
        amountInFromCurrency <= 0
      ) {
        return;
      }
      const fromGoal = state.savingsGoals.find((g) => g.id === fromGoalId);
      const toGoal = state.savingsGoals.find((g) => g.id === toGoalId);
      if (!fromGoal || !toGoal) return;

      const actualFrom = Math.min(amountInFromCurrency, fromGoal.monto_asignado);
      if (actualFrom <= 0) return;

      const creditTo = convertGoalCurrency(
        actualFrom,
        fromGoal.moneda,
        toGoal.moneda,
        currentFxRate
      );

      const roundFor = (val: number, cur: Currency) =>
        cur === "USD" ? Number(val.toFixed(2)) : Math.round(val);

      const nextFromAssigned = Math.max(
        0,
        roundFor(fromGoal.monto_asignado - actualFrom, fromGoal.moneda)
      );
      const nextToAssigned = Math.max(
        0,
        roundFor(toGoal.monto_asignado + creditTo, toGoal.moneda)
      );

      const fromCompleted =
        fromGoal.monto_objetivo !== null && fromGoal.monto_objetivo > 0
          ? nextFromAssigned >= fromGoal.monto_objetivo
          : fromGoal.completada;
      const toCompleted =
        toGoal.monto_objetivo !== null && toGoal.monto_objetivo > 0
          ? nextToAssigned >= toGoal.monto_objetivo
          : toGoal.completada;

      await applyGoalBalanceUpdates([
        { goalId: fromGoal.id, nextAsignado: nextFromAssigned, completada: fromCompleted },
        { goalId: toGoal.id, nextAsignado: nextToAssigned, completada: toCompleted },
      ]);
    },
    [state.savingsGoals, currentFxRate, applyGoalBalanceUpdates]
  );

  const distributeSavingsByPercentages = useCallback(
    async (amount: number, currency: Currency) => {
      const wsGoals = state.savingsGoals.filter(
        (g) => g.workspace_id === activeWorkspace.id
      );
      const slices = calculateProportionalDistribution({
        amount,
        currency,
        goals: wsGoals,
        fxRate: currentFxRate,
      });
      if (slices.length === 0) return [];

      const updates = slices
        .map((slice) => {
          const goal = wsGoals.find((g) => g.id === slice.goalId);
          if (!goal) return null;
          const nextAssigned =
            goal.moneda === "USD"
              ? Number((goal.monto_asignado + slice.deltaInGoalCurrency).toFixed(2))
              : Math.round(goal.monto_asignado + slice.deltaInGoalCurrency);
          const completada =
            goal.monto_objetivo !== null && goal.monto_objetivo > 0
              ? nextAssigned >= goal.monto_objetivo
              : goal.completada;
          return {
            goalId: goal.id,
            nextAsignado: nextAssigned,
            completada,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      await applyGoalBalanceUpdates(updates);
      return slices;
    },
    [state.savingsGoals, activeWorkspace.id, currentFxRate, applyGoalBalanceUpdates]
  );

  const allocateSavingsManually = useCallback(
    async (
      entries: Array<{ goalId: string; amountInGoalCurrency: number }>
    ) => {
      const updates = entries
        .filter(
          (e) =>
            Number.isFinite(e.amountInGoalCurrency) && e.amountInGoalCurrency > 0
        )
        .map((e) => {
          const goal = state.savingsGoals.find((g) => g.id === e.goalId);
          if (!goal) return null;
          const rawNext = goal.monto_asignado + e.amountInGoalCurrency;
          const nextAsignado = Math.max(
            0,
            goal.moneda === "USD" ? Number(rawNext.toFixed(2)) : Math.round(rawNext)
          );
          const completada =
            goal.monto_objetivo !== null && goal.monto_objetivo > 0
              ? nextAsignado >= goal.monto_objetivo
              : goal.completada;
          return { goalId: goal.id, nextAsignado, completada };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (updates.length === 0) return 0;
      await applyGoalBalanceUpdates(updates);
      return updates.length;
    },
    [state.savingsGoals, applyGoalBalanceUpdates]
  );

  const updateWorkspaceConfig = useCallback(
    async (patch: Partial<Workspace>) => {
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.id === activeWorkspace.id ? { ...w, ...patch } : w
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("workspaces").update(patch).eq("id", activeWorkspace.id);
      }
    },
    [state.mode, activeWorkspace.id]
  );

  const updateMemberContributionPct = useCallback(
    async (memberId: string, pct: number) => {
      setState((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, porcentaje_aporte: pct } : m
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("workspace_members")
          .update({ porcentaje_aporte: pct })
          .eq("id", memberId);
      }
    },
    [state.mode]
  );

  const updateProfileTelegramId = useCallback(
    async (telegramChatId: string) => {
      const clean = telegramChatId.trim() || null;
      setState((prev) => ({
        ...prev,
        currentUser: { ...prev.currentUser, telegram_chat_id: clean },
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("profiles")
          .update({ telegram_chat_id: clean })
          .eq("id", state.currentUser.id);
      }
    },
    [state.mode, state.currentUser.id]
  );

  const addKeywordRule = useCallback(
    async (input: {
      palabra_clave: string;
      category_id: string;
      es_fijo: boolean;
      es_necesario: boolean;
    }) => {
      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("keyword_rules")
          .insert({
            workspace_id: activeWorkspace.id,
            ...input,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            keywordRules: [...prev.keywordRules, data as KeywordRule],
          }));
        }
        return;
      }

      const rule: KeywordRule = {
        id: `rule-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        ...input,
      };
      setState((prev) => ({
        ...prev,
        keywordRules: [...prev.keywordRules, rule],
      }));
    },
    [state.mode, activeWorkspace.id]
  );

  const deleteKeywordRule = useCallback(
    async (ruleId: string) => {
      setState((prev) => ({
        ...prev,
        keywordRules: prev.keywordRules.filter((r) => r.id !== ruleId),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("keyword_rules").delete().eq("id", ruleId);
      }
    },
    [state.mode]
  );

  const addCategory = useCallback(
    async (input: {
      nombre: string;
      color: string;
      es_fijo_default?: boolean;
      es_necesario_default?: boolean;
    }): Promise<Category | null> => {
      const cleanName = input.nombre.trim();
      if (!cleanName) return null;

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("categories")
          .insert({
            workspace_id: activeWorkspace.id,
            nombre: cleanName,
            icono: "tag",
            color: input.color,
            es_fijo_default: Boolean(input.es_fijo_default),
            es_necesario_default: input.es_necesario_default ?? true,
          })
          .select("*")
          .single();
        if (data) {
          const cat = data as Category;
          setState((prev) => ({
            ...prev,
            categories: [...prev.categories, cat],
          }));
          return cat;
        }
        return null;
      }

      const cat: Category = {
        id: `cat-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspace.id,
        nombre: cleanName,
        icono: "tag",
        color: input.color,
        es_fijo_default: Boolean(input.es_fijo_default),
        es_necesario_default: input.es_necesario_default ?? true,
      };
      setState((prev) => ({
        ...prev,
        categories: [...prev.categories, cat],
      }));
      return cat;
    },
    [state.mode, activeWorkspace.id]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      setState((prev) => ({
        ...prev,
        categories: prev.categories.filter(
          (c) => !(c.id === categoryId && c.workspace_id !== null)
        ),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("categories")
          .delete()
          .eq("id", categoryId)
          .not("workspace_id", "is", null);
      }
    },
    [state.mode]
  );

  const refreshCloudState = useCallback(async () => {
    if (state.mode !== "supabase") return;
    const res = await reloadCloudDataAction();
    if (res.ok && res.data && res.data.currentUser) {
      const freshData = res.data;
      setState((prev) => ({
        ...prev,
        ...freshData,
        currentUser: freshData.currentUser ?? prev.currentUser,
      }));
    }
  }, [state.mode]);

  const createSharedWorkspace = useCallback(
    async (nombre: string, porcentajeAporte = 50) => {
      if (state.mode !== "supabase") {
        return {
          ok: false,
          error: "Creá tu cuenta en la nube para compartir un Fondo Común entre dispositivos.",
        };
      }
      const res = await createSharedWorkspaceAction({
        nombre,
        porcentajeAporteUsuario: porcentajeAporte,
      });
      if (!res.ok) {
        return { ok: false, error: res.error ?? "No se pudo crear el espacio." };
      }
      await refreshCloudState();
      if ("workspace" in res && res.workspace) {
        setActiveWorkspaceId(res.workspace.id);
      }
      return {
        ok: true,
        workspace: "workspace" in res ? res.workspace : undefined,
      };
    },
    [state.mode, refreshCloudState, setActiveWorkspaceId]
  );

  const joinSharedWorkspace = useCallback(
    async (inviteCode: string) => {
      if (state.mode !== "supabase") {
        return {
          ok: false,
          error: "Iniciá sesión en la nube para unirte con código.",
        };
      }
      const res = await joinSharedWorkspaceAction(inviteCode);
      if (!res.ok) {
        return { ok: false, error: res.error ?? "Código inválido o inexistente." };
      }
      await refreshCloudState();
      if ("workspaceId" in res && res.workspaceId) {
        setActiveWorkspaceId(res.workspaceId);
      }
      return { ok: true };
    },
    [state.mode, refreshCloudState, setActiveWorkspaceId]
  );

  const regenerateInviteCode = useCallback(
    async (workspaceId: string) => {
      if (state.mode !== "supabase") {
        return { ok: false, error: "Solo disponible en modo nube." };
      }
      const res = await regenerateInviteCodeAction(workspaceId);
      if (!res.ok || !("code" in res) || !res.code) {
        return {
          ok: false,
          error:
            "error" in res && res.error
              ? res.error
              : "No se pudo regenerar el código.",
        };
      }
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.id === workspaceId ? { ...w, invite_code: res.code! } : w
        ),
      }));
      return { ok: true, code: res.code };
    },
    [state.mode]
  );

  const leaveSharedWorkspace = useCallback(
    async (workspaceId: string) => {
      if (state.mode !== "supabase") {
        return { ok: false, error: "Solo disponible en modo nube." };
      }
      const res = await leaveSharedWorkspaceAction(workspaceId);
      if (!res.ok) {
        return {
          ok: false,
          error:
            "error" in res && res.error
              ? res.error
              : "No se pudo salir del espacio compartido.",
        };
      }
      await refreshCloudState();
      const personal = state.workspaces.find((w) => w.tipo === "PERSONAL");
      if (personal) {
        setActiveWorkspaceId(personal.id);
      }
      return { ok: true };
    },
    [state.mode, state.workspaces, refreshCloudState, setActiveWorkspaceId]
  );

  const removeWorkspaceMember = useCallback(
    async (workspaceId: string, memberUserId: string) => {
      if (state.mode !== "supabase") {
        return { ok: false, error: "Solo disponible en modo nube." };
      }
      const res = await removeWorkspaceMemberAction(workspaceId, memberUserId);
      if (!res.ok) {
        return {
          ok: false,
          error:
            "error" in res && res.error
              ? res.error
              : "No se pudo quitar al miembro.",
        };
      }
      await refreshCloudState();
      return { ok: true };
    },
    [state.mode, refreshCloudState]
  );

  const importLocalBackupToCloud = useCallback(
    async (snapshot: unknown, options?: { importShared?: boolean }) => {
      if (state.mode !== "supabase") {
        return {
          ok: false,
          error: "Primero conectate con tu cuenta en la nube para importar.",
        };
      }
      const res = await importLocalBackupAction({
        snapshot,
        importShared: options?.importShared ?? true,
      });
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      await refreshCloudState();
      return { ok: true, counts: res.counts };
    },
    [state.mode, refreshCloudState]
  );

  const signOutAccount = useCallback(async () => {
    const sb = createClient();
    if (sb) {
      await sb.auth.signOut();
    }
    window.location.assign("/login");
  }, []);

  const resetDemoData = useCallback(() => {
    if (state.mode !== "demo") return;
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
    window.localStorage.removeItem(SKIPPED_SAVINGS_RESERVE_STORAGE_KEY);
    setSkippedReserveKeys([]);
    const fresh = buildCleanStateSnapshot();
    setState(fresh);
    setActiveWorkspaceId(fresh.workspaces[0].id);
    setLastAlertMessage(null);
  }, [state.mode, setActiveWorkspaceId]);

  const value: FinanceContextValue = {
    state,
    activeWorkspace,
    activeWorkspaceId: activeWorkspace.id,
    setActiveWorkspaceId,
    selectedPeriod,
    setSelectedPeriod,
    displayCurrency,
    setDisplayCurrency,
    theme,
    toggleTheme,
    activeNavTab,
    setActiveNavTab,
    transactionsTipoFilter,
    setTransactionsTipoFilter,
    transactionsQuadrantFilter,
    setTransactionsQuadrantFilter,
    transactionsCategoryFilter,
    setTransactionsCategoryFilter,
    navigateToTransactionsWithQuadrant,
    navigateToTransactionsWithFilter,
    reconcileModalOpen,
    reconcileInitialSource,
    openReconcileModal,
    closeReconcileModal,
    quickTxModalOpen,
    quickTxPreset,
    openQuickTxModal,
    closeQuickTxModal,
    lastSuccessToast,
    showSuccessToast,
    clearSuccessToast,
    beltTighteningMode,
    setBeltTighteningMode,
    isSavingsReserveSkipped,
    setSavingsReserveSkippedForPeriod,
    latestRatesMap,
    currentFxRate,
    ratesLoading,
    refreshLiveRates,
    updateTransactionFxRate,
    syncPeriodUsdRates,
    inflationLoading,
    refreshInflationRates,
    upsertInflationRate,
    budgetSummary,
    reimbursements,
    householdFund,
    savingsSummary,
    cashWallet,
    futureCommitments,
    futureCommitmentsWithFixed,
    futureInstallmentReleases,
    historicalUsdSeries,
    lastAlertMessage,
    clearAlertMessage,
    addTransaction,
    updateTransaction,
    toggleTransactionFijo,
    toggleTransactionNecesario,
    toggleInstallmentPlanFijo,
    toggleInstallmentPlanNecesario,
    updateTransactionCategory,
    updateInstallmentPlanCategory,
    updateInstallmentPlan,
    deleteTransaction,
    clearTransactionsBulk,
    confirmPendingTransaction,
    createSharedContribution,
    reconcileCashWallet,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    upsertCardStatementOverride,
    addInstallmentPlan,
    deleteInstallmentPlan,
    markStatementPaid,
    addRecurringTemplate,
    updateRecurringTemplate,
    deleteRecurringTemplate,
    confirmRecurringTemplateForPeriod,
    importReconciledStatementItems,
    settleReimbursements,
    addSavingsGoal,
    updateSavingsGoal,
    deleteSavingsGoal,
    allocateToSavingsGoal,
    withdrawFromSavingsGoal,
    transferBetweenSavingsGoals,
    distributeSavingsByPercentages,
    allocateSavingsManually,
    updateWorkspaceConfig,
    updateMemberContributionPct,
    updateProfileTelegramId,
    addKeywordRule,
    deleteKeywordRule,
    addCategory,
    deleteCategory,
    refreshCloudState,
    createSharedWorkspace,
    joinSharedWorkspace,
    regenerateInviteCode,
    leaveSharedWorkspace,
    removeWorkspaceMember,
    importLocalBackupToCloud,
    signOutAccount,
    resetDemoData,
  };

  return (
    <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
  );
}

export function useFinance() {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error("useFinance debe usarse dentro de FinanceProvider");
  }
  return ctx;
}
