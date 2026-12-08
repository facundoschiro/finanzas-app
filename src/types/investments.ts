import type { Currency, ExchangeRate, Profile } from "@/types/finance";

export type InvestmentAssetClass =
  | "CEDEAR"
  | "ETF"
  | "ACCION_AR"
  | "ACCION_US"
  | "ON"
  | "BONO"
  | "FCI"
  | "CRIPTO"
  | "OTRO";

export type ValuationProfile =
  | "OPERATIVA"
  | "BANCO"
  | "ETF"
  | "RENTA_FIJA"
  | "CRIPTO";

export type InvestmentTransactionType =
  | "COMPRA"
  | "VENTA"
  | "DIVIDENDO"
  | "SPLIT";

export type InvestmentFxType =
  | "CCL"
  | "MEP"
  | "CRIPTO"
  | "OFICIAL"
  | "MANUAL"
  | "USD_DIRECTO";

export type InvestmentReferenceDollar = "CCL" | "MEP";

export type MarketQuoteSource =
  | "DATA912"
  | "YAHOO"
  | "BINANCE"
  | "COINGECKO"
  | "ARGENTINA_DATOS"
  | "SYNTHETIC"
  | "MANUAL";

export interface InvestmentSettings {
  user_id?: string;
  dolar_referencia: InvestmentReferenceDollar;
  moneda_display: Currency;
  comision_broker_pct: number;
  derechos_mercado_pct: number;
  iva_comisiones_pct: number;
  swr_default_pct: number;
  created_at?: string;
  updated_at?: string;
}

export interface InvestmentAsset {
  id: string;
  user_id: string;
  ticker: string;
  ticker_usd: string | null;
  ticker_usa: string | null;
  fci_slug: string | null;
  nombre: string;
  asset_class: InvestmentAssetClass;
  valuation_profile: ValuationProfile;
  moneda_cotizacion: Currency;
  ratio_cedear: number | null;
  quote_unit_divisor: number;
  sector: string | null;
  en_watchlist: boolean;
  precio_manual_ars: number | null;
  precio_manual_usd: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface InvestmentTransaction {
  id: string;
  user_id: string;
  asset_id: string;
  tipo: InvestmentTransactionType;
  fecha: string; // YYYY-MM-DD
  cantidad: number;
  precio_unitario: number;
  moneda: Currency;
  comision: number;
  impuestos: number;
  fx_rate_snapshot: number;
  fx_rate_tipo: InvestmentFxType;
  split_factor: number | null;
  broker: string | null;
  notas: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface MarketQuote {
  symbol: string;
  price: number;
  currency: Currency;
  bid: number | null;
  ask: number | null;
  priceUsd: number | null;
  bidUsd: number | null;
  askUsd: number | null;
  changePct: number | null;
  volume: number | null;
  source: MarketQuoteSource;
  isSynthetic: boolean;
  updatedAt: string;
}

export interface PortfolioPosition {
  asset: InvestmentAsset;
  cantidad: number;
  quoteUnitDivisor: number;
  /** PPC por 1 unidad/nominal */
  ppcArs: number;
  ppcUsd: number;
  /** PPC expresado en la unidad de cotización (ej. cada 100 VN en Bonos/ONs) */
  ppcCotizacionArs: number;
  ppcCotizacionUsd: number;
  costoTotalArs: number;
  costoTotalUsd: number;
  /** Precio actual por 1 unidad/nominal */
  precioActualArs: number;
  precioActualUsd: number;
  /** Precio actual en unidad de cotización (ej. cada 100 VN en Bonos/ONs) */
  precioCotizacionActualArs: number;
  precioCotizacionActualUsd: number;
  quoteSource: MarketQuoteSource | null;
  quoteChangePct: number | null;
  quoteUpdatedAt: string | null;
  hasLiveOrManualPrice: boolean;
  valuacionArs: number;
  valuacionUsd: number;
  gananciaNoRealizadaArs: number;
  gananciaNoRealizadaUsd: number;
  gananciaNoRealizadaPct: number;
  gananciaRealizadaArs: number;
  gananciaRealizadaUsd: number;
  dividendosNetosArs: number;
  dividendosNetosUsd: number;
  retornoTotalArs: number;
  retornoTotalUsd: number;
  retornoTotalPct: number;
  pesoPct: number;
  operationsCount: number;
  lastOperationDate: string | null;
}

export interface AssetClassAllocation {
  assetClass: InvestmentAssetClass;
  label: string;
  shortLabel: string;
  color: string;
  valuacionArs: number;
  valuacionUsd: number;
  pesoPct: number;
  count: number;
}

export interface PortfolioSummary {
  positions: PortfolioPosition[];
  closedPositions: PortfolioPosition[];
  totalValuacionArs: number;
  totalValuacionUsd: number;
  totalInvertidoArs: number;
  totalInvertidoUsd: number;
  totalNoRealizadoArs: number;
  totalNoRealizadoUsd: number;
  totalNoRealizadoPct: number;
  totalRealizadoArs: number;
  totalRealizadoUsd: number;
  totalDividendosArs: number;
  totalDividendosUsd: number;
  totalRetornoArs: number;
  totalRetornoUsd: number;
  totalRetornoPct: number;
  allocations: AssetClassAllocation[];
  bestPosition: PortfolioPosition | null;
  worstPosition: PortfolioPosition | null;
}

export interface TransactionPpcPreview {
  brutoOriginal: number;
  gastosOriginal: number;
  totalNetoOriginal: number;
  totalNetoArs: number;
  totalNetoUsd: number;
  currentCantidad: number;
  nextCantidad: number;
  currentPpcArs: number;
  currentPpcUsd: number;
  nextPpcArs: number;
  nextPpcUsd: number;
  currentPpcCotizacionArs: number;
  currentPpcCotizacionUsd: number;
  nextPpcCotizacionArs: number;
  nextPpcCotizacionUsd: number;
  estimatedRealizedPnlArs: number | null;
  estimatedRealizedPnlUsd: number | null;
}

export interface CatalogAssetSeed {
  ticker: string;
  ticker_usd?: string | null;
  ticker_usa?: string | null;
  fci_slug?: string | null;
  nombre: string;
  asset_class: InvestmentAssetClass;
  valuation_profile: ValuationProfile;
  moneda_cotizacion: Currency;
  ratio_cedear?: number | null;
  quote_unit_divisor?: number;
  sector?: string | null;
}

export interface HydratedInvestmentsData {
  mode: "supabase" | "demo";
  currentUser: Profile | null;
  settings: InvestmentSettings;
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  exchangeRates: ExchangeRate[];
  initialQuotes: Record<string, MarketQuote>;
}
