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

export type FixedIncomePaymentFrequency =
  | "MENSUAL"
  | "TRIMESTRAL"
  | "SEMESTRAL"
  | "ANUAL"
  | "BULLET";

export type FixedIncomeAmortizationType = "BULLET" | "ESCALONADA";

export interface FixedIncomeMetadata {
  fechaEmision?: string;
  fechaVencimiento: string;
  cuponAnualPct: number;
  frecuenciaCupon: FixedIncomePaymentFrequency;
  tipoAmortizacion: FixedIncomeAmortizationType;
  monedaPago: Currency;
  amortizacionesPersonalizadas?: { fecha: string; porcentajeVn: number }[];
  notas?: string;
}

export interface InvestmentSettings {
  user_id?: string;
  dolar_referencia: InvestmentReferenceDollar;
  moneda_display: Currency;
  comision_broker_pct: number;
  derechos_mercado_pct: number;
  iva_comisiones_pct: number;
  swr_default_pct: number;
  featured_watchlist?: string[];
  telegram_alerts_enabled?: boolean;
  target_weights_json?: Record<string, number>;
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
  fixed_income_meta?: FixedIncomeMetadata | null;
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
  volumeUsd?: number | null;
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

export type ArbitrageSide = "COMPRA" | "VENTA";
export type ArbitrageInputMode = "MONTO_ARS" | "MONTO_USD" | "CANTIDAD";
export type ArbitrageFundingSource = "AMBAS" | "SOLO_ARS" | "SOLO_USD";

export interface ArbitrageInput {
  ticker: string;
  tickerUsd: string;
  assetClass: "CEDEAR" | "ETF" | "BONO" | "ON";
  side: ArbitrageSide;
  quoteUnitDivisor: number;
  ratioCedear: number | null;
  priceArs: number;
  priceUsd: number;
  bidArs?: number | null;
  askArs?: number | null;
  bidUsd?: number | null;
  askUsd?: number | null;
  volumeArs?: number | null;
  volumeUsd?: number | null;
  mepRate: number;
  cclRate: number;
  usaPriceUsd?: number | null;
  feePct: number;
  includeMepConversionFee: boolean;
  /** Moneda disponible (en COMPRA) o deseada (en VENTA). Si se pasa, prevalece sobre includeMepConversionFee. */
  fundingSource?: ArbitrageFundingSource;
  inputMode: ArbitrageInputMode;
  amount: number;
}

export interface ArbitrageResult {
  valid: boolean;
  winner: "ARS" | "USD" | "EMPATE";
  fundingSource: ArbitrageFundingSource;
  requiresCurrencyConversion: boolean;
  mepConversionFeePct: number;
  quantity: number;
  quoteUnitDivisor: number;
  netArsPerQuote: number;
  netUsdPerQuote: number;
  arsRouteUsdPerQuote: number;
  usdRouteUsdPerQuote: number;
  impliedFx: number;
  mepBreakevenDiffPct: number;
  savingsPct: number;
  savingsUsd: number;
  savingsArs: number;
  totalArsRouteUsd: number;
  totalUsdRouteUsd: number;
  totalArsRouteArs: number;
  totalUsdRouteArs: number;
  spreadArsPct: number | null;
  spreadUsdPct: number | null;
  cclMepRatio: number | null;
  usaParityUsd: number | null;
  theoreticalArsPrice: number | null;
  theoreticalUsdPrice: number | null;
  impliedUsaFromArs: number | null;
  impliedUsaFromUsd: number | null;
  impliedCclVsUsa: number | null;
  liquidityWarnings: string[];
}

export type RetirementWindowMonths = 3 | 6 | 12;
export type RetirementCompounding = "MENSUAL" | "ANUAL";

export interface RetirementScenario {
  id: string;
  user_id?: string;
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
  es_principal: boolean;
  volatilidad_anual_pct?: number;
  ingreso_pasivo_extra_usd?: number;
  created_at?: string;
  updated_at?: string;
}

export interface RetirementInput {
  capitalInicialUsd: number;
  aporteMensualUsd: number;
  tasaRealAnualPct: number;
  anios: number;
  gastoMensualObjetivoUsd: number;
  swrPct: number;
  capitalizacion?: RetirementCompounding;
  volatilidadAnualPct?: number;
  ingresoPasivoExtraUsd?: number;
}

export interface RetirementYearPoint {
  year: number;
  capitalAportadoUsd: number;
  interesCompuestoUsd: number;
  saldoTotalUsd: number;
  rentaMensualEstimadaUsd: number;
  objetivoAlcanzado: boolean;
}

export interface RetirementSensitivityRow {
  label: "Conservador" | "Base" | "Optimista";
  tasaRealAnualPct: number;
  capitalFinalUsd: number;
  rentaMensualFinalUsd: number;
  yearsToGoal: number | null;
}

export interface RetirementResult {
  capitalFinalUsd: number;
  totalAportadoUsd: number;
  totalInteresUsd: number;
  pctInteresSobreFinal: number;
  capitalObjetivoUsd: number;
  rentaMensualFinalUsd: number;
  coveragePct: number;
  yearsToGoal: number | null;
  reachesGoalInHorizon: boolean;
  points: RetirementYearPoint[];
  sensitivity: RetirementSensitivityRow[];
}

export interface PersonalFinanceBridgeMetrics {
  windowMonths: RetirementWindowMonths;
  startPeriod: string;
  endPeriod: string;
  monthsWithData: number;
  avgMonthlyIncomeUsd: number;
  avgMonthlyExpenseUsd: number;
  avgMonthlySavingsUsd: number;
  savingsRatePct: number;
  workspaceName: string;
}

export type FairValueProfile = "OPERATIVA" | "BANCO" | "ETF";
export type QualityLabel = "ALTA" | "ACEPTABLE" | "TRAMPA";
export type QualityPillarStatus = "BUENO" | "REGULAR" | "MALO";
export type ValuationThesisState = "COMPRAR" | "RADAR" | "DESCARTADA";
export type ValuationConviction = "ALTA" | "MEDIA" | "BAJA";
export type ValuationMoat = "AMPLIO" | "ESTRECHO" | "NINGUNO";

export interface CompanyHistoricalYear {
  year: string;
  revenue: number | null;
  grossProfit?: number | null;
  operatingIncome: number | null;
  interestExpense?: number | null;
  netIncome: number | null;
  operatingCashFlow: number | null;
  freeCashFlow: number | null;
  dilutedShares: number | null;
  totalAssets?: number | null;
  currentAssets?: number | null;
  currentLiabilities?: number | null;
  longTermDebt?: number | null;
  totalLiabilities?: number | null;
  retainedEarnings?: number | null;
  operatingMargin: number | null;
  netMargin: number | null;
}

export interface CompanyFundamentalsSnapshot {
  ticker: string;
  companyName: string;
  exchange: string | null;
  country?: string | null;
  sector: string | null;
  industry: string | null;
  quoteType: string | null;
  detectedProfile: FairValueProfile;
  isFintechOrBankHybrid: boolean;
  tradingCurrency: string;
  reportCurrency: string;
  fxRateToTradingCurrency: number;
  fxConverted: boolean;
  currentPrice: number;
  dayChangePct: number | null;
  fiftyTwoWeekLow: number | null;
  fiftyTwoWeekHigh: number | null;
  sparkline1Y: number[];
  marketCap: number | null;
  enterpriseValue: number | null;
  revenueTTM: number | null;
  ebitdaTTM: number | null;
  operatingCashFlowTTM: number | null;
  freeCashFlowTTM: number | null;
  cashAndEquivalents: number | null;
  totalDebt: number | null;
  dilutedShares: number | null;
  bookValuePerShare: number | null;
  priceToBook: number | null;
  priceToSales?: number | null;
  priceToFcf?: number | null;
  pegRatio?: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  trailingEps: number | null;
  forwardEps: number | null;
  beta: number | null;
  roe: number | null;
  roa: number | null;
  roic: number | null;
  grossMargin?: number | null;
  operatingMargin: number | null;
  profitMargin: number | null;
  fcfMargin?: number | null;
  revenueGrowthYoY: number | null;
  forwardRevenueGrowth?: number | null;
  earningsGrowthYoY: number | null;
  historicalRevenueCAGR: number | null;
  historicalBuybackRate: number | null;
  dividendYield: number | null;
  payoutRatio: number | null;
  currentRatio: number | null;
  quickRatio?: number | null;
  debtToEquity?: number | null;
  interestCoverage?: number | null;
  expenseRatio: number | null;
  targetMeanPriceWallStreet: number | null;
  history: CompanyHistoricalYear[];
  sources: Array<"YAHOO" | "SEC_EDGAR">;
  fetchedAt: string;
}

export interface PiotroskiCriterion {
  id: string;
  label: string;
  group: "RENTABILIDAD" | "SOLVENCIA" | "EFICIENCIA";
  passed: boolean | null;
  detail: string;
}

export interface PiotroskiAssessment {
  score: number;
  evaluatedCount: number;
  maxScore: 9;
  label: "FUERTE" | "MODERADA" | "DEBIL";
  criteria: PiotroskiCriterion[];
}

export interface AltmanZAssessment {
  score: number;
  zone: "SEGURA" | "GRIS" | "RIESGO";
  detail: string;
}

export interface CountryDividendTaxInfo {
  country: string;
  code: string;
  label: string;
  withholdingPct: number | null;
  noUsWithholding: boolean;
  note: string;
}

export interface OperativeValuationInputs {
  ticker: string;
  currentPrice: number;
  revenueTTM: number;
  cashAndEquivalents: number;
  totalDebt: number;
  dilutedShares: number;
  sector?: string | null;
  industry?: string | null;
  reportCurrency?: string;
  tradingCurrency?: string;
  fxRateToTradingCurrency?: number;
  isFintechOrBankHybrid?: boolean;
  ignoreNetDebt?: boolean;

