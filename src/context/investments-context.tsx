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
  bulkCreateInvestmentTransactionsAction,
  createInvestmentTransactionAction,
  deleteInvestmentAssetAction,
  deleteInvestmentTransactionAction,
  deleteRetirementScenarioAction,
  deleteValuationAction,
  saveTargetWeightsAction,
  toggleValuationFavoriteAction,
  updateAssetFixedIncomeMetaAction,
  updateAssetManualPriceAction,
  updateFeaturedWatchlistAction,
  updateInvestmentTransactionAction,
  upsertInvestmentAssetAction,
  upsertInvestmentSettingsAction,
  upsertRetirementScenarioAction,
  upsertValuationAction,
} from "@/actions/investments-actions";
import {
  DEFAULT_FALLBACK_RATES,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { DEFAULT_INVESTMENT_SETTINGS } from "@/lib/investments/catalog";
import { calculatePortfolioSummary } from "@/lib/investments/portfolio-engine";
import { createClient } from "@/lib/supabase/client";
import type {
  Currency,
  ExchangeRate,
  ExchangeRateType,
  Profile,
} from "@/types/finance";
import type {
  CedearRatiosSnapshot,
  FairValueProfile,
  FixedIncomeMetadata,
  HydratedInvestmentsData,
  InvestmentAsset,
  InvestmentAssetClass,
  InvestmentFxType,
  InvestmentSettings,
  InvestmentTransaction,
  InvestmentTransactionType,
  MarketQuote,
  PortfolioSummary,
  QualityLabel,
  RetirementCompounding,
  RetirementScenario,
  RetirementWindowMonths,
  SavedValuation,
  ValuationConviction,
  ValuationMoat,
  ValuationProfile,
  ValuationThesisState,
} from "@/types/investments";

const THEME_STORAGE_KEY = "finanzas_theme";
const LOCAL_INV_STORAGE_KEY = "inv_local_v1";
const CEDEAR_RATIOS_STORAGE_KEY = "finanzas_inv_cedear_ratios_v1";
const LEGACY_FEATURED_WATCHLIST_KEY = "finanzas_rgg_destacados_watchlist_v1";
const ALT_LEGACY_WATCHLIST_KEY = "inv_destacados_watchlist_v1";

export type AppTheme = "light" | "dark";

export interface OperationModalPreset {
  assetId?: string;
  catalogTicker?: string;
  tipo?: InvestmentTransactionType;
  assetClass?: InvestmentAssetClass;
  editingTransaction?: InvestmentTransaction;
  cantidad?: number;
  precio_unitario?: number;
  moneda?: Currency;
  fecha?: string;
  notas?: string;
}

export interface UpsertAssetInput {
  id?: string;
  ticker: string;
  ticker_usd?: string | null;
  ticker_usa?: string | null;
  fci_slug?: string | null;
  nombre: string;
  asset_class: InvestmentAssetClass;
  valuation_profile: ValuationProfile;
  moneda_cotizacion: Currency;
  ratio_cedear?: number | null;
  quote_unit_divisor: number;
  sector?: string | null;
  en_watchlist?: boolean;
  precio_manual_ars?: number | null;
  precio_manual_usd?: number | null;
  fixed_income_meta?: FixedIncomeMetadata | null;
}

export interface CreateTransactionInput {
  asset_id?: string;
  new_asset?: Omit<UpsertAssetInput, "id">;
  tipo: InvestmentTransactionType;
  fecha: string;
  cantidad: number;
  precio_unitario: number;
  moneda: Currency;
  comision: number;
  impuestos: number;
  fx_rate_snapshot: number;
  fx_rate_tipo: InvestmentFxType;
  split_factor?: number | null;
  broker?: string | null;
  notas?: string | null;
}

export interface SaveRetirementScenarioInput {
  id?: string;
  nombre: string;
  capital_inicial_usd: number;
  aporte_mensual_usd: number;
  tasa_real_anual_pct: number;
  anios: number;
  gasto_mensual_objetivo_usd: number;
  swr_pct: number;
  capitalizacion: RetirementCompounding;
  usar_datos_finanzas: boolean;
  ventana_finanzas_meses: RetirementWindowMonths;
  es_principal?: boolean;
  volatilidad_anual_pct?: number;
  ingreso_pasivo_extra_usd?: number;
}

export interface SaveValuationInput {
  ticker: string;
  ticker_cedear?: string | null;
  nombre: string;
  valuation_profile: FairValueProfile;
  ratio_cedear?: number | null;
  sector?: string | null;
  pais?: string | null;
  moneda_analisis?: string;
  precio_actual_usd: number;
  fair_value_usd: number;
  fair_value_conservador_usd?: number | null;
  fair_value_optimista_usd?: number | null;
  fair_value_referencia_usd?: number | null;
  referencia_fuente?: string | null;
  estado_tesis?: ValuationThesisState;
  conviccion?: ValuationConviction | null;
  moat_manual?: ValuationMoat | null;
  es_favorito?: boolean;
  margen_seguridad_pct: number;
  upside_pct: number;
  cagr_proyectado_pct?: number | null;
  quality_score: number;
  quality_label: QualityLabel;
  inputs_json: Record<string, unknown>;
  fundamentals_snapshot_json: Record<string, unknown>;
  notas?: string | null;
}

interface ToastState {
  message: string;
  kind: "success" | "error";
}

interface InvestmentsContextValue {
  mode: "supabase" | "demo";
  currentUser: Profile | null;
  settings: InvestmentSettings;
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  retirementScenarios: RetirementScenario[];
  valuations: SavedValuation[];
  exchangeRates: ExchangeRate[];
  latestRatesMap: Record<ExchangeRateType, number>;
  displayCurrency: Currency;
  setDisplayCurrency: (currency: Currency) => void;
  theme: AppTheme;
  toggleTheme: () => void;
  quotes: Record<string, MarketQuote>;
  quotesLoading: boolean;
  lastQuotesUpdatedAt: string | null;
  ratesLoading: boolean;
  cedearRatiosSnapshot: CedearRatiosSnapshot | null;
  cedearRatiosMap: Record<string, number>;
  cedearRatiosSyncing: boolean;
  portfolioSummary: PortfolioSummary;
  operationModalOpen: boolean;
  operationPreset: OperationModalPreset | null;
  openOperationModal: (preset?: OperationModalPreset) => void;
  closeOperationModal: () => void;
  brokerImportModalOpen: boolean;
  openBrokerImportModal: () => void;
  closeBrokerImportModal: () => void;
  selectedAssetId: string | null;
  setSelectedAssetId: (id: string | null) => void;
  toast: ToastState | null;
  clearToast: () => void;
  showToast: (message: string, kind?: "success" | "error") => void;
  refreshQuotes: (force?: boolean) => Promise<void>;
  refreshLiveRates: (notify?: boolean) => Promise<void>;
  syncCedearRatios: (force?: boolean) => Promise<CedearRatiosSnapshot | null>;
  saveSettings: (next: InvestmentSettings) => Promise<boolean>;
  setFeaturedWatchlist: (tickers: string[]) => Promise<boolean>;
  toggleFeaturedWatchlist: (ticker: string) => Promise<boolean>;
  saveTargetWeights: (weights: Record<string, number>) => Promise<boolean>;
  upsertAsset: (input: UpsertAssetInput) => Promise<InvestmentAsset | null>;
  updateAssetFixedIncomeMeta: (
    assetId: string,
    meta: FixedIncomeMetadata | null
  ) => Promise<boolean>;
  deleteAsset: (assetId: string) => Promise<boolean>;
  updateManualPrice: (params: {
    assetId: string;
    precio_manual_ars: number | null;
    precio_manual_usd: number | null;
  }) => Promise<boolean>;
  createTransaction: (input: CreateTransactionInput) => Promise<boolean>;
  bulkCreateTransactions: (inputs: CreateTransactionInput[]) => Promise<boolean>;
  updateTransaction: (
    txId: string,
    input: Omit<CreateTransactionInput, "new_asset">
  ) => Promise<boolean>;
  deleteTransaction: (txId: string) => Promise<boolean>;
  saveRetirementScenario: (
    input: SaveRetirementScenarioInput
  ) => Promise<RetirementScenario | null>;
  deleteRetirementScenario: (scenarioId: string) => Promise<boolean>;
  saveValuation: (input: SaveValuationInput) => Promise<SavedValuation | null>;
  toggleValuationFavorite: (
    valuationId: string,
    es_favorito: boolean
  ) => Promise<boolean>;
  deleteValuation: (valuationId: string) => Promise<boolean>;
  signOutAccount: () => Promise<void>;
}

const InvestmentsContext = createContext<InvestmentsContextValue | null>(null);

export function InvestmentsProvider({
  initialData,
  children,
}: {
  initialData: HydratedInvestmentsData;
  children: React.ReactNode;
}) {
  const mode = initialData.mode;
  const [currentUser] = useState<Profile | null>(initialData.currentUser);
  const [settings, setSettings] = useState<InvestmentSettings>(
    initialData.settings
  );
  const [assets, setAssets] = useState<InvestmentAsset[]>(initialData.assets);
  const [transactions, setTransactions] = useState<InvestmentTransaction[]>(
    initialData.transactions
  );
  const [retirementScenarios, setRetirementScenarios] = useState<
    RetirementScenario[]
  >(initialData.retirementScenarios ?? []);
  const [valuations, setValuations] = useState<SavedValuation[]>(
    initialData.valuations ?? []
  );
  const [exchangeRates, setExchangeRates] = useState<ExchangeRate[]>(
    initialData.exchangeRates
  );
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>(
    initialData.initialQuotes ?? {}
  );
  const [lastQuotesUpdatedAt, setLastQuotesUpdatedAt] = useState<string | null>(
    Object.keys(initialData.initialQuotes ?? {}).length > 0
      ? new Date().toISOString()
      : null
  );

  const [displayCurrency, setDisplayCurrencyState] = useState<Currency>(
    initialData.settings.moneda_display ?? "USD"
  );
  const [theme, setTheme] = useState<AppTheme>("light");
  const [quotesLoading, setQuotesLoading] = useState(false);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [cedearRatiosSnapshot, setCedearRatiosSnapshot] =
    useState<CedearRatiosSnapshot | null>(
      initialData.cedearRatiosSnapshot ?? null
    );
  const [cedearRatiosSyncing, setCedearRatiosSyncing] = useState(false);
  const [operationModalOpen, setOperationModalOpen] = useState(false);
  const [operationPreset, setOperationPreset] =
    useState<OperationModalPreset | null>(null);
  const [brokerImportModalOpen, setBrokerImportModalOpen] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const demoHydratedRef = useRef(false);
  const watchlistMigratedRef = useRef(false);

  const showToast = useCallback(
    (message: string, kind: "success" | "error" = "success") => {
      setToast({ message, kind });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setToast(null);
      }, 4500);
    },
    []
  );

  const clearToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast(null);
  }, []);

  // Sincronizar tema claro/oscuro compartido con Finanzas
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      const isDark =
        saved === "dark" ||
        (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
      setTheme(isDark ? "dark" : "light");
      document.documentElement.classList.toggle("dark", isDark);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
        document.documentElement.classList.toggle("dark", next === "dark");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  // Cargar respaldo local cuando corre sin Supabase (modo demo)
  useEffect(() => {
    if (mode !== "demo" || demoHydratedRef.current) return;
    demoHydratedRef.current = true;
    try {
      const raw = localStorage.getItem(LOCAL_INV_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<{
        settings: InvestmentSettings;
        assets: InvestmentAsset[];
        transactions: InvestmentTransaction[];
        retirementScenarios: RetirementScenario[];
        valuations: SavedValuation[];
      }>;
      if (parsed.settings) {
        setSettings({ ...DEFAULT_INVESTMENT_SETTINGS, ...parsed.settings });
        setDisplayCurrencyState(parsed.settings.moneda_display ?? "USD");
      }
      if (Array.isArray(parsed.assets)) setAssets(parsed.assets);
      if (Array.isArray(parsed.transactions))
        setTransactions(parsed.transactions);
      if (Array.isArray(parsed.retirementScenarios))
        setRetirementScenarios(parsed.retirementScenarios);
      if (Array.isArray(parsed.valuations)) setValuations(parsed.valuations);
    } catch {
      // Ignore corrupt local state
    }
    try {
      const rawRatios = localStorage.getItem(CEDEAR_RATIOS_STORAGE_KEY);
      if (rawRatios) {
        const parsedRatios = JSON.parse(rawRatios) as CedearRatiosSnapshot;
        if (parsedRatios && typeof parsedRatios.ratios === "object") {
          setCedearRatiosSnapshot((prev) => prev ?? parsedRatios);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [mode]);

  // Migración automática única de watchlist local de Destacados hacia Supabase
  useEffect(() => {
    if (watchlistMigratedRef.current) return;
    watchlistMigratedRef.current = true;
    try {
      const raw =
        localStorage.getItem(LEGACY_FEATURED_WATCHLIST_KEY) ??
        localStorage.getItem(ALT_LEGACY_WATCHLIST_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      const legacyTickers = Array.from(
        new Set(
          parsed
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim().toUpperCase())
            .filter(Boolean)
        )
      );
      if (legacyTickers.length === 0) return;
      if ((settings.featured_watchlist ?? []).length > 0) return;

      if (mode === "demo") {
        setSettings((prev) => {
          const next = { ...prev, featured_watchlist: legacyTickers };
          persistLocalDemo(next, assets, transactions);
          return next;
        });
        return;
      }

      void updateFeaturedWatchlistAction(legacyTickers).then((res) => {
        if (res.ok) {
          setSettings((prev) => ({ ...prev, featured_watchlist: res.watchlist }));
        }
      });
    } catch {
      // Ignore storage access errors
    }
  }, [mode, settings.featured_watchlist, assets, transactions]);

  const persistLocalDemo = useCallback(
    (
      nextSettings: InvestmentSettings,
      nextAssets: InvestmentAsset[],
      nextTransactions: InvestmentTransaction[],
      nextScenarios?: RetirementScenario[],
      nextValuations?: SavedValuation[]
    ) => {
      if (mode !== "demo") return;
      try {
        localStorage.setItem(
          LOCAL_INV_STORAGE_KEY,
          JSON.stringify({
            settings: nextSettings,
            assets: nextAssets,
            transactions: nextTransactions,
            retirementScenarios: nextScenarios ?? retirementScenarios,
            valuations: nextValuations ?? valuations,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    },
    [mode, retirementScenarios, valuations]
  );

  const latestRatesMap = useMemo(() => {
    if (exchangeRates.length === 0) return DEFAULT_FALLBACK_RATES;
    return getLatestRatesMap(exchangeRates);
  }, [exchangeRates]);

  const refreshLiveRates = useCallback(
    async (notify = false) => {
      setRatesLoading(true);
      try {
        const res = await fetch("/api/exchange-rates", { cache: "no-store" });
        const json = (await res.json()) as {
          ok?: boolean;
          items?: ExchangeRate[];
        };
        if (json.items && json.items.length > 0) {
          setExchangeRates((prev) => {
            const incomingKeys = new Set(
              json.items!.map((i) => `${i.fecha}::${i.tipo}`)
            );
            const filtered = prev.filter(
              (p) => !incomingKeys.has(`${p.fecha}::${p.tipo}`)
            );
            return [...json.items!, ...filtered];
          });
          if (notify) {
            showToast("Cotizaciones del dólar actualizadas.");
          }
        }
      } catch {
        if (notify) {
          showToast("No se pudo actualizar DolarApi en este momento.", "error");
        }
      } finally {
        setRatesLoading(false);
      }
    },
    [showToast]
  );

  const refreshQuotes = useCallback(
    async (force = false, targetAssets?: InvestmentAsset[]) => {
      const list = targetAssets ?? assets;
      if (list.length === 0) return;

      setQuotesLoading(true);
      try {
        const res = await fetch("/api/investments/quotes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assets: list,
            forceRefresh: force,
          }),
        });
        if (!res.ok) {
          throw new Error("Error HTTP consultando cotizaciones");
        }
        const json = (await res.json()) as {
          ok?: boolean;
          quotes?: Record<string, MarketQuote>;
          fetchedAt?: string;
        };
        if (json.quotes) {
          setQuotes((prev) => ({ ...prev, ...json.quotes }));
          setLastQuotesUpdatedAt(json.fetchedAt ?? new Date().toISOString());
          if (force) {
            showToast("Precios de mercado actualizados.");
          }
        }
      } catch {
        if (force) {
          showToast("No se pudieron actualizar las cotizaciones.", "error");
        }
      } finally {
        setQuotesLoading(false);
      }
    },
    [assets, showToast]
  );

  // Auto-fetch cotizaciones iniciales si llegaron activos sin precios
  const initialQuoteFetchRef = useRef(false);
  useEffect(() => {
    if (initialQuoteFetchRef.current) return;
    if (assets.length > 0 && Object.keys(quotes).length === 0) {
      initialQuoteFetchRef.current = true;
      void refreshQuotes(false, assets);
    }
  }, [assets, quotes, refreshQuotes]);

  // Refrescar DolarApi en demo mode si no hay cotizaciones
  useEffect(() => {
    if (exchangeRates.length === 0) {
      void refreshLiveRates(false);
    }
  }, [exchangeRates.length, refreshLiveRates]);

  const setDisplayCurrency = useCallback(
    (currency: Currency) => {
      setDisplayCurrencyState(currency);
      setSettings((prev) => {
        const next = { ...prev, moneda_display: currency };
        persistLocalDemo(next, assets, transactions);
        return next;
      });
    },
    [assets, transactions, persistLocalDemo]
  );

  const saveSettings = useCallback(
    async (next: InvestmentSettings) => {
      if (mode === "demo") {
        setSettings(next);
        setDisplayCurrencyState(next.moneda_display);
        persistLocalDemo(next, assets, transactions);
        showToast("Preferencias guardadas en este navegador.");
        return true;
      }

      const res = await upsertInvestmentSettingsAction({
        dolar_referencia: next.dolar_referencia,
        moneda_display: next.moneda_display,
        comision_broker_pct: next.comision_broker_pct,
        derechos_mercado_pct: next.derechos_mercado_pct,
        iva_comisiones_pct: next.iva_comisiones_pct,
        swr_default_pct: next.swr_default_pct,
        featured_watchlist: next.featured_watchlist,
        telegram_alerts_enabled: next.telegram_alerts_enabled,
        target_weights_json: next.target_weights_json,
      });

      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setSettings(res.settings);
      setDisplayCurrencyState(res.settings.moneda_display);
      showToast("Preferencias de Inversiones guardadas.");
      return true;
    },
    [mode, assets, transactions, persistLocalDemo, showToast]
  );

  const setFeaturedWatchlist = useCallback(
    async (tickers: string[]) => {
      const clean = Array.from(
        new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean))
      );
      try {
        localStorage.setItem(LEGACY_FEATURED_WATCHLIST_KEY, JSON.stringify(clean));
      } catch {
        // Ignore storage errors
      }

      if (mode === "demo") {
        setSettings((prev) => {
          const next = { ...prev, featured_watchlist: clean };
          persistLocalDemo(next, assets, transactions);
          return next;
        });
        return true;
      }

      setSettings((prev) => ({ ...prev, featured_watchlist: clean }));
      const res = await updateFeaturedWatchlistAction(clean);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }
      setSettings((prev) => ({ ...prev, featured_watchlist: res.watchlist }));
      return true;
    },
    [mode, assets, transactions, persistLocalDemo, showToast]
  );

  const toggleFeaturedWatchlist = useCallback(
    async (ticker: string) => {
      const upper = ticker.trim().toUpperCase();
      if (!upper) return false;
      const current = settings.featured_watchlist ?? [];
      const exists = current.includes(upper);
      const next = exists
        ? current.filter((item) => item !== upper)
        : [...current, upper];
      return await setFeaturedWatchlist(next);
    },
    [settings.featured_watchlist, setFeaturedWatchlist]
  );

  const saveTargetWeights = useCallback(
    async (weights: Record<string, number>) => {
      if (mode === "demo") {
        setSettings((prev) => {
          const next = { ...prev, target_weights_json: weights };
          persistLocalDemo(next, assets, transactions);
          return next;
        });
        showToast("Ponderaciones objetivo guardadas.");
        return true;
      }

      const res = await saveTargetWeightsAction(weights);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }
      setSettings((prev) => ({ ...prev, target_weights_json: res.weights }));
      showToast("Ponderaciones objetivo guardadas en Supabase.");
      return true;
    },
    [mode, assets, transactions, persistLocalDemo, showToast]
  );

  const upsertAsset = useCallback(
    async (input: UpsertAssetInput) => {
      if (mode === "demo") {
        const normalizedTicker = input.ticker.trim().toUpperCase();
        const existing = assets.find(
          (a) => a.id === input.id || a.ticker === normalizedTicker
        );
        const now = new Date().toISOString();
        const saved: InvestmentAsset = {
          id: existing?.id ?? `asset-${crypto.randomUUID()}`,
          user_id: currentUser?.id ?? "local-user",
          ticker: normalizedTicker,
          ticker_usd: input.ticker_usd ? input.ticker_usd.toUpperCase() : null,
          ticker_usa: input.ticker_usa ? input.ticker_usa.toUpperCase() : null,
          fci_slug: input.fci_slug ?? null,
          nombre: input.nombre.trim(),
          asset_class: input.asset_class,
          valuation_profile: input.valuation_profile,
          moneda_cotizacion: input.moneda_cotizacion,
          ratio_cedear: input.ratio_cedear ?? null,
          quote_unit_divisor: input.quote_unit_divisor || 1,
          sector: input.sector ?? null,
          en_watchlist: input.en_watchlist ?? false,
          precio_manual_ars: input.precio_manual_ars ?? null,
          precio_manual_usd: input.precio_manual_usd ?? null,
          fixed_income_meta:
            input.fixed_income_meta !== undefined
              ? input.fixed_income_meta
              : existing?.fixed_income_meta ?? null,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        const nextAssets = existing
          ? assets.map((a) => (a.id === saved.id ? saved : a))
          : [...assets, saved].sort((a, b) => a.ticker.localeCompare(b.ticker));
        setAssets(nextAssets);
        persistLocalDemo(settings, nextAssets, transactions);
        void refreshQuotes(false, [saved]);
        return saved;
      }

      const res = await upsertInvestmentAssetAction(input);
      if (!res.ok) {
        showToast(res.error, "error");
        return null;
      }

      setAssets((prev) => {
        const exists = prev.some((a) => a.id === res.asset.id);
        const next = exists
          ? prev.map((a) => (a.id === res.asset.id ? res.asset : a))
          : [...prev, res.asset];
        return next.sort((a, b) => a.ticker.localeCompare(b.ticker));
      });
      void refreshQuotes(false, [res.asset]);
      return res.asset;
    },
    [
      mode,
      assets,
      currentUser?.id,
      settings,
      transactions,
      persistLocalDemo,
      refreshQuotes,
      showToast,
    ]
  );

  const updateAssetFixedIncomeMeta = useCallback(
    async (assetId: string, meta: FixedIncomeMetadata | null) => {
      if (mode === "demo") {
        const nextAssets = assets.map((a) =>
          a.id === assetId
            ? { ...a, fixed_income_meta: meta, updated_at: new Date().toISOString() }
            : a
        );
        setAssets(nextAssets);
        persistLocalDemo(settings, nextAssets, transactions);
        showToast("Cronograma de renta fija guardado.");
        return true;
      }

      const res = await updateAssetFixedIncomeMetaAction({
        assetId,
        fixed_income_meta: meta,
      });
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }
      setAssets((prev) => prev.map((a) => (a.id === res.asset.id ? res.asset : a)));
      showToast("Cronograma de renta fija guardado.");
      return true;
    },
    [mode, assets, settings, transactions, persistLocalDemo, showToast]
  );

  const deleteAsset = useCallback(
    async (assetId: string) => {
      if (mode === "demo") {
        const nextAssets = assets.filter((a) => a.id !== assetId);
        const nextTxs = transactions.filter((t) => t.asset_id !== assetId);
        setAssets(nextAssets);
        setTransactions(nextTxs);
        setSelectedAssetId((prev) => (prev === assetId ? null : prev));
        persistLocalDemo(settings, nextAssets, nextTxs);
        showToast("Activo eliminado.");
        return true;
      }

      const res = await deleteInvestmentAssetAction(assetId);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setAssets((prev) => prev.filter((a) => a.id !== assetId));
      setTransactions((prev) => prev.filter((t) => t.asset_id !== assetId));
      setSelectedAssetId((prev) => (prev === assetId ? null : prev));
      showToast("Activo y sus operaciones eliminados.");
      return true;
    },
    [mode, assets, transactions, settings, persistLocalDemo, showToast]
  );

  const updateManualPrice = useCallback(
    async (params: {
      assetId: string;
      precio_manual_ars: number | null;
      precio_manual_usd: number | null;
    }) => {
      if (mode === "demo") {
        const now = new Date().toISOString();
        const nextAssets = assets.map((a) =>
          a.id === params.assetId
            ? {
                ...a,
                precio_manual_ars: params.precio_manual_ars,
                precio_manual_usd: params.precio_manual_usd,
                updated_at: now,
              }
            : a
        );
        setAssets(nextAssets);
        persistLocalDemo(settings, nextAssets, transactions);
        const target = nextAssets.find((a) => a.id === params.assetId);
        if (target) {
          void refreshQuotes(true, [target]);
        }
        showToast("Precio actualizado.");
        return true;
      }

      const res = await updateAssetManualPriceAction(params);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setAssets((prev) =>
        prev.map((a) => (a.id === res.asset.id ? res.asset : a))
      );
      void refreshQuotes(true, [res.asset]);
      showToast(
        params.precio_manual_ars || params.precio_manual_usd
          ? "Precio manual guardado."
          : "Cotización automática restaurada."
      );
      return true;
    },
    [
      mode,
      assets,
      settings,
      transactions,
      persistLocalDemo,
      refreshQuotes,
      showToast,
    ]
  );

  const createTransaction = useCallback(
    async (input: CreateTransactionInput) => {
      if (mode === "demo") {
        let targetAsset = input.asset_id
          ? assets.find((a) => a.id === input.asset_id) ?? null
          : null;
        let nextAssets = assets;

        if (!targetAsset && input.new_asset) {
          const ticker = input.new_asset.ticker.trim().toUpperCase();
          const byTicker = assets.find((a) => a.ticker === ticker);
          if (byTicker) {
            targetAsset = byTicker;
          } else {
            const now = new Date().toISOString();
            targetAsset = {
              id: `asset-${crypto.randomUUID()}`,
              user_id: currentUser?.id ?? "local-user",
              ticker,
              ticker_usd: input.new_asset.ticker_usd
                ? input.new_asset.ticker_usd.toUpperCase()
                : null,
              ticker_usa: input.new_asset.ticker_usa
                ? input.new_asset.ticker_usa.toUpperCase()
                : null,
              fci_slug: input.new_asset.fci_slug ?? null,
              nombre: input.new_asset.nombre.trim(),
              asset_class: input.new_asset.asset_class,
              valuation_profile: input.new_asset.valuation_profile,
              moneda_cotizacion: input.new_asset.moneda_cotizacion,
              ratio_cedear: input.new_asset.ratio_cedear ?? null,
              quote_unit_divisor: input.new_asset.quote_unit_divisor || 1,
              sector: input.new_asset.sector ?? null,
              en_watchlist: input.new_asset.en_watchlist ?? false,
              precio_manual_ars: input.new_asset.precio_manual_ars ?? null,
              precio_manual_usd: input.new_asset.precio_manual_usd ?? null,
              created_at: now,
              updated_at: now,
            };
            nextAssets = [...assets, targetAsset].sort((a, b) =>
              a.ticker.localeCompare(b.ticker)
            );
          }
        }

        if (!targetAsset) {
          showToast("Seleccioná o creá un activo.", "error");
          return false;
        }

        const now = new Date().toISOString();
        const newTx: InvestmentTransaction = {
          id: `tx-${crypto.randomUUID()}`,
          user_id: currentUser?.id ?? "local-user",
          asset_id: targetAsset.id,
          tipo: input.tipo,
          fecha: input.fecha,
          cantidad: input.cantidad,
          precio_unitario: input.precio_unitario,
          moneda: input.moneda,
          comision: input.comision,
          impuestos: input.impuestos,
          fx_rate_snapshot: input.fx_rate_snapshot,
          fx_rate_tipo: input.fx_rate_tipo,
          split_factor: input.split_factor ?? null,
          broker: input.broker ?? null,
          notas: input.notas ?? null,
          created_at: now,
          updated_at: now,
        };

        const nextTxs = [newTx, ...transactions];
        setAssets(nextAssets);
        setTransactions(nextTxs);
        persistLocalDemo(settings, nextAssets, nextTxs);
        void refreshQuotes(false, [targetAsset]);
        showToast("Operación registrada en Portfolio.");
        return true;
      }

      const res = await createInvestmentTransactionAction(input);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setAssets((prev) => {
        const exists = prev.some((a) => a.id === res.asset.id);
        const next = exists
          ? prev.map((a) => (a.id === res.asset.id ? res.asset : a))
          : [...prev, res.asset];
        return next.sort((a, b) => a.ticker.localeCompare(b.ticker));
      });
      setTransactions((prev) => [res.transaction, ...prev]);
      void refreshQuotes(false, [res.asset]);
      showToast("Operación registrada en Portfolio.");
      return true;
    },
    [
      mode,
      assets,
      currentUser?.id,
      transactions,
      settings,
      persistLocalDemo,
      refreshQuotes,
      showToast,
    ]
  );

  const bulkCreateTransactions = useCallback(
    async (inputs: CreateTransactionInput[]) => {
      if (inputs.length === 0) return true;
      if (mode === "demo") {
        const now = new Date().toISOString();
        let nextAssets = [...assets];
        const newTxs: InvestmentTransaction[] = [];
        for (const input of inputs) {
          let targetAsset = input.asset_id
            ? nextAssets.find((a) => a.id === input.asset_id) ?? null
            : null;
          if (!targetAsset && input.new_asset) {
            const ticker = input.new_asset.ticker.trim().toUpperCase();
            targetAsset =
              nextAssets.find((a) => a.ticker.toUpperCase() === ticker) ?? null;
            if (!targetAsset) {
              targetAsset = {
                id: `asset-${crypto.randomUUID()}`,
                user_id: currentUser?.id ?? "local-user",
                ticker,
                ticker_usd: input.new_asset.ticker_usd?.toUpperCase() ?? null,
                ticker_usa: input.new_asset.ticker_usa?.toUpperCase() ?? null,
                fci_slug: input.new_asset.fci_slug ?? null,
                nombre: input.new_asset.nombre.trim(),
                asset_class: input.new_asset.asset_class,
                valuation_profile: input.new_asset.valuation_profile,
                moneda_cotizacion: input.new_asset.moneda_cotizacion,
                ratio_cedear: input.new_asset.ratio_cedear ?? null,
                quote_unit_divisor: input.new_asset.quote_unit_divisor || 1,
                sector: input.new_asset.sector ?? null,
                en_watchlist: input.new_asset.en_watchlist ?? false,
                precio_manual_ars: input.new_asset.precio_manual_ars ?? null,
                precio_manual_usd: input.new_asset.precio_manual_usd ?? null,
                fixed_income_meta: input.new_asset.fixed_income_meta ?? null,
                created_at: now,
                updated_at: now,
              };
              nextAssets.push(targetAsset);
            }
          }
          if (!targetAsset) continue;
          newTxs.push({
            id: `tx-${crypto.randomUUID()}`,
            user_id: currentUser?.id ?? "local-user",
            asset_id: targetAsset.id,
            tipo: input.tipo,
            fecha: input.fecha,
            cantidad: input.cantidad,
            precio_unitario: input.precio_unitario,
            moneda: input.moneda,
            comision: input.comision,
            impuestos: input.impuestos,
            fx_rate_snapshot: input.fx_rate_snapshot,
            fx_rate_tipo: input.fx_rate_tipo,
            split_factor: input.split_factor ?? null,
            broker: input.broker ?? null,
            notas: input.notas ?? null,
            created_at: now,
            updated_at: now,
          });
        }
        nextAssets = nextAssets.sort((a, b) => a.ticker.localeCompare(b.ticker));
        const nextTxs = [...newTxs, ...transactions];
        setAssets(nextAssets);
        setTransactions(nextTxs);
        persistLocalDemo(settings, nextAssets, nextTxs);
        void refreshQuotes(false, nextAssets);
        showToast(`${newTxs.length} operaciones importadas en Portfolio.`);
        return true;
      }

      const res = await bulkCreateInvestmentTransactionsAction(inputs);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      const mergedById = new Map(assets.map((a) => [a.id, a]));
      for (const a of res.assets) {
        mergedById.set(a.id, a);
      }
      const nextAssets = Array.from(mergedById.values()).sort((a, b) =>
        a.ticker.localeCompare(b.ticker)
      );
      setAssets(nextAssets);
      setTransactions((prev) => [...res.transactions, ...prev]);
      void refreshQuotes(false, res.assets);
      showToast(`${res.transactions.length} operaciones importadas en Supabase.`);
      return true;
    },
    [
      mode,
      assets,
      currentUser?.id,
      transactions,
      settings,
      persistLocalDemo,
      refreshQuotes,
      showToast,
    ]
  );

  const updateTransaction = useCallback(
    async (txId: string, input: Omit<CreateTransactionInput, "new_asset">) => {
      if (mode === "demo") {
        const nextTxs = transactions.map((t) =>
          t.id === txId
            ? {
                ...t,
                ...(input.asset_id ? { asset_id: input.asset_id } : {}),
                tipo: input.tipo,
                fecha: input.fecha,
                cantidad: input.cantidad,
                precio_unitario: input.precio_unitario,
                moneda: input.moneda,
                comision: input.comision,
                impuestos: input.impuestos,
                fx_rate_snapshot: input.fx_rate_snapshot,
                fx_rate_tipo: input.fx_rate_tipo,
                split_factor: input.split_factor ?? null,
                broker: input.broker ?? null,
                notas: input.notas ?? null,
                updated_at: new Date().toISOString(),
              }
            : t
        );
        setTransactions(nextTxs);
        persistLocalDemo(settings, assets, nextTxs);
        showToast("Operación actualizada.");
        return true;
      }

      const res = await updateInvestmentTransactionAction(txId, input);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setTransactions((prev) =>
        prev.map((t) => (t.id === txId ? res.transaction : t))
      );
      showToast("Operación actualizada.");
      return true;
    },
    [mode, transactions, settings, assets, persistLocalDemo, showToast]
  );

  const deleteTransaction = useCallback(
    async (txId: string) => {
      if (mode === "demo") {
        const nextTxs = transactions.filter((t) => t.id !== txId);
        setTransactions(nextTxs);
        persistLocalDemo(settings, assets, nextTxs);
        showToast("Operación eliminada.");
        return true;
      }

      const res = await deleteInvestmentTransactionAction(txId);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setTransactions((prev) => prev.filter((t) => t.id !== txId));
      showToast("Operación eliminada.");
      return true;
    },
    [mode, transactions, settings, assets, persistLocalDemo, showToast]
  );

  const saveRetirementScenario = useCallback(
    async (input: SaveRetirementScenarioInput) => {
      if (mode === "demo") {
        const now = new Date().toISOString();
        const saved: RetirementScenario = {
          id: input.id ?? `ret-${crypto.randomUUID()}`,
          user_id: currentUser?.id ?? "local-user",
          nombre: input.nombre.trim(),
          capital_inicial_usd: input.capital_inicial_usd,
          aporte_mensual_usd: input.aporte_mensual_usd,
          tasa_real_anual_pct: input.tasa_real_anual_pct,
          anios: input.anios,
          gasto_mensual_objetivo_usd: input.gasto_mensual_objetivo_usd,
          swr_pct: input.swr_pct,
          capitalizacion: input.capitalizacion,
          usar_datos_finanzas: input.usar_datos_finanzas,
          ventana_finanzas_meses: input.ventana_finanzas_meses,
          es_principal: Boolean(input.es_principal),
          volatilidad_anual_pct: input.volatilidad_anual_pct ?? 15,
          ingreso_pasivo_extra_usd: input.ingreso_pasivo_extra_usd ?? 0,
          created_at: now,
          updated_at: now,
        };
        const exists = retirementScenarios.some((s) => s.id === saved.id);
        const next = exists
          ? retirementScenarios.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...retirementScenarios];
        setRetirementScenarios(next);
        persistLocalDemo(settings, assets, transactions, next);
        showToast("Escenario de retiro guardado.");
        return saved;
      }

      const res = await upsertRetirementScenarioAction({
        ...input,
        es_principal: Boolean(input.es_principal),
      });
      if (!res.ok) {
        showToast(res.error, "error");
        return null;
      }

      setRetirementScenarios((prev) => {
        const exists = prev.some((s) => s.id === res.scenario.id);
        return exists
          ? prev.map((s) => (s.id === res.scenario.id ? res.scenario : s))
          : [res.scenario, ...prev];
      });
      showToast("Escenario de retiro guardado.");
      return res.scenario;
    },
    [
      mode,
      currentUser?.id,
      retirementScenarios,
      settings,
      assets,
      transactions,
      persistLocalDemo,
      showToast,
    ]
  );

  const deleteRetirementScenario = useCallback(
    async (scenarioId: string) => {
      if (mode === "demo") {
        const next = retirementScenarios.filter((s) => s.id !== scenarioId);
        setRetirementScenarios(next);
        persistLocalDemo(settings, assets, transactions, next);
        showToast("Escenario eliminado.");
        return true;
      }

      const res = await deleteRetirementScenarioAction(scenarioId);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setRetirementScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
      showToast("Escenario eliminado.");
      return true;
    },
    [
      mode,
      retirementScenarios,
      settings,
      assets,
      transactions,
      persistLocalDemo,
      showToast,
    ]
  );

  const saveValuation = useCallback(
    async (input: SaveValuationInput) => {
      const normalizedTicker = input.ticker.trim().toUpperCase();
      if (mode === "demo") {
        const now = new Date().toISOString();
        const existing = valuations.find((v) => v.ticker === normalizedTicker);
        const saved: SavedValuation = {
          id: existing?.id ?? `val-${crypto.randomUUID()}`,
          user_id: currentUser?.id ?? "local-user",
          ticker: normalizedTicker,
          ticker_cedear: input.ticker_cedear
            ? input.ticker_cedear.toUpperCase()
            : null,
          nombre: input.nombre.trim(),
          valuation_profile: input.valuation_profile,
          ratio_cedear: input.ratio_cedear ?? null,
          sector: input.sector ?? null,
          pais: input.pais ?? null,
          moneda_analisis: input.moneda_analisis ?? "USD",
          precio_actual_usd: input.precio_actual_usd,
          fair_value_usd: input.fair_value_usd,
          fair_value_conservador_usd: input.fair_value_conservador_usd ?? null,
          fair_value_optimista_usd: input.fair_value_optimista_usd ?? null,
          fair_value_referencia_usd: input.fair_value_referencia_usd ?? null,
          referencia_fuente: input.referencia_fuente ?? null,
          estado_tesis: input.estado_tesis ?? "RADAR",
          conviccion: input.conviccion ?? null,
          moat_manual: input.moat_manual ?? null,
          es_favorito: Boolean(input.es_favorito),
          margen_seguridad_pct: input.margen_seguridad_pct,
          upside_pct: input.upside_pct,
          cagr_proyectado_pct: input.cagr_proyectado_pct ?? null,
          quality_score: input.quality_score,
          quality_label: input.quality_label,
          inputs_json: input.inputs_json,
          fundamentals_snapshot_json: input.fundamentals_snapshot_json,
          notas: input.notas ?? null,
          valuated_at: now,
          created_at: existing?.created_at ?? now,
          updated_at: now,
        };
        const next = [
          saved,
          ...valuations.filter((v) => v.ticker !== normalizedTicker),
        ].sort((a, b) => b.margen_seguridad_pct - a.margen_seguridad_pct);
        setValuations(next);
        persistLocalDemo(
          settings,
          assets,
          transactions,
          retirementScenarios,
          next
        );
        showToast(`Valuación de ${normalizedTicker} guardada.`);
        return saved;
      }

      const res = await upsertValuationAction({
        ...input,
        ticker: normalizedTicker,
        moneda_analisis: input.moneda_analisis ?? "USD",
        estado_tesis: input.estado_tesis ?? "RADAR",
        es_favorito: Boolean(input.es_favorito),
      });
      if (!res.ok) {
        showToast(res.error, "error");
        return null;
      }

      setValuations((prev) =>
        [
          res.valuation,
          ...prev.filter((v) => v.ticker !== res.valuation.ticker),
        ].sort((a, b) => b.margen_seguridad_pct - a.margen_seguridad_pct)
      );
      showToast(`Valuación de ${res.valuation.ticker} guardada.`);
      return res.valuation;
    },
    [
      mode,
      valuations,
      currentUser?.id,
      settings,
      assets,
      transactions,
      retirementScenarios,
      persistLocalDemo,
      showToast,
    ]
  );

  const toggleValuationFavorite = useCallback(
    async (valuationId: string, es_favorito: boolean) => {
      if (mode === "demo") {
        const next = valuations.map((v) =>
          v.id === valuationId
            ? { ...v, es_favorito, updated_at: new Date().toISOString() }
            : v
        );
        setValuations(next);
        persistLocalDemo(
          settings,
          assets,
          transactions,
          retirementScenarios,
          next
        );
        return true;
      }

      // Optimistic update
      setValuations((prev) =>
        prev.map((v) => (v.id === valuationId ? { ...v, es_favorito } : v))
      );

      const res = await toggleValuationFavoriteAction({
        valuationId,
        es_favorito,
      });
      if (!res.ok) {
        setValuations((prev) =>
          prev.map((v) =>
            v.id === valuationId ? { ...v, es_favorito: !es_favorito } : v
          )
        );
        showToast(res.error, "error");
        return false;
      }

      setValuations((prev) =>
        prev.map((v) => (v.id === valuationId ? res.valuation : v))
      );
      return true;
    },
    [
      mode,
      valuations,
      settings,
      assets,
      transactions,
      retirementScenarios,
      persistLocalDemo,
      showToast,
    ]
  );

  const deleteValuation = useCallback(
    async (valuationId: string) => {
      if (mode === "demo") {
        const next = valuations.filter((v) => v.id !== valuationId);
        setValuations(next);
        persistLocalDemo(
          settings,
          assets,
          transactions,
          retirementScenarios,
          next
        );
        showToast("Valuación eliminada.");
        return true;
      }

      const res = await deleteValuationAction(valuationId);
      if (!res.ok) {
        showToast(res.error, "error");
        return false;
      }

      setValuations((prev) => prev.filter((v) => v.id !== valuationId));
      showToast("Valuación eliminada.");
      return true;
    },
    [
      mode,
      valuations,
      settings,
      assets,
      transactions,
      retirementScenarios,
      persistLocalDemo,
      showToast,
    ]
  );

  const signOutAccount = useCallback(async () => {
    if (mode !== "supabase") return;
    const sb = createClient();
    await sb?.auth.signOut();
    window.location.href = "/login";
  }, [mode]);

  const openOperationModal = useCallback((preset?: OperationModalPreset) => {
    setOperationPreset(preset ?? null);
    setOperationModalOpen(true);
  }, []);

  const closeOperationModal = useCallback(() => {
    setOperationModalOpen(false);
    setOperationPreset(null);
  }, []);

  const openBrokerImportModal = useCallback(() => {
    setBrokerImportModalOpen(true);
  }, []);

  const closeBrokerImportModal = useCallback(() => {
    setBrokerImportModalOpen(false);
  }, []);

  const cedearRatiosMap = useMemo(
    () => cedearRatiosSnapshot?.ratios ?? {},
    [cedearRatiosSnapshot]
  );

  const syncCedearRatios = useCallback(
    async (force = true): Promise<CedearRatiosSnapshot | null> => {
      setCedearRatiosSyncing(true);
      try {
        const res = await fetch("/api/investments/cedear-ratios", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ forceRefresh: force }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          snapshot?: CedearRatiosSnapshot | null;
          error?: string;
        };
        if (json.snapshot) {
          setCedearRatiosSnapshot(json.snapshot);
          if (mode === "demo") {
            try {
              localStorage.setItem(
                CEDEAR_RATIOS_STORAGE_KEY,
                JSON.stringify(json.snapshot)
              );
            } catch {
              // Ignore storage errors
            }
          }
        }
        if (!res.ok || !json.ok || !json.snapshot) {
          showToast(
            json.error ??
              "No se pudieron actualizar los ratios oficiales de CEDEARs.",
            "error"
          );
          return json.snapshot ?? null;
        }
        const srcNames = json.snapshot.sources
          .map((s) => (s === "BYMA_PDF" ? "BYMA" : "Caja de Valores"))
          .join(" + ");
        showToast(
          `Ratios oficiales actualizados: ${json.snapshot.totalTickers} CEDEARs (${srcNames || "oficial"}).`
        );
        return json.snapshot;
      } catch {
        showToast(
          "Error de red al sincronizar ratios oficiales de CEDEARs.",
          "error"
        );
        return null;
      } finally {
        setCedearRatiosSyncing(false);
      }
    },
    [mode, showToast]
  );

  const portfolioSummary = useMemo(
    () =>
      calculatePortfolioSummary({
        assets,
        transactions,
        quotesByAssetId: quotes,
        ratesMap: latestRatesMap,
        referenceDollar: settings.dolar_referencia,
      }),
    [assets, transactions, quotes, latestRatesMap, settings.dolar_referencia]
  );

  const value: InvestmentsContextValue = {
    mode,
    currentUser,
    settings,
    assets,
    transactions,
    retirementScenarios,
    valuations,
    exchangeRates,
    latestRatesMap,
    displayCurrency,
    setDisplayCurrency,
    theme,
    toggleTheme,
    quotes,
    quotesLoading,
    lastQuotesUpdatedAt,
    ratesLoading,
    cedearRatiosSnapshot,
    cedearRatiosMap,
    cedearRatiosSyncing,
    portfolioSummary,
    operationModalOpen,
    operationPreset,
    openOperationModal,
    closeOperationModal,
    brokerImportModalOpen,
    openBrokerImportModal,
    closeBrokerImportModal,
    selectedAssetId,
    setSelectedAssetId,
    toast,
    clearToast,
    showToast,
    refreshQuotes: (force = false) => refreshQuotes(force),
    refreshLiveRates,
    syncCedearRatios,
    saveSettings,
    setFeaturedWatchlist,
    toggleFeaturedWatchlist,
    saveTargetWeights,
    upsertAsset,
    updateAssetFixedIncomeMeta,
    deleteAsset,
    updateManualPrice,
    createTransaction,
    bulkCreateTransactions,
    updateTransaction,
    deleteTransaction,
    saveRetirementScenario,
    deleteRetirementScenario,
    saveValuation,
    toggleValuationFavorite,
    deleteValuation,
    signOutAccount,
  };

  return (
    <InvestmentsContext.Provider value={value}>
      {children}
    </InvestmentsContext.Provider>
  );
}

export function useInvestments() {
  const ctx = useContext(InvestmentsContext);
  if (!ctx) {
    throw new Error(
      "useInvestments debe usarse dentro de <InvestmentsProvider>"
    );
  }
  return ctx;
}
