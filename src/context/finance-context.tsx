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
import { buildCleanStateSnapshot, type FinanceStateSnapshot } from "@/lib/demo-data";
import {
  calculateCashWalletBalance,
  calculateCoupleReimbursements,
  calculateHouseholdFund,
  calculateUnifiedBudget,
  getHistoricalUsdSeries,
} from "@/lib/finance/budget";
import { calculateFutureCommitmentsWithFixed } from "@/lib/finance/fixed-commitments";
import {
  getFutureCardCommitments,
  getFutureInstallmentReleases,
} from "@/lib/finance/installments";
import { calculateWorkspaceSavingsSummary } from "@/lib/finance/savings";
import { getTodayIso } from "@/lib/utils";
import {
  DEMO_STORAGE_KEY,
  LEGACY_DEMO_KEYS,
  normalizeDemoSnapshot,
  type FinanceContextValue,
} from "./finance/types";
import { useFinanceCards } from "./finance/use-finance-cards";
import { useFinanceRates } from "./finance/use-finance-rates";
import { useFinanceSavings } from "./finance/use-finance-savings";
import { useFinanceTransactions } from "./finance/use-finance-transactions";
import { useFinanceUi } from "./finance/use-finance-ui";
import { useFinanceWorkspace } from "./finance/use-finance-workspace";