  // Supuestos configurables en decimal (ej. 13% = 0.13)
  normalizedMargin: number;
  normalizedNetMargin?: number;
  growthStage1: number; // Años 1-5
  growthStage2: number; // Años 6-10
  wacc: number; // Tasa de descuento
  terminalGrowth: number; // Crecimiento perpetuo
  buybackRate: number; // Positivo = recompra, negativo = dilución
  exitPER: number; // PER de salida año 10
  targetMoS: number; // Margen de seguridad mínimo requerido
}

export interface YearlyProjection {
  year: number;
  revenue: number;
  fcf: number;
  presentValue: number;
}

export interface OperativeScenarioSummary {
  label: "Conservador" | "Base" | "Optimista";
  growthStage1: number;
  wacc: number;
  normalizedMargin: number;
  fairValuePerShare: number;
  marginOfSafety: number;
  upsidePotential: number;
  projectedCAGR: number;
  valid: boolean;
}

export interface SensitivityMatrixCell {
  wacc: number;
  growthStage1: number;
  fairValuePerShare: number | null;
  marginOfSafety: number | null;
  isBase: boolean;
}

export interface OperativeValuationResult {
  valid: boolean;
  error: string | null;
  fairValuePerShare: number;
  overvaluedThreshold: number;
  enterpriseValue: number;
  equityValue: number;
  sumPV: number;
  terminalValue: number;
  pvTerminalValue: number;
  terminalValueWeight: number;
  marginOfSafety: number;
  upsidePotential: number;
  meetsTargetMoS: boolean;
  projectedRevenueYear10: number;
  projectedNetIncomeYear10: number;
  projectedSharesYear10: number;
  projectedEpsYear10: number;
  projectedPriceYear10: number;
  projectedCAGR: number;
  projections: YearlyProjection[];
  scenarios: OperativeScenarioSummary[];
  sensitivity: {
    waccValues: number[];
    growthValues: number[];
    rows: SensitivityMatrixCell[][];
  };
  warnings: string[];
}

export interface BankValuationInputs {
  ticker: string;
  currentPrice: number;
  bookValuePerShare: number;
  sustainableRoe: number; // decimal ej. 0.15
  costOfEquity: number; // decimal ej. 0.11
  perpetualGrowth: number; // decimal ej. 0.03
  dividendYield: number; // decimal ej. 0.025
  targetMoS: number;
}

export interface BankScenarioSummary {
  label: "Conservador" | "Base" | "Optimista";
  roe: number;
  costOfEquity: number;
  justifiedPB: number;
  fairValuePerShare: number;
  marginOfSafety: number;
  valid: boolean;
}

export interface BankValuationResult {
  valid: boolean;
  error: string | null;
  currentPB: number;
  justifiedPB: number;
  fairValuePerShare: number;
  overvaluedThreshold: number;
  marginOfSafety: number;
  upsidePotential: number;
  meetsTargetMoS: boolean;
  expectedAnnualReturn: number;
  scenarios: BankScenarioSummary[];
  warnings: string[];
}

export interface EtfValuationInputs {
  ticker: string;
  currentPrice: number;
  currentPE: number;
  referencePE: number;
  dividendYield: number; // decimal
  expectedEarningsGrowth: number; // decimal
  expenseRatio: number; // decimal (ej. 0.0009 = 0.09%)
  inflationUsd: number; // decimal (ej. 0.025 = 2.5%)
  targetMoS: number;
}

export interface EtfValuationResult {
  valid: boolean;
  error: string | null;
  earningsYield: number;
  fairValuePerShare: number;
  overvaluedThreshold: number;
  marginOfSafety: number;
  upsidePotential: number;
  meetsTargetMoS: boolean;
  expectedNominalReturn: number;
  expectedRealReturn: number;
  feeDrag10Y: number; // % de capital comido por expense ratio en 10 años
  feeDrag20Y: number;
  warnings: string[];
}

export interface QualityPillar {
  id: "CRECIMIENTO" | "RENTABILIDAD" | "SOLIDEZ" | "RETORNO";
  question: string;
  verdict: string;
  detail: string;
  status: QualityPillarStatus;
  score: number;
  maxScore: number;
}

export interface QualityMoatAssessment {
  score: number; // 0-100
  label: QualityLabel;
  headline: string;
  pillars: QualityPillar[];
  redFlags: string[];
  isValueTrapRisk: boolean;
}

export interface SavedValuation {
  id: string;
  user_id?: string;
  ticker: string;
  ticker_cedear: string | null;
  nombre: string;
  valuation_profile: FairValueProfile;
  ratio_cedear: number | null;
  sector: string | null;
  pais?: string | null;
  moneda_analisis: string;
  precio_actual_usd: number;
  fair_value_usd: number;
  fair_value_conservador_usd: number | null;
  fair_value_optimista_usd: number | null;
  fair_value_referencia_usd?: number | null;
  referencia_fuente?: string | null;
  estado_tesis?: ValuationThesisState;
  conviccion?: ValuationConviction | null;
  moat_manual?: ValuationMoat | null;
  es_favorito?: boolean;
  margen_seguridad_pct: number;
  upside_pct: number;
  cagr_proyectado_pct: number | null;
  quality_score: number;
  quality_label: QualityLabel;
  inputs_json: Record<string, unknown>;
  fundamentals_snapshot_json: Record<string, unknown>;
  notas: string | null;
  valuated_at: string;
  created_at?: string;
  updated_at?: string;
}

export interface LiveTickerPrice {
  price: number;
  changePct: number | null;
  updatedAt: string;
}

export interface LiveValuationMetrics {
  effectivePriceUsd: number;
  isLivePrice: boolean;
  dayChangePct: number | null;
  priceDriftPct: number | null;
  liveMarginOfSafetyPct: number;
  liveUpsidePct: number;
  refMarginOfSafetyPct: number | null;
  targetMoSPct: number;
  meetsTargetMoS: boolean;
  valuationStatus: "INFRAVALORADA" | "JUSTA" | "SOBREVALORADA";
}

export interface CedearRatiosSnapshot {
  ratios: Record<string, number>;
  rawLabels?: Record<string, string>;
  sources: Array<"BYMA_PDF" | "CVSA_XLSX">;
  bymaPdfUrl: string | null;
  cvsaXlsxUrl: string | null;
  totalTickers: number;
  updatedAt: string;
}

export interface HydratedInvestmentsData {
  mode: "supabase" | "demo";
  currentUser: Profile | null;
  settings: InvestmentSettings;
  assets: InvestmentAsset[];
  transactions: InvestmentTransaction[];
  retirementScenarios: RetirementScenario[];
  valuations: SavedValuation[];
  exchangeRates: ExchangeRate[];
  initialQuotes: Record<string, MarketQuote>;
  cedearRatiosSnapshot?: CedearRatiosSnapshot | null;
}

export interface HistoricalPricePoint {
  date: string; // YYYY-MM-DD
  price: number;
}

export interface AssetHistoricalPriceSeries {
  currency: Currency;
  source: "YAHOO" | "BINANCE" | "STABLECOIN";
  splitAdjusted: boolean;
  points: HistoricalPricePoint[];
}

export interface HistoricalFxPoint {
  date: string; // YYYY-MM-DD
  rate: number;
}

export type BenchmarkPortfolioId = "SPY" | "GLOBAL" | "BTC";
export type BenchmarkEtfSymbol = "SPY" | "IWM" | "VEA" | "IEMG" | "BTC";

export interface BenchmarkConstituentWeight {
  symbol: BenchmarkEtfSymbol;
  name: string;
  region: string;
  weight: number; // 0..1
  color: string;
}

export interface BenchmarkPortfolioDefinition {
  id: BenchmarkPortfolioId;
  name: string;
  shortName: string;
  description: string;
  colorLight: string;
  colorDark: string;
  constituents: BenchmarkConstituentWeight[];
}

export interface BenchmarkHistoryPoint {
  valuacionUsd: number;
  valuacionArs: number;
  invertidoUsd: number;
  invertidoArs: number;
  retornoTotalUsd: number;
  retornoTotalArs: number;
  retornoPct: number;
}

export interface BenchmarkConstituentSummary {
  symbol: BenchmarkEtfSymbol;
  name: string;
  region: string;
  targetWeightPct: number;
  currentWeightPct: number;
  color: string;
  units: number;
  costoUsd: number;
  costoArs: number;
  valuacionUsd: number;
  valuacionArs: number;
  retornoUsd: number;
  retornoArs: number;
  retornoPct: number;
}

export interface BenchmarkPortfolioSummary {
  id: BenchmarkPortfolioId;
  name: string;
  shortName: string;
  description: string;
  colorLight: string;
  colorDark: string;
  available: boolean;
  valuacionUsd: number;
  valuacionArs: number;
  invertidoUsd: number;
  invertidoArs: number;
  gananciaRealizadaUsd: number;
  gananciaRealizadaArs: number;
  retornoTotalUsd: number;
  retornoTotalArs: number;
  retornoPct: number;
  /** Diferencia (Tu portfolio - Benchmark): positivo = tu cartera ganó al índice */
  alphaUsd: number;
  alphaArs: number;
  alphaPctPoints: number;
  constituents: BenchmarkConstituentSummary[];
}

export interface PortfolioHistoryPayload {
  pricesByAssetId: Record<string, AssetHistoricalPriceSeries>;
  fxByType: Partial<Record<"CCL" | "MEP" | "CRIPTO", HistoricalFxPoint[]>>;
  benchmarksBySymbol?: Partial<Record<BenchmarkEtfSymbol, HistoricalPricePoint[]>>;
  fetchedAt: string;
}

export type PortfolioGrowthRange = "1M" | "3M" | "6M" | "YTD" | "1A" | "ALL";

export interface PortfolioGrowthEvent {
  ticker: string;
  tipo: InvestmentTransactionType;
  amountUsd: number;
  amountArs: number;
}

export interface PortfolioGrowthPoint {
  date: string; // YYYY-MM-DD
  label: string;
  isToday: boolean;
  isBaselineAnchor?: boolean;
  valuacionUsd: number;
  valuacionArs: number;
  invertidoUsd: number;
  invertidoArs: number;
  gananciaNoRealizadaUsd: number;
  gananciaNoRealizadaArs: number;
  gananciaRealizadaUsd: number;
  gananciaRealizadaArs: number;
  dividendosUsd: number;
  dividendosArs: number;
  retornoTotalUsd: number;
  retornoTotalArs: number;
  retornoPct: number;
  benchmarks?: Partial<Record<BenchmarkPortfolioId, BenchmarkHistoryPoint>>;
  events: PortfolioGrowthEvent[];
}

export interface PortfolioGrowthSeriesResult {
  points: PortfolioGrowthPoint[];
  hasMarketHistory: boolean;
  marketCoveragePct: number;
  firstOperationDate: string | null;
  benchmarkSummaries: Record<BenchmarkPortfolioId, BenchmarkPortfolioSummary>;
}

export type PortfolioCompositionGroupBy = "ASSET" | "CLASS" | "SECTOR";

export interface PortfolioCompositionSlice {
  key: string;
  label: string;
  sublabel: string;
  value: number;
  valueOpposite: number;
  cost: number;
  pnl: number;
  pnlPct: number;
  weightPct: number;
  color: string;
  count: number;
  assetId?: string;
  assetClass?: InvestmentAssetClass;
  groupedTickers?: string[];
}

export interface TreemapRect {
  key: string;
  x: number; // 0..100 %
  y: number; // 0..100 %
  width: number; // 0..100 %
  height: number; // 0..100 %
}

export type RggMoatRating = "WIDE" | "NARROW" | "NONE";
export type RggUncertaintyLevel = "LOW" | "MEDIUM" | "HIGH" | "VERY_HIGH";
export type RggConvictionLevel = "HIGH" | "STANDARD" | "LOW";
export type RggReportVerdict =
  | "COMPRA_ACTIVA"
  | "COMPRA_ESCALONADA"
  | "ZONA_REVISION"
  | "WATCHLIST_ESPERAR";

export type LiveEntryZoneStatus =
  | "EN_ZONA_COMPRA"
  | "INMINENTE"
  | "ZONA_REVISION"
  | "EN_ESPERA";

export interface AdvisorFeaturedValuation {
  tickerUsa: string;
  tickerCedear: string | null;
  ratioCedear: number | null;
  nombre: string;
  sector: string;
  industria: string;
  pais: string;
  perfilValuacion: FairValueProfile;

