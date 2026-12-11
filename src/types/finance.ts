export type WorkspaceType = "PERSONAL" | "SHARED";
export type Currency = "ARS" | "USD";
export type ExchangeRateType = "MEP" | "CCL" | "BLUE" | "OFICIAL" | "CRIPTO";
export type MemberRole = "OWNER" | "MEMBER";
export type TransactionType = "INGRESO" | "EGRESO" | "AHORRO";
export type TransactionStatus = "CONFIRMADO" | "PENDIENTE";
export type PaymentMethod =
  | "EFECTIVO"
  | "DEBITO"
  | "TRANSFERENCIA"
  | "MERCADO_PAGO"
  | "CREDITO"
  | "OTRO";

export type FundOrigin = "POZO_COMUN" | "BOLSILLO_PERSONAL";
export type ReimbursementMode = "NO_APLICA" | "DESDE_POZO" | "ENTRE_MIEMBROS";
export type ReimbursementStatus = "NO_APLICA" | "PENDIENTE" | "REINTEGRADO";
export type InstallmentStatus = "PENDIENTE" | "PAGADA";

export interface Profile {
  id: string;
  nombre: string;
  email: string;
  telegram_chat_id: string | null;
  created_at?: string;
}

export interface Workspace {
  id: string;
  nombre: string;
  tipo: WorkspaceType;
  moneda_principal: Currency;
  tipo_dolar_referencia: ExchangeRateType;
  telegram_chat_id: string | null;
  invite_code: string | null;
  pct_ahorro: number;
  pct_necesarios: number;
  pct_evitables: number;
  porcentaje_aporte_default: number;
  created_at?: string;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  rol: MemberRole;
  porcentaje_aporte: number;
  profile?: Profile;
}

export interface Category {
  id: string;
  workspace_id: string | null;
  nombre: string;
  icono: string;
  color: string;
  es_fijo_default: boolean;
  es_necesario_default: boolean;
}

export interface Transaction {
  id: string;
  workspace_id: string;
  created_by_user_id: string;
  paid_by_user_id: string;
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  fx_rate_snapshot: number;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  fecha: string; // YYYY-MM-DD
  periodo_presupuestario?: string | null; // YYYY-MM explícito (ej. sueldo cobrado el 29/11 para diciembre)
  estado: TransactionStatus;
  origen_fondos: FundOrigin | null;
  modo_reintegro: ReimbursementMode;
  estado_reintegro: ReimbursementStatus;
  linked_transaction_id: string | null;
  created_at?: string;
}

export interface InflationRate {
  periodo: string; // YYYY-MM
  ipc_mensual_pct: number; // Ej: 2.7
}

export interface RecurringTemplate {
  id: string;
  workspace_id: string;
  tipo: TransactionType;
  descripcion: string;
  monto: number;
  moneda: Currency;
  category_id: string | null;
  metodo_pago: PaymentMethod;
  es_necesario: boolean;
  dia_habitual: number; // 1-31
  activo: boolean;
}

export interface CardStatementOverride {
  id: string;
  workspace_id: string;
  card_id: string;
  periodo: string; // YYYY-MM
  fecha_cierre_real: string | null; // YYYY-MM-DD
  fecha_vencimiento_real: string | null; // YYYY-MM-DD
  impuestos_resumen_ars: number;
}

export type HistoricalValuationMode =
  | "ARS_NOMINAL"
  | "ARS_REAL_HOY"
  | "USD_CONSTANTE";

export interface CreditCard {
  id: string;
  workspace_id: string;
  owner_user_id: string;
  nombre: string;
  dia_cierre_habitual: number;
  dia_vencimiento_habitual: number;
}

export interface InstallmentPlan {
  id: string;
  workspace_id: string;
  card_id: string;
  paid_by_user_id: string;
  descripcion: string;
  monto_total: number;
  moneda: Currency;
  cantidad_cuotas: number;
  fecha_compra: string; // YYYY-MM-DD
  es_fijo?: boolean;
  es_necesario: boolean;
  category_id: string | null;
  origen_fondos: FundOrigin | null;
  modo_reintegro: ReimbursementMode;
  estado_reintegro: ReimbursementStatus;
  created_at?: string;
}

