"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { MovementTipoFilter } from "@/lib/finance/movement-sorting";
import { getCurrentPeriod } from "@/lib/utils";
import type { Currency } from "@/types/finance";
import {
  SKIPPED_SAVINGS_RESERVE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  type AppTheme,
  type NavTab,
  type QuadrantFilter,
  type QuickTxPreset,
  type SuccessToastMessage,
} from "./types";

export function useFinanceUi(params: { activeWorkspaceId: string }) {
  const { activeWorkspaceId } = params;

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
  const [lastAlertMessage, setLastAlertMessage] = useState<string | null>(null);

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

  const isSavingsReserveSkipped = useMemo(
    () => skippedReserveKeys.includes(`${activeWorkspaceId}:${selectedPeriod}`),
    [skippedReserveKeys, activeWorkspaceId, selectedPeriod]
  );

  const setSavingsReserveSkippedForPeriod = useCallback(
    (skipped: boolean, period?: string, workspaceId?: string) => {
      const key = `${workspaceId ?? activeWorkspaceId}:${period ?? selectedPeriod}`;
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
    [activeWorkspaceId, selectedPeriod]
  );

  const clearAlertMessage = useCallback(() => setLastAlertMessage(null), []);

  return {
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
    skippedReserveKeys,
    setSkippedReserveKeys,
    isSavingsReserveSkipped,
    setSavingsReserveSkippedForPeriod,
    lastAlertMessage,
    setLastAlertMessage,
    clearAlertMessage,
  };
}