  // Vigencia e historial del informe
  fechaInforme: string; // YYYY-MM-DD
  etiquetaFecha: string; // ej. "Dic 2026 (Act.)" o "Ago 2026"
  tieneActualizacion: boolean;
  notaActualizacion: string | null;
  precioReferenciaInformeUsd: number;

  // Valoración cuantitativa RGG + referencias externas
  metodoPrincipal: string;
  tasaDescuentoPct: number; // WACC o Ke en %
  crecimientoTerminalPct: number | null;
  fairValueConservadorUsd: number | null;
  fairValueBaseUsd: number;
  fairValueRangoMinUsd: number | null;
  fairValueRangoMaxUsd: number | null;
  fairValueOptimistaUsd: number | null;
  fairValueMorningstarUsd: number | null;
  consensoAnalistasUsd: number | null;

  // Retorno Total Proyectado (neto post-withholding 30%) y Doble Check
  rtp5yPrecioInformePct: number | null;
  rtp10yPrecioInformePct: number | null;
  rtp5yPrecioObjetivoPct: number | null;
  rtp10yPrecioObjetivoPct: number | null;
  dobleCheckPrecioInforme: number;
  dobleCheckPrecioObjetivo: number;
  dobleCheckTotal: number;
  metodoCuartaCondicion: string;
  dividendYieldInformePct: number | null;

