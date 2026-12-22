"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FinanceStateSnapshot } from "@/lib/demo-data";
import {
  DEFAULT_FALLBACK_RATES,
  getLatestExchangeRate,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { createClient } from "@/lib/supabase/client";
import { getEffectiveTransactionPeriod, getTodayIso } from "@/lib/utils";
import type { ExchangeRate, InflationRate, Workspace } from "@/types/finance";
import { isLegacyFakeSeedRate, type SuccessToastMessage } from "./types";

export function useFinanceRates(params: {
  state: FinanceStateSnapshot;
  setState: React.Dispatch<React.SetStateAction<FinanceStateSnapshot>>;
  activeWorkspace: Workspace;
  selectedPeriod: string;
  showSuccessToast: (toast: SuccessToastMessage) => void;
}) {
  const { state, setState, activeWorkspace, selectedPeriod, showSuccessToast } =
    params;

  const [ratesLoading, setRatesLoading] = useState<boolean>(false);
  const [inflationLoading, setInflationLoading] = useState<boolean>(false);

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
    [state.mode, setState]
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
    [state.mode, state.transactions, activeWorkspace.id, setState]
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
      setState,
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
  }, [setState]);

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
    [state.mode, setState]
  );

  return {
    latestRatesMap,
    currentFxRate,
    ratesLoading,
    refreshLiveRates,
    updateTransactionFxRate,
    syncPeriodUsdRates,
    inflationLoading,
    refreshInflationRates,
    upsertInflationRate,
  };
}