export interface Installment {
  id: string;
  plan_id: string;
  numero_cuota: number;
  monto_cuota: number;
  periodo_resumen: string; // YYYY-MM
  estado: InstallmentStatus;
  fx_rate_snapshot: number | null;
  paid_at: string | null;
}

export interface ExchangeRate {
  id?: string;
  fecha: string; // YYYY-MM-DD
  tipo: ExchangeRateType;
  compra: number;
  venta: number;
}

export interface KeywordRule {
  id: string;
  workspace_id: string;
  palabra_clave: string;
  category_id: string;
  es_fijo: boolean;
  es_necesario: boolean;
}

export type SavingsGoalType = "OBJETIVO_FIJO" | "LARGO_PLAZO";

export interface SavingsGoal {
  id: string;
  workspace_id: string;
  nombre: string;
  tipo_meta?: SavingsGoalType;
  monto_objetivo: number | null;
  monto_asignado: number;
  monto_usado?: number;
  moneda: Currency;
  porcentaje_asignacion?: number;
  icono: string;
  color: string;
  completada: boolean;
}

// ============================================================================
// DTOs y Resultados Calculados
// ============================================================================

export interface Matrix2x2Breakdown {
  fijoNecesario: number;
  fijoEvitable: number;
  variableNecesario: number;
  variableEvitable: number;
}

export interface UnifiedExpenseItem {
  id: string;
  source: "TRANSACTION" | "INSTALLMENT" | "CARD_TAX";
  plan_id?: string;
  descripcion: string;
  montoOriginal: number;
  moneda: Currency;
  montoEnMonedaBase: number;
  montoEnUsd: number;
  es_fijo: boolean;
  es_necesario: boolean;
  category_id: string | null;
  fecha: string;
  paid_by_user_id: string;
  card_name?: string;
  cuotaLabel?: string;
  finalPeriod?: string; // YYYY-MM de la última cuota de este plan
  estado: TransactionStatus | InstallmentStatus;
}

export interface UnifiedBudgetSummary {
  period: string; // YYYY-MM
  displayCurrency: Currency;
  currentFxRate: number;
  ingresosTotales: number;
  ingresosTotalesArs: number;
  ingresosTotalesUsd: number;
  egresosTotales: number; // NO incluye tipo === 'AHORRO'
  egresosTotalesArs: number;
  egresosTotalesUsd: number;
  ahorroObjetivo: number;
  ahorroEjecutado: number;
  ahorroEjecutadoArs: number;
  ahorroEjecutadoUsd: number;
  ahorroReservadoParaMargen: number;
  ahorroPendienteObjetivo: number;
  tasaAhorroRealPct: number;
  necesariosTope: number;
  necesariosGastado: number;
  evitablesTope: number;
  evitablesGastado: number;
  saldoDisponibleParaGastar: number;
  saldoSinReservaAhorro: number;
  alertaEvitables80: boolean;
  matrix2x2: Matrix2x2Breakdown;
  gastosDelMes: UnifiedExpenseItem[];
  gastosEvitablesOrdenados: UnifiedExpenseItem[];
}

export interface ReimbursementSummary {
  reintegroDesdePozoPorMiembro: Array<{
    userId: string;
    nombre: string;
    montoArs: number;
    cantidadMovimientos: number;
  }>;
  balanceEntreMiembros: {
    deudorUserId: string | null;
    deudorNombre: string | null;
    acreedorUserId: string | null;
    acreedorNombre: string | null;
    montoNetoArs: number;
    detalle: string;
  };
  totalPendienteArs: number;
  pendingTransactionIds: string[];
  pendingPlanIds: string[];
}

export interface HouseholdFundSummary {
  pozoAcumuladoArs: number;
  pozoAcumuladoUsd: number;
  ingresosHistoricosArs: number;
  egresosDesdePozoArs: number;
  totalAsignadoCajitasArs: number;
  disponibleSinAsignarArs: number;
}