export type {
  AddInstallmentPlanInput,
  AddTransactionInput,
  AppTheme,
  NavTab,
  QuadrantFilter,
  QuickTxPreset,
  SuccessToastMessage,
  UpdateInstallmentPlanInput,
  UpdateTransactionInput,
} from "./finance/types";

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

  const ui = useFinanceUi({ activeWorkspaceId: activeWorkspace.id });

  const rates = useFinanceRates({
    state,
    setState,
    activeWorkspace,
    selectedPeriod: ui.selectedPeriod,
    showSuccessToast: ui.showSuccessToast,
  });

  const budgetSummary = useMemo(
    () =>
      calculateUnifiedBudget({
        workspace: activeWorkspace,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        cards: state.creditCards,
        period: ui.selectedPeriod,
        displayCurrency: ui.displayCurrency,
        currentFxRate: rates.currentFxRate,
        statementOverrides: state.cardStatementOverrides,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.creditCards,
      ui.selectedPeriod,
      ui.displayCurrency,
      rates.currentFxRate,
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
        currentFxRate: rates.currentFxRate,
      }),
    [
      activeWorkspace.id,
      state.members,
      state.transactions,
      state.installmentPlans,
      rates.currentFxRate,
    ]
  );

  const householdFund = useMemo(
    () =>
      calculateHouseholdFund({
        workspaceId: activeWorkspace.id,
        transactions: state.transactions,
        goals: state.savingsGoals,
        currentFxRate: rates.currentFxRate,
      }),
    [
      activeWorkspace.id,
      state.transactions,
      state.savingsGoals,
      rates.currentFxRate,
    ]
  );

  const savingsSummary = useMemo(
    () =>
      calculateWorkspaceSavingsSummary({
        workspace: activeWorkspace,
        transactions: state.transactions,
        goals: state.savingsGoals,
        currentFxRate: rates.currentFxRate,
        currentPeriod: ui.selectedPeriod,
        householdFund:
          activeWorkspace.tipo === "SHARED" ? householdFund : undefined,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.savingsGoals,
      rates.currentFxRate,
      ui.selectedPeriod,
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
        startPeriod: ui.selectedPeriod,
        monthsCount: 12,
        currentFxRate: rates.currentFxRate,
      }),
    [
      state.installmentPlans,
      state.installments,
      state.creditCards,
      activeWorkspace.id,
      ui.selectedPeriod,
      rates.currentFxRate,
    ]
  );

  const futureCommitmentsWithFixed = useMemo(
    () =>
      calculateFutureCommitmentsWithFixed({
        workspaceId: activeWorkspace.id,
        startPeriod: ui.selectedPeriod,
        currentFxRate: rates.currentFxRate,
        futureCommitments,
        recurringTemplates: state.recurringTemplates,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        categories: state.categories,
      }),
    [
      activeWorkspace.id,
      ui.selectedPeriod,
      rates.currentFxRate,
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
        startPeriod: ui.selectedPeriod,
        monthsCount: 12,
        currentFxRate: rates.currentFxRate,
      }),
    [
      state.installmentPlans,
      state.installments,
      state.creditCards,
      activeWorkspace.id,
      ui.selectedPeriod,
      rates.currentFxRate,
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
        endPeriod: ui.selectedPeriod,
        currentFxRate: rates.currentFxRate,
      }),
    [
      activeWorkspace.id,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.cardStatementOverrides,
      ui.selectedPeriod,
      rates.currentFxRate,
    ]
  );

  const savingsActions = useFinanceSavings({
    state,
    setState,
    activeWorkspaceId: activeWorkspace.id,
    currentFxRate: rates.currentFxRate,
  });

  const txActions = useFinanceTransactions({
    state,
    setState,
    activeWorkspace,
    displayCurrency: ui.displayCurrency,
    cashWalletSaldoTeoricoArs: cashWallet.saldoTeoricoArs,
    setLastAlertMessage: ui.setLastAlertMessage,
    applyGoalBalanceUpdates: savingsActions.applyGoalBalanceUpdates,
  });

  const cardActions = useFinanceCards({
    state,
    setState,
    activeWorkspace,
    currentFxRate: rates.currentFxRate,
    reimbursements,
  });

  const workspaceActions = useFinanceWorkspace({
    state,
    setState,
    activeWorkspaceId: activeWorkspace.id,
    setActiveWorkspaceId,
    setSkippedReserveKeys: ui.setSkippedReserveKeys,
    setLastAlertMessage: ui.setLastAlertMessage,
  });

  const value: FinanceContextValue = {
    state,
    activeWorkspace,
    activeWorkspaceId: activeWorkspace.id,
    setActiveWorkspaceId,
    selectedPeriod: ui.selectedPeriod,
    setSelectedPeriod: ui.setSelectedPeriod,
    displayCurrency: ui.displayCurrency,
    setDisplayCurrency: ui.setDisplayCurrency,
    theme: ui.theme,
    toggleTheme: ui.toggleTheme,
    activeNavTab: ui.activeNavTab,
    setActiveNavTab: ui.setActiveNavTab,
    transactionsTipoFilter: ui.transactionsTipoFilter,
    setTransactionsTipoFilter: ui.setTransactionsTipoFilter,
    transactionsQuadrantFilter: ui.transactionsQuadrantFilter,
    setTransactionsQuadrantFilter: ui.setTransactionsQuadrantFilter,
    transactionsCategoryFilter: ui.transactionsCategoryFilter,
    setTransactionsCategoryFilter: ui.setTransactionsCategoryFilter,
    navigateToTransactionsWithQuadrant: ui.navigateToTransactionsWithQuadrant,
    navigateToTransactionsWithFilter: ui.navigateToTransactionsWithFilter,
    reconcileModalOpen: ui.reconcileModalOpen,
    reconcileInitialSource: ui.reconcileInitialSource,
    openReconcileModal: ui.openReconcileModal,
    closeReconcileModal: ui.closeReconcileModal,
    quickTxModalOpen: ui.quickTxModalOpen,
    quickTxPreset: ui.quickTxPreset,
    openQuickTxModal: ui.openQuickTxModal,
    closeQuickTxModal: ui.closeQuickTxModal,
    lastSuccessToast: ui.lastSuccessToast,
    showSuccessToast: ui.showSuccessToast,
    clearSuccessToast: ui.clearSuccessToast,
    beltTighteningMode: ui.beltTighteningMode,
    setBeltTighteningMode: ui.setBeltTighteningMode,
    isSavingsReserveSkipped: ui.isSavingsReserveSkipped,
    setSavingsReserveSkippedForPeriod: ui.setSavingsReserveSkippedForPeriod,
    latestRatesMap: rates.latestRatesMap,
    currentFxRate: rates.currentFxRate,
    ratesLoading: rates.ratesLoading,
    refreshLiveRates: rates.refreshLiveRates,
    updateTransactionFxRate: rates.updateTransactionFxRate,
    syncPeriodUsdRates: rates.syncPeriodUsdRates,
    inflationLoading: rates.inflationLoading,
    refreshInflationRates: rates.refreshInflationRates,
    upsertInflationRate: rates.upsertInflationRate,
    budgetSummary,
    reimbursements,
    householdFund,
    savingsSummary,
    cashWallet,
    futureCommitments,
    futureCommitmentsWithFixed,
    futureInstallmentReleases,
    historicalUsdSeries,
    lastAlertMessage: ui.lastAlertMessage,
    clearAlertMessage: ui.clearAlertMessage,
    addTransaction: txActions.addTransaction,
    updateTransaction: txActions.updateTransaction,
    toggleTransactionFijo: txActions.toggleTransactionFijo,
    toggleTransactionNecesario: txActions.toggleTransactionNecesario,
    toggleInstallmentPlanFijo: cardActions.toggleInstallmentPlanFijo,
    toggleInstallmentPlanNecesario: cardActions.toggleInstallmentPlanNecesario,
    updateTransactionCategory: txActions.updateTransactionCategory,
    updateInstallmentPlanCategory: cardActions.updateInstallmentPlanCategory,
    updateInstallmentPlan: cardActions.updateInstallmentPlan,
    deleteTransaction: txActions.deleteTransaction,
    clearTransactionsBulk: txActions.clearTransactionsBulk,
    confirmPendingTransaction: txActions.confirmPendingTransaction,
    createSharedContribution: txActions.createSharedContribution,
    reconcileCashWallet: txActions.reconcileCashWallet,
    addCreditCard: cardActions.addCreditCard,
    updateCreditCard: cardActions.updateCreditCard,
    deleteCreditCard: cardActions.deleteCreditCard,
    upsertCardStatementOverride: cardActions.upsertCardStatementOverride,
    addInstallmentPlan: cardActions.addInstallmentPlan,
    deleteInstallmentPlan: cardActions.deleteInstallmentPlan,
    markStatementPaid: cardActions.markStatementPaid,
    addRecurringTemplate: txActions.addRecurringTemplate,
    updateRecurringTemplate: txActions.updateRecurringTemplate,
    deleteRecurringTemplate: txActions.deleteRecurringTemplate,
    confirmRecurringTemplateForPeriod: txActions.confirmRecurringTemplateForPeriod,
    importReconciledStatementItems: cardActions.importReconciledStatementItems,
    settleReimbursements: cardActions.settleReimbursements,
    addSavingsGoal: savingsActions.addSavingsGoal,
    updateSavingsGoal: savingsActions.updateSavingsGoal,
    deleteSavingsGoal: savingsActions.deleteSavingsGoal,
    allocateToSavingsGoal: savingsActions.allocateToSavingsGoal,
    withdrawFromSavingsGoal: savingsActions.withdrawFromSavingsGoal,
    transferBetweenSavingsGoals: savingsActions.transferBetweenSavingsGoals,
    distributeSavingsByPercentages: savingsActions.distributeSavingsByPercentages,
    allocateSavingsManually: savingsActions.allocateSavingsManually,
    updateWorkspaceConfig: workspaceActions.updateWorkspaceConfig,
    updateMemberContributionPct: workspaceActions.updateMemberContributionPct,
    updateProfileTelegramId: workspaceActions.updateProfileTelegramId,
    addKeywordRule: workspaceActions.addKeywordRule,
    deleteKeywordRule: workspaceActions.deleteKeywordRule,
    addCategory: workspaceActions.addCategory,
    deleteCategory: workspaceActions.deleteCategory,
    refreshCloudState: workspaceActions.refreshCloudState,
    createSharedWorkspace: workspaceActions.createSharedWorkspace,
    joinSharedWorkspace: workspaceActions.joinSharedWorkspace,
    regenerateInviteCode: workspaceActions.regenerateInviteCode,
    leaveSharedWorkspace: workspaceActions.leaveSharedWorkspace,
    removeWorkspaceMember: workspaceActions.removeWorkspaceMember,
    importLocalBackupToCloud: workspaceActions.importLocalBackupToCloud,
    signOutAccount: workspaceActions.signOutAccount,
    resetDemoData: workspaceActions.resetDemoData,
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
