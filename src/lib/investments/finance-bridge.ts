import { calculateHistoricalAnalytics } from "@/lib/finance/historical-analytics";
import { addMonthsToPeriod, getCurrentPeriod } from "@/lib/utils";
import type {
  CardStatementOverride,
  Category,
  CreditCard,
  InflationRate,
  Installment,
  InstallmentPlan,
  Transaction,
  Workspace,
} from "@/types/finance";
import type {
  PersonalFinanceBridgeMetrics,
  RetirementWindowMonths,
} from "@/types/investments";

/**
 * Puente estrictamente de solo lectura desde Finanzas (espacio PERSONAL únicamente)
 * hacia la Planilla de Retiro en Inversiones.
 * Reutiliza `calculateHistoricalAnalytics` en modo `USD_CONSTANTE` para garantizar
 * paridad exacta (incluye cuotas de tarjetas e impuestos de resumen).
 */
export function computePersonalFinanceBridgeMetrics(params: {
  workspaces: Workspace[];
  transactions: Transaction[];
  plans: InstallmentPlan[];
  installments: Installment[];
  categories: Category[];
  cards?: CreditCard[];
  statementOverrides?: CardStatementOverride[];
  inflationRates?: InflationRate[];
  currentFxRate: number;
  windowMonths: RetirementWindowMonths;
  referencePeriod?: string;
}): PersonalFinanceBridgeMetrics | null {
  const {
    workspaces,
    transactions,
    plans,
    installments,
    categories,
    cards = [],
    statementOverrides = [],
    inflationRates = [],
    currentFxRate,
    windowMonths,
    referencePeriod = getCurrentPeriod(),
  } = params;

  // Aislamiento estricto: jamás mezclar espacios SHARED de pareja
  const personalWorkspace = workspaces.find((w) => w.tipo === "PERSONAL");
  if (!personalWorkspace) return null;

  const endPeriod = referencePeriod;
  const startPeriod = addMonthsToPeriod(endPeriod, -(windowMonths - 1));

  const analytics = calculateHistoricalAnalytics({
    workspace: personalWorkspace,
    transactions,
    plans,
    installments,
    categories,
    cards,
    statementOverrides,
    inflationRates,
    startPeriod,
    endPeriod,
    valuationMode: "USD_CONSTANTE",
    currentFxRate: currentFxRate > 0 ? currentFxRate : 1200,
  });

  const activeMonths = analytics.months.filter(
    (m) => m.ingresos > 0 || m.egresos > 0 || m.ahorro > 0
  );
  const divisor = activeMonths.length;

  if (divisor === 0) {
    return {
      windowMonths,
      startPeriod,
      endPeriod,
      monthsWithData: 0,
      avgMonthlyIncomeUsd: 0,
      avgMonthlyExpenseUsd: 0,
      avgMonthlySavingsUsd: 0,
      savingsRatePct: 0,
      workspaceName: personalWorkspace.nombre,
    };
  }

  const sumIncome = activeMonths.reduce((acc, m) => acc + m.ingresos, 0);
  const sumExpense = activeMonths.reduce((acc, m) => acc + m.egresos, 0);
  const sumSavings = activeMonths.reduce((acc, m) => acc + m.ahorro, 0);

  const avgMonthlyIncomeUsd = Number((sumIncome / divisor).toFixed(2));
  const avgMonthlyExpenseUsd = Number((sumExpense / divisor).toFixed(2));
  const avgMonthlySavingsUsd = Number((sumSavings / divisor).toFixed(2));
  const savingsRatePct =
    avgMonthlyIncomeUsd > 0
      ? Number(((avgMonthlySavingsUsd / avgMonthlyIncomeUsd) * 100).toFixed(1))
      : 0;

  return {
    windowMonths,
    startPeriod,
    endPeriod,
    monthsWithData: divisor,
    avgMonthlyIncomeUsd,
    avgMonthlyExpenseUsd,
    avgMonthlySavingsUsd,
    savingsRatePct,
    workspaceName: personalWorkspace.nombre,
  };
}