export interface CashWalletSummary {
  saldoTeoricoArs: number;
  ingresosEfectivoArs: number;
  egresosEfectivoArs: number;
}

export interface FutureCommitmentPoint {
  periodo: string; // YYYY-MM
  label: string; // Ej: "Nov 26"
  totalArs: number;
  totalUsd: number;
  cuotasOnlyArs?: number;
  cuotasOnlyUsd?: number;
  onePayArs?: number;
  onePayUsd?: number;
  byCard: Record<string, number>;
}

export type FixedCommitmentSource = "RECURRING_TEMPLATE" | "FIXED_CATEGORY_AVG";

export interface EstimatedFixedCommitmentItem {
  key: string;
  label: string;
  categoryId: string | null;
  source: FixedCommitmentSource;
  montoMensualArs: number;
  montoMensualUsd: number;
  monthsSampled?: number;
}

export interface FutureCommitmentWithFixedPoint {
  periodo: string;
  label: string;
  cuotasArs: number;
  cuotasUsd: number;
  fijosAdicionalesArs: number;
  fijosAdicionalesUsd: number;
  totalComprometidoArs: number;
  totalComprometidoUsd: number;
  libreEstimadoArs: number | null;
  libreEstimadoUsd: number | null;
}

export type BaseIncomeSourceKind =
  | "SALARY_CATEGORY"
  | "SALARY_KEYWORD"
  | "ALL_INCOME"
  | "NONE";

export interface FutureCommitmentsWithFixedSummary {
  totalMensualFijosArs: number;
  totalMensualFijosUsd: number;
  items: EstimatedFixedCommitmentItem[];
  estimatedMonthlyIncomeArs: number;
  estimatedMonthlyIncomeUsd: number;
  incomeSourcePeriod: string | null;
  incomeSourceKind: BaseIncomeSourceKind;
  months: FutureCommitmentWithFixedPoint[];
}

export interface ReleasedInstallmentPlanItem {
  planId: string;
  descripcion: string;
  cardName: string;
  cantidadCuotas: number;
  ultimaCuotaPeriodo: string; // YYYY-MM (mes en que se paga la última cuota)
  montoMensualOriginal: number;
  moneda: Currency;
  montoMensualArs: number;
  montoMensualUsd: number;
}

export interface FutureInstallmentReleasePoint {
  periodo: string; // YYYY-MM (mes en que se libera la plata = última cuota + 1 mes)
  label: string; // Ej: "Ene 27"
  liberadoMesArs: number;
  liberadoMesUsd: number;
  liberadoAcumuladoArs: number;
  liberadoAcumuladoUsd: number;
  planesFinalizados: ReleasedInstallmentPlanItem[];
}

export interface HistoricalUsdPoint {
  periodo: string;
  label: string;
  ingresosUsd: number;
  egresosUsd: number;
  ahorroUsd: number;
}

export interface SavingsDistributionSlice {
  goalId: string;
  goalName: string;
  porcentaje: number;
  deltaInGoalCurrency: number;
  goalCurrency: Currency;
  deltaUsd: number;
  deltaArs: number;
}

export interface SavingsGoalWithMetrics {
  goal: SavingsGoal;
  pctProgreso: number | null;
  faltante: number | null;
  aporteMensualEstimado: number;
  mesesEstimadosRestantes: number | null;
  valorUsd: number;
  valorArs: number;
}

export interface WorkspaceSavingsSummary {
  ahorroHistoricoUsd: number;
  ahorroHistoricoArs: number;
  totalUsadoUsd: number;
  totalUsadoArs: number;
  patrimonioAhorradoUsd: number;
  patrimonioAhorradoArs: number;
  totalAsignadoUsd: number;
  totalAsignadoArs: number;
  libreSinAsignarUsd: number;
  libreSinAsignarArs: number;
  porcentajeTotalAsignado: number;
  ahorroMesActualUsd: number;
  ahorroMesActualArs: number;
  ahorroObjetivoMesUsd: number;
  ahorroObjetivoMesArs: number;
  promedioAhorroMensualUsd: number;
  goalsWithMetrics: SavingsGoalWithMetrics[];
}