  // Plan operativo RGG (protocolo escalonado y salida)
  veredictoInforme: RggReportVerdict;
  veredictoResumen: string;
  precioZonaRevisionUsd: number | null;
  precioObjetivoEntradaUsd: number;
  tramosEntradaUsd: number[]; // T1..T5 ordenados descendentemente
  intervaloTramosPct: number; // 3 o 5 según Beta
  precioPromedioProtocoloUsd: number | null;
  estrategiaSalida: string;
  precioSalidaReferenciaUsd: number | null;

  // Calidad, convicción y peso en cartera
  moat: RggMoatRating;
  fuentesMoat: string[];
  incertidumbre: RggUncertaintyLevel;
  conviccion: RggConvictionLevel;
  clasificacionRgg: string | null;
  pesoSugeridoMinPct: number;
  pesoSugeridoMaxPct: number;
  beta: number | null;

  // Tesis cualitativa para comparar y decidir
  sintesisTesis: string;
  puntosFuertesBull: string[];
  riesgosClaveBear: string[];
  alertasContables: string | null;
  cuandoNoComprar: string[];
  triggersMonitoreo: string[];
}

export interface FeaturedPortfolioFit {
  inPortfolio: boolean;
  currentWeightPct: number;
  currentValuacionUsd: number;
  currentPpcUsd: number | null;
  averagesDownPpc: boolean | null;
  weightStatus: "SIN_POSICION" | "BAJO_PESO" | "EN_RANGO" | "SOBRE_PESO";
  sectorWeightCurrentPct: number;
  suggestedOneTrancheUsd: number | null;
  suggestedOneTrancheArs: number | null;
}

export interface FeaturedLiveEvaluation {
  item: AdvisorFeaturedValuation;
  effectivePriceUsd: number;
  isLivePrice: boolean;
  dayChangePct: number | null;
  priceChangeVsReportPct: number;
  cedearPriceArs: number | null;
  targetEntryCedearArs: number | null;
  liveMoSRggPct: number;
  liveUpsideRggPct: number;
  liveMoSMorningstarPct: number | null;
  entryStatus: LiveEntryZoneStatus;
  activeTrancheNumber: number | null;
  nextTrancheNumber: number | null;
  nextTranchePriceUsd: number | null;
  distanceToEntryPct: number;
  estimatedLiveRtp10yPct: number | null;
  portfolioFit: FeaturedPortfolioFit;
}

export interface BilingualMoney {
  usd: number;
  ars: number;
}

export type BrokerId =
  | "IOL"
  | "BALANZ"
  | "PPI"
  | "BULL_MARKET"
  | "COCOS"
  | "BINANCE"
  | "GENERICO";

export interface ParsedBrokerRow {
  rowId: string;
  sourceLine: number;
  broker: BrokerId;
  ticker: string;
  normalizedTicker: string;
  nombreSugerido: string;
  assetClass: InvestmentAssetClass;
  tipo: InvestmentTransactionType;
  fecha: string; // YYYY-MM-DD
  cantidad: number;
  precio_unitario: number;
  moneda: Currency;
  comision: number;
  impuestos: number;
  fx_rate_snapshot: number | null;
  fx_rate_tipo: InvestmentFxType;
  quote_unit_divisor: number;
  ratio_cedear: number | null;
  notas: string | null;
  isDuplicate: boolean;
  duplicateReason?: string;
  confidence: "ALTA" | "MEDIA" | "BAJA";
  warnings: string[];
}

export interface BrokerImportParseResult {
  brokerDetectado: BrokerId;
  parserUsado: "DETERMINISTICO" | "GEMINI_PDF" | "HIBRIDO";
  totalFilasLeidas: number;
  rows: ParsedBrokerRow[];
  warnings: string[];
}
