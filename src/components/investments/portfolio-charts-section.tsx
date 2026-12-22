"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { PortfolioCompositionChartCard } from "@/components/investments/charts/portfolio-composition-chart";
import {
  PassiveBenchmarksComparisonCard,
  PortfolioGrowthChartCard,
} from "@/components/investments/charts/portfolio-growth-chart";
import { useInvestments } from "@/context/investments-context";
import {
  buildPortfolioGrowthSeries,
  filterGrowthSeriesByRange,
} from "@/lib/investments/portfolio-analytics";
import type {
  InvestmentAssetClass,
  PortfolioGrowthPoint,
  PortfolioGrowthRange,
  PortfolioHistoryPayload,
} from "@/types/investments";

export function PortfolioChartsSection({
  classFilter,
  onToggleClassFilter,
  onSeriesLoaded,
}: {
  classFilter: InvestmentAssetClass | "ALL";
  onToggleClassFilter: (cls: InvestmentAssetClass) => void;
  onSeriesLoaded?: (points: PortfolioGrowthPoint[]) => void;
}) {
  const {
    assets,
    transactions,
    quotes,
    exchangeRates,
    latestRatesMap,
    settings,
    displayCurrency,
    theme,
    portfolioSummary,
    setSelectedAssetId,
  } = useInvestments();

  const [range, setRange] = useState<PortfolioGrowthRange>("ALL");
  const [showSpyLine, setShowSpyLine] = useState(true);
  const [showGlobalLine, setShowGlobalLine] = useState(true);
  const [showBtcLine, setShowBtcLine] = useState(true);

  const [historyData, setHistoryData] =
    useState<PortfolioHistoryPayload | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const isDark = theme === "dark";

  const historyFetchMeta = useMemo(() => {
    const usedIds = new Set(transactions.map((t) => t.asset_id));
    const relevantAssets = assets.filter((a) => usedIds.has(a.id));
    let minDate: string | null = null;
    for (const tx of transactions) {
      const normalized = String(tx.fecha ?? "").trim().slice(0, 10);
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(normalized) &&
        (!minDate || normalized < minDate)
      ) {
        minDate = normalized;
      }
    }
    const fingerprint =
      relevantAssets
        .map(
          (a) =>
            `${a.id}:${a.ticker}:${a.ticker_usa ?? ""}:${a.ratio_cedear ?? ""}`
        )
        .sort()
        .join("|") + `::${minDate ?? ""}::${settings.dolar_referencia}`;
    return { relevantAssets, minDate, fingerprint };
  }, [assets, transactions, settings.dolar_referencia]);

  const relevantAssetsRef = useRef(historyFetchMeta.relevantAssets);
  relevantAssetsRef.current = historyFetchMeta.relevantAssets;

  const fetchPortfolioHistory = async (forceRefresh = false) => {
    const targetAssets = relevantAssetsRef.current;
    if (targetAssets.length === 0 || !historyFetchMeta.minDate) return;

    setHistoryLoading(true);
    try {
      const res = await fetch("/api/investments/portfolio-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assets: targetAssets,
          startDate: historyFetchMeta.minDate,
          referenceDollar: settings.dolar_referencia,
          forceRefresh,
        }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        ok?: boolean;
      } & Partial<PortfolioHistoryPayload>;
      if (json.ok && json.pricesByAssetId) {
        setHistoryData({
          pricesByAssetId: json.pricesByAssetId,
          fxByType: json.fxByType ?? {},
          benchmarksBySymbol: json.benchmarksBySymbol ?? {},
          fetchedAt: json.fetchedAt ?? new Date().toISOString(),
        });
      }
    } catch {
      // Mantiene fallback basado en operaciones + cotizaciones en vivo
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (!historyFetchMeta.minDate || relevantAssetsRef.current.length === 0) {
      return;
    }
    let cancelled = false;
    const run = async () => {
      setHistoryLoading(true);
      try {
        const res = await fetch("/api/investments/portfolio-history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assets: relevantAssetsRef.current,
            startDate: historyFetchMeta.minDate,
            referenceDollar: settings.dolar_referencia,
            forceRefresh: false,
          }),
        });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          ok?: boolean;
        } & Partial<PortfolioHistoryPayload>;
        if (!cancelled && json.ok && json.pricesByAssetId) {
          setHistoryData({
            pricesByAssetId: json.pricesByAssetId,
            fxByType: json.fxByType ?? {},
            benchmarksBySymbol: json.benchmarksBySymbol ?? {},
            fetchedAt: json.fetchedAt ?? new Date().toISOString(),
          });
        }
      } catch {
        // Fallback silencioso a datos locales
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [
    historyFetchMeta.fingerprint,
    historyFetchMeta.minDate,
    settings.dolar_referencia,
  ]);

  const fullGrowth = useMemo(
    () =>
      buildPortfolioGrowthSeries({
        assets,
        transactions,
        quotesByAssetId: quotes,
        ratesMap: latestRatesMap,
        referenceDollar: settings.dolar_referencia,
        exchangeRates,
        historicalPricesByAssetId: historyData?.pricesByAssetId,
        historicalFxByType: historyData?.fxByType,
        benchmarkPricesBySymbol: historyData?.benchmarksBySymbol,
      }),
    [
      assets,
      transactions,
      quotes,
      latestRatesMap,
      settings.dolar_referencia,
      exchangeRates,
      historyData,
    ]
  );

  const rangedPoints = useMemo(
    () =>
      filterGrowthSeriesByRange({
        points: fullGrowth.points,
        range,
      }),
    [fullGrowth.points, range]
  );

  useEffect(() => {
    onSeriesLoaded?.(fullGrowth.points);
  }, [fullGrowth.points, onSeriesLoaded]);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        <PortfolioGrowthChartCard
          rangedPoints={rangedPoints}
          fullGrowth={fullGrowth}
          displayCurrency={displayCurrency}
          isDark={isDark}
          range={range}
          setRange={setRange}
          showSpyLine={showSpyLine}
          setShowSpyLine={setShowSpyLine}
          showGlobalLine={showGlobalLine}
          setShowGlobalLine={setShowGlobalLine}
          showBtcLine={showBtcLine}
          setShowBtcLine={setShowBtcLine}
          historyLoading={historyLoading}
          onRefreshHistory={() => void fetchPortfolioHistory(true)}
        />

        <PortfolioCompositionChartCard
          portfolioSummary={portfolioSummary}
          displayCurrency={displayCurrency}
          isDark={isDark}
          classFilter={classFilter}
          onToggleClassFilter={onToggleClassFilter}
          onSelectAssetId={(id) => setSelectedAssetId(id)}
        />
      </div>

      <PassiveBenchmarksComparisonCard
        portfolioSummary={portfolioSummary}
        fullGrowth={fullGrowth}
        displayCurrency={displayCurrency}
        isDark={isDark}
        historyLoading={historyLoading}
        showSpyLine={showSpyLine}
        setShowSpyLine={setShowSpyLine}
        showGlobalLine={showGlobalLine}
        setShowGlobalLine={setShowGlobalLine}
        showBtcLine={showBtcLine}
        setShowBtcLine={setShowBtcLine}
      />
    </div>
  );
}
