import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCleanStateSnapshot,
  buildDemoStateSnapshot,
} from "../src/lib/demo-data";
import {
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateCoupleReimbursements,
  calculateHouseholdFund,
  calculateUnifiedBudget,
  getHistoricalUsdSeries,
} from "../src/lib/finance/budget";
import { getLatestExchangeRate } from "../src/lib/finance/exchange-rate";
import { generateFinancialRadiographyMarkdown } from "../src/lib/finance/export-markdown";
import {
  calculateHistoricalAnalytics,
  calculateItemInflationEvolution,
} from "../src/lib/finance/historical-analytics";
import {
  compareInstallmentsVsCash,
  estimateDaysToFirstDueDate,
  generateInstallments,
  getFutureCardCommitments,
  getFutureInstallmentReleases,
  rebuildInstallmentsForPlanEdit,
  suggestFirstStatementPeriod,
  summarizeCardStatementPeriod,
} from "../src/lib/finance/installments";
import { calculateFutureCommitmentsWithFixed } from "../src/lib/finance/fixed-commitments";
import {
  normalizeCategoryNameKey,
  parseAndValidateLocalBackup,
} from "../src/lib/finance/cloud-migration";
import {
  isMfaChallengeRequired,
  normalizeTotpQrDataUri,
  sanitizeTotpCode,
  translateMfaError,
} from "../src/lib/supabase/mfa";
import {
  filterAndSortMovementRows,
  makeCardTipoFilter,
  parseCardIdFromTipoFilter,
  type UnifiedMovementRow,
} from "../src/lib/finance/movement-sorting";
import { parsePdfStatementText } from "../src/lib/finance/pdf-statement-parser";
import {
  parseCsvTextToRows,
  parseRowsWithColumnMapping,
  parseSpreadsheetStatement,
} from "../src/lib/finance/spreadsheet-statement-parser";
import {
  calculateProportionalDistribution,
  calculateWorkspaceSavingsSummary,
} from "../src/lib/finance/savings";
import {
  evaluateDeficitCompensation,
  FREE_SAVINGS_RESCUE_PREFIX,
  isFreeSavingsRescueTransaction,
  planMonthSavingsReduction,
} from "../src/lib/finance/deficit-compensation";
import {
  buildSampleStatementForPeriod,
  parseAndReconcileStatement,
  partitionStatementLinesForImport,
  reconcileParsedPdfEntries,
  reconcileTaxLines,
} from "../src/lib/finance/statement-reconciler";
import { parseTelegramMessageText } from "../src/lib/telegram/parser";
import {
  addMonthsToPeriod,
  formatDateDisplay,
  formatDualMoney,
  formatMoney,
  getCurrentPeriod,
  parseDateDisplayToIso,
} from "../src/lib/utils";

test("Presupuesto inverso unificado separa AHORRO de EGRESOS e incluye cuotas del período", () => {
  const demo = buildDemoStateSnapshot();
  const curPeriod = getCurrentPeriod();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;

  const summary = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: demo.transactions,
    plans: demo.installmentPlans,
    installments: demo.installments,
    cards: demo.creditCards,
    period: curPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1185,
  });

  // Ingresos: 2,600,000 + 80,000 (extracción efectivo) = 2,680,000
  assert.equal(summary.ingresosTotales, 2680000);
  // Ahorro: 440 USD * 1185 = 521,400 (NO debe sumarse en egresosTotales)
  assert.equal(summary.ahorroEjecutado, 521400);
  assert.ok(summary.egresosTotales > 0);
  // Las cuotas del período (40,000 Nike + 140,000 Neumáticos = 180,000) deben estar incluidas en gastosDelMes
  const installmentItems = summary.gastosDelMes.filter(
    (g) => g.source === "INSTALLMENT"
  );
  assert.equal(installmentItems.length, 2);
});

test("Imputación de cuotas según día de cierre y generación de centavos exactos", () => {
  assert.equal(suggestFirstStatementPeriod("2026-11-15", 20), "2026-11");
  assert.equal(suggestFirstStatementPeriod("2026-11-20", 20), "2026-11");
  assert.equal(suggestFirstStatementPeriod("2026-11-21", 20), "2026-12");

  const installments = generateInstallments(
    {
      id: "plan-test",
      monto_total: 1000,
      cantidad_cuotas: 3,
      fecha_compra: "2026-11-10",
    },
    "2026-11"
  );
  assert.equal(installments.length, 3);
  assert.equal(installments[0].periodo_resumen, "2026-11");
  assert.equal(installments[1].periodo_resumen, "2026-12");
  assert.equal(installments[2].periodo_resumen, "2027-01");
  const totalSum = installments.reduce((acc, i) => acc + i.monto_cuota, 0);
  assert.equal(Number(totalSum.toFixed(2)), 1000);
});

test("Dólar histórico usa fallback al último día hábil previo en fines de semana", () => {
  const rates = [
    { fecha: "2026-11-13", tipo: "MEP" as const, compra: 1170, venta: 1185 },
    { fecha: "2026-11-10", tipo: "MEP" as const, compra: 1150, venta: 1165 },
  ];
  assert.equal(getLatestExchangeRate(rates, "MEP", "2026-11-15"), 1185);
  assert.equal(getLatestExchangeRate(rates, "MEP", "2026-11-11"), 1165);
});

test("Reintegros duales de pareja distinguen DESDE_POZO (100%) vs ENTRE_MIEMBROS (%)", () => {
  const demo = buildDemoStateSnapshot();
  const wsShared = demo.workspaces.find((w) => w.tipo === "SHARED")!;

  const reimbursements = calculateCoupleReimbursements({
    workspaceId: wsShared.id,
    members: demo.members,
    transactions: demo.transactions,
    plans: demo.installmentPlans,
    currentFxRate: 1185,
  });

  // Sofía pagó $148,000 DESDE_POZO
  assert.equal(reimbursements.reintegroDesdePozoPorMiembro.length, 1);
  assert.equal(reimbursements.reintegroDesdePozoPorMiembro[0].nombre, "Sofía");
  assert.equal(reimbursements.reintegroDesdePozoPorMiembro[0].montoArs, 148000);

  // Alex pagó $86,000 ENTRE_MIEMBROS (50/50 -> Sofía debe $43,000 a Alex)
  assert.equal(reimbursements.balanceEntreMiembros.deudorNombre, "Sofía");
  assert.equal(reimbursements.balanceEntreMiembros.acreedorNombre, "Alex");
  assert.equal(reimbursements.balanceEntreMiembros.montoNetoArs, 43000);
});

test("Arqueo de billetera de efectivo calcula saldo teórico y ajuste de diferencia", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;

  const cash = calculateCashWalletBalance(demo.transactions, wsPersonal.id);
  // 80,000 extracción - 38,500 verdulería = 41,500 teórico
  assert.equal(cash.saldoTeoricoArs, 41500);

  const adj = buildCashReconciliationAdjustment({
    theoreticalArs: cash.saldoTeoricoArs,
    actualPhysicalArs: 30000,
  });
  assert.equal(adj.needsAdjustment, true);
  assert.equal(adj.tipo, "EGRESO");
  assert.equal(adj.monto, 11500);
});

test("Calculadora Cuotas vs Contado evalúa conveniencia por valor presente", () => {
  const res = compareInstallmentsVsCash({
    precioContado: 300000,
    montoTotalCuotas: 300000, // 6 cuotas sin interés
    cantidadCuotas: 6,
    inflacionMensualPct: 4,
  });
  assert.equal(res.recomendacion, "CUOTAS");
  assert.ok(res.ahorroRealEnCuotas > 0);
});

test("Parser de Telegram interpreta texto flexible, ahorro, ingresos y comandos", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;

  const p1 = parseTelegramMessageText({
    text: "15000 carniceria",
    workspaceId: wsPersonal.id,
    rules: demo.keywordRules,
  });
  assert.equal(p1.kind, "TRANSACTION");
  if (p1.kind === "TRANSACTION") {
    assert.equal(p1.monto, 15000);
    assert.equal(p1.es_necesario, true);
    assert.equal(p1.category_id, "cat-super");
  }

  const p2 = parseTelegramMessageText({
    text: "usd 200 ahorro",
    workspaceId: wsPersonal.id,
    rules: demo.keywordRules,
  });
  assert.equal(p2.kind, "TRANSACTION");
  if (p2.kind === "TRANSACTION") {
    assert.equal(p2.tipo, "AHORRO");
    assert.equal(p2.moneda, "USD");
    assert.equal(p2.monto, 200);
  }

  const p3 = parseTelegramMessageText({
    text: "/aporte 150000",
    workspaceId: wsPersonal.id,
    rules: demo.keywordRules,
  });
  assert.equal(p3.kind, "COMMAND_APORTE");

  const p4 = parseTelegramMessageText({
    text: "/arqueo 25000",
    workspaceId: wsPersonal.id,
    rules: demo.keywordRules,
  });
  assert.equal(p4.kind, "COMMAND_ARQUEO");
});

test("Exportador de Radiografía IA (.md) y cálculo de Pozo Acumulado generan salida válida", () => {
  const demo = buildDemoStateSnapshot();
  const curPeriod = getCurrentPeriod();
  const wsShared = demo.workspaces.find((w) => w.tipo === "SHARED")!;

  const summary = calculateUnifiedBudget({
    workspace: wsShared,
    transactions: demo.transactions,
    plans: demo.installmentPlans,
    installments: demo.installments,
    cards: demo.creditCards,
    period: curPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1185,
  });
  const fund = calculateHouseholdFund({
    workspaceId: wsShared.id,
    transactions: demo.transactions,
    goals: demo.savingsGoals,
    currentFxRate: 1185,
  });
  const commitments = getFutureCardCommitments({
    plans: demo.installmentPlans,
    installments: demo.installments,
    cards: demo.creditCards,
    workspaceId: wsShared.id,
    startPeriod: curPeriod,
    monthsCount: 12,
    currentFxRate: 1185,
  });

  const md = generateFinancialRadiographyMarkdown({
    workspace: wsShared,
    summary,
    futureCommitments: commitments,
    cashWallet: calculateCashWalletBalance(demo.transactions, wsShared.id),
    householdFund: fund,
    goals: demo.savingsGoals.filter((g) => g.workspace_id === wsShared.id),
  });

  assert.ok(md.includes("# Radiografía Financiera"));
  assert.ok(md.includes("Estado del Fondo Común de la Casa"));
  assert.ok(fund.pozoAcumuladoArs > 0);
});

test("Calculadora Cuotas vs Contado 2.0 simula TNA diaria de billetera y días a 1° cuota", () => {
  const daysAfterClose = estimateDaysToFirstDueDate("2026-11-22", 20, 4);
  const daysBeforeClose = estimateDaysToFirstDueDate("2026-11-18", 20, 4);
  assert.ok(daysAfterClose > daysBeforeClose);

  // 6 cuotas sin interés (300k contado vs 300k cuotas) con 19.5% TNA en Mercado Pago
  const res = compareInstallmentsVsCash({
    precioContado: 300000,
    montoTotalCuotas: 300000,
    cantidadCuotas: 6,
    inflacionMensualPct: 2.0,
    tnaBilleteraPct: 19.5,
    diasHastaPrimeraCuota: 25,
  });

  assert.equal(res.cuotasDetalle.length, 6);
  assert.equal(res.cuotasDetalle[0].diasRendimiento, 25);
  assert.equal(res.cuotasDetalle[1].diasRendimiento, 30);
  assert.ok(res.interesesTotalesGanados > 0);
  assert.ok(res.saldoFinalBilletera > 0);
  assert.equal(res.recomendacion, "CUOTAS");
});

test("Histórico multi-mes con ajuste por IPC Argentina (ARS_REAL_HOY) y Lupita de Inflación", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();
  const startPeriod = addMonthsToPeriod(curPeriod, -5);

  const nom = calculateHistoricalAnalytics({
    workspace: wsPersonal,
    transactions: demo.transactions,
    plans: demo.installmentPlans,
    installments: demo.installments,
    categories: demo.categories,
    statementOverrides: demo.cardStatementOverrides,
    inflationRates: demo.inflationRates,
    startPeriod,
    endPeriod: curPeriod,
    valuationMode: "ARS_NOMINAL",
    currentFxRate: 1185,
  });

  const realHoy = calculateHistoricalAnalytics({
    workspace: wsPersonal,
    transactions: demo.transactions,
    plans: demo.installmentPlans,
    installments: demo.installments,
    categories: demo.categories,
    statementOverrides: demo.cardStatementOverrides,
    inflationRates: demo.inflationRates,
    startPeriod,
    endPeriod: curPeriod,
    valuationMode: "ARS_REAL_HOY",
    currentFxRate: 1185,
  });

  assert.equal(realHoy.months.length, 6);
  assert.ok(realHoy.inflacionAcumuladaPct > 0);
  assert.ok(realHoy.totals.egresos > nom.totals.egresos);

  const lupita = calculateItemInflationEvolution({
    workspace: wsPersonal,
    transactions: demo.transactions,
    plans: demo.installmentPlans,
    installments: demo.installments,
    inflationRates: demo.inflationRates,
    startPeriod,
    endPeriod: curPeriod,
    currentFxRate: 1185,
    searchQuery: "gatos",
  });

  assert.equal(lupita.hasComparison, true);
  assert.ok(lupita.lastArsNominal > lupita.firstArsNominal);
  assert.ok(lupita.variacionNominalPct > 0);
});

test("Conciliador de Resumen detecta coincidencias, nuevos e impuestos/sellos", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();
  const rawText = buildSampleStatementForPeriod(curPeriod);

  const lines = parseAndReconcileStatement({
    rawText,
    workspaceId: wsPersonal.id,
    targetPeriod: curPeriod,
    defaultPaymentMethod: "CREDITO",
    existingTransactions: demo.transactions,
    rules: demo.keywordRules,
    currentFxRate: 1185,
  });

  const matched = lines.filter((l) => l.status === "MATCHED");
  const news = lines.filter((l) => l.status === "NEW");
  const taxes = lines.filter((l) => l.status === "TAX_FEE");

  // Prepaga ($168.000) y PedidosYa ($54.000) coinciden con demo-data del mes actual
  assert.equal(matched.length, 2);
  // Farmacity, Gatos, YPF son nuevos
  assert.equal(news.length, 3);
  // Impuesto de Sellos detectado aparte
  assert.equal(taxes.length, 1);
});

test("Período presupuestario explícito e impuestos del resumen se imputan al mes correcto", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();
  const nextPeriod = addMonthsToPeriod(curPeriod, 1);

  // Sueldo cobrado el 29 del mes actual pero imputado al presupuesto del mes siguiente
  const salaryTx = {
    ...demo.transactions[0],
    id: "tx-salary-early",
    monto: 2000,
    moneda: "USD" as const,
    fx_rate_snapshot: 1200,
    fecha: `${curPeriod}-28`,
    periodo_presupuestario: nextPeriod,
  };

  const budgetNext = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: [...demo.transactions, salaryTx],
    plans: demo.installmentPlans,
    installments: demo.installments,
    cards: demo.creditCards,
    period: nextPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1200,
    statementOverrides: [
      {
        id: "ov-tax-next",
        workspace_id: wsPersonal.id,
        card_id: "card-visa",
        periodo: nextPeriod,
        fecha_cierre_real: null,
        fecha_vencimiento_real: `${nextPeriod}-05`,
        impuestos_resumen_ars: 9500,
      },
    ],
  });

  assert.equal(budgetNext.ingresosTotales, 2400000);
  const taxItems = budgetNext.gastosDelMes.filter((g) => g.source === "CARD_TAX");
  assert.equal(taxItems.length, 1);
  assert.equal(taxItems[0].montoOriginal, 9500);
});

test("Parser PDF Santander Visa extrae cierres, consumos ARS/USD, cuotas, fecha heredada e impuestos netos", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const syntheticSantanderText = `Resumen Visa Santander
Cierre
actual
29/10/26
Vencimiento
actual
11/11/26
Próximo
cierre
26/11/26
Próximo
vencimiento
09/12/26
Total a pagar
En pesos
$ 235.095,00
En dólares
U$S 15,50
Pago anterior y devoluciones
Cr.rg 5617 Perc.30% -$ 3.100,00
Movimientos de ALEX GOMEZ
12/10/26Supermercado Norte123456$ 85.400,00
Estacion Ruta Central123457$ 42.100,00
18/10/26Tienda Tech02 de 06123458$ 95.000,00
20/10/26Streaming Cloud Intl123459U$S 15,50
Impuestos, intereses y percepciones
29/10/26Impuesto de sellos$ 12.440,00
29/10/26IVA RG 4240 21%$ 3.255,00
Total a pagar`;

  const parsed = parsePdfStatementText(syntheticSantanderText, "2026-11");

  assert.equal(parsed.format, "SANTANDER_VISA");
  assert.equal(parsed.closingDate, "2026-10-29");
  assert.equal(parsed.dueDate, "2026-11-11");

  const movements = parsed.entries.filter((e) => e.entryKind === "MOVEMENT");
  const arsMovements = movements.filter((e) => e.moneda === "ARS");
  const usdMovements = movements.filter((e) => e.moneda === "USD");

  const arsSum = arsMovements.reduce((acc, e) => acc + e.monto, 0);
  const usdSum = usdMovements.reduce((acc, e) => acc + e.monto, 0);

  assert.ok(
    Math.abs(arsSum - 222500) < 0.05,
    `Santander ARS movements expected ~222500, got ${arsSum}`
  );
  assert.ok(
    Math.abs(usdSum - 15.5) < 0.05,
    `Santander USD movements expected ~15.5, got ${usdSum}`
  );

  // Fila sin fecha explícita hereda la fecha inmediata anterior
  assert.ok(
    movements.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.fecha)),
    "Todas las filas deben tener fecha YYYY-MM-DD válida"
  );
  const station = movements.find((e) => /estacion ruta/i.test(e.descripcion));
  assert.ok(station, "Debe detectar Estacion Ruta Central con fecha heredada");
  assert.equal(station.fecha, "2026-10-12");

  // Cuotas detectadas (02 de 06)
  const tech = movements.find((e) => /tienda tech/i.test(e.descripcion));
  assert.ok(tech && tech.cuotaActual === 2 && tech.cantidadCuotas === 6);

  // Impuestos y Cr.rg 5617
  const taxes = parsed.entries.filter((e) => e.entryKind === "TAX_FEE");
  const taxCredits = parsed.entries.filter((e) => e.entryKind === "TAX_CREDIT");
  const netTaxes =
    taxes.reduce((acc, e) => acc + e.monto, 0) -
    taxCredits.reduce((acc, e) => acc + e.monto, 0);
  assert.ok(
    Math.abs(netTaxes - 12595) < 0.05,
    `Santander net taxes expected ~12595, got ${netTaxes}`
  );

  const reconciled = reconcileParsedPdfEntries({
    parsed,
    workspaceId: wsPersonal.id,
    targetPeriod: "2026-11",
    existingTransactions: demo.transactions,
    existingInstallments: demo.installments,
    existingPlans: demo.installmentPlans,
    rules: demo.keywordRules,
    currentFxRate: 1185,
  });

  assert.ok(reconciled.some((l) => l.status === "NEW"));
  assert.ok(reconciled.some((l) => l.status === "TAX_FEE" && l.tipo === "INGRESO"));
});

test("Parser PDF Tarjeta Mercado Pago ignora composición anterior y extrae consumos e impuestos exactos", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const syntheticMpCardText = `Este es tu resumen de noviembre
¡Hola, Alex!
Tarjeta de crédito
Fecha de cierre
5 de noviembre
Fecha de vencimiento
10 de noviembre
Total a pagar$ 183.400,00
Composición del saldo del periodo anterior
05/octConsumo anterior ignorado111111$ 99.999,00
Consumos
16/julTienda Electro4 de 6633126$ 120.000,00
12/octFarmacia Central1 de 2633127$ 60.000,00
Impuestos e intereses
05/novImpuesto al sello Buenos Aires$ 3.400,00
INFORMACIÓN ADICIONAL`;

  const parsed = parsePdfStatementText(syntheticMpCardText, "2026-11");

  assert.equal(parsed.format, "MP_CREDIT_CARD");
  assert.equal(parsed.closingDate, "2026-11-05");
  assert.equal(parsed.dueDate, "2026-11-10");

  const movements = parsed.entries.filter((e) => e.entryKind === "MOVEMENT");
  const taxes = parsed.entries.filter((e) => e.entryKind === "TAX_FEE");

  const movSum = movements.reduce((acc, e) => acc + e.monto, 0);
  const taxSum = taxes.reduce((acc, e) => acc + e.monto, 0);

  assert.ok(
    Math.abs(movSum - 180000) < 0.05,
    `MP Card movements expected ~180000, got ${movSum}`
  );
  assert.ok(
    Math.abs(taxSum - 3400) < 0.05,
    `MP Card taxes expected ~3400, got ${taxSum}`
  );
  assert.ok(
    movements.some((e) => e.cuotaActual === 4 && e.cantidadCuotas === 6),
    "Debe detectar cuotas X de Y en resumen MP"
  );

  const reconciled = reconcileParsedPdfEntries({
    parsed,
    workspaceId: wsPersonal.id,
    targetPeriod: "2026-11",
    existingTransactions: demo.transactions,
    existingInstallments: demo.installments,
    existingPlans: demo.installmentPlans,
    rules: demo.keywordRules,
    currentFxRate: 1185,
  });
  assert.ok(reconciled.some((l) => l.status === "NEW"));
  assert.ok(reconciled.some((l) => l.status === "TAX_FEE"));
});

test("Parser PDF Movimientos Mercado Pago evita autotransferencias/pagos de tarjeta y consolida rendimientos y peajes", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const syntheticMpAccountText = `RESUMEN DE CUENTA EN PESOS
ALEX GOMEZ
Del 01 al 31 de octubre de 2026
DETALLE DE MOVIMIENTOS
02-10-2026
Transferencia recibida ALEX GOMEZ
12345678901$ 450.000,00$ 450.000,00
03-10-2026
Rendimientos
12345678902$ 1.250,50$ 451.250,50
04-10-2026
Rendimientos
12345678903$ 1.310,25$ 452.560,75
05-10-2026
Pago de peaje Autopista Sur
12345678904$ -2.400,00$ 450.160,75
06-10-2026
Pago de peaje Autopista Sur
12345678905$ -2.400,00$ 447.760,75
07-10-2026
Pago automático Tarjeta de crédito
12345678906$ -180.000,00$ 267.760,75
08-10-2026
Pago con QR Almacen Barrio
12345678907$ -18.500,00$ 249.260,75`;

  const parsed = parsePdfStatementText(syntheticMpAccountText, "2026-10");

  assert.equal(parsed.format, "MP_ACCOUNT");
  const selfTransfers = parsed.entries.filter((e) => e.entryKind === "SELF_TRANSFER");
  const cardPayments = parsed.entries.filter((e) => e.entryKind === "CARD_PAYMENT");
  const yields = parsed.entries.filter((e) => e.entryKind === "YIELD");
  const tolls = parsed.entries.filter((e) => e.entryKind === "TOLL");
  const movements = parsed.entries.filter((e) => e.entryKind === "MOVEMENT");

  assert.equal(selfTransfers.length, 1);
  assert.equal(cardPayments.length, 1);
  assert.equal(yields.length, 2);
  assert.equal(tolls.length, 2);
  assert.equal(movements.length, 1);

  const reconciled = reconcileParsedPdfEntries({
    parsed,
    workspaceId: wsPersonal.id,
    targetPeriod: parsed.statementPeriod ?? "2026-10",
    existingTransactions: demo.transactions,
    existingInstallments: demo.installments,
    existingPlans: demo.installmentPlans,
    rules: demo.keywordRules,
    currentFxRate: 1185,
    consolidateYields: true,
    consolidateTolls: true,
  });

  assert.ok(reconciled.some((l) => l.status === "SELF_TRANSFER"));
  assert.ok(reconciled.some((l) => l.status === "CARD_PAYMENT"));

  const consolidatedYield = reconciled.filter(
    (l) => l.status === "NEW" && /Rendimientos Mercado Pago/i.test(l.descripcion)
  );
  assert.equal(consolidatedYield.length, 1);
  assert.equal(consolidatedYield[0].tipo, "INGRESO");
  assert.ok(Math.abs(consolidatedYield[0].monto - 2560.75) < 0.01);

  const consolidatedToll = reconciled.filter(
    (l) => l.status === "NEW" && /Peajes Autopistas/i.test(l.descripcion)
  );
  assert.equal(consolidatedToll.length, 1);
  assert.equal(consolidatedToll[0].tipo, "EGRESO");
  assert.equal(consolidatedToll[0].monto, 4800);
});

test("Motor de Ahorros y Objetivos calcula patrimonio, libre sin asignar y métricas de metas", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();

  const summary = calculateWorkspaceSavingsSummary({
    workspace: wsPersonal,
    transactions: demo.transactions,
    goals: demo.savingsGoals,
    currentFxRate: 1185,
    currentPeriod: curPeriod,
  });

  assert.equal(summary.ahorroHistoricoUsd, 2500);
  assert.equal(summary.totalAsignadoUsd, 2060);
  assert.equal(summary.libreSinAsignarUsd, 440);
  assert.equal(summary.porcentajeTotalAsignado, 100);

  const jubilacion = summary.goalsWithMetrics.find(
    (m) => m.goal.id === "goal-p-jubilacion"
  )!;
  assert.equal(jubilacion.pctProgreso, null);
  assert.equal(jubilacion.faltante, null);

  const pcNueva = summary.goalsWithMetrics.find(
    (m) => m.goal.id === "goal-p-pc"
  )!;
  assert.equal(pcNueva.pctProgreso, 21);
  assert.equal(pcNueva.faltante, 1580);
  assert.ok((pcNueva.mesesEstimadosRestantes ?? 0) > 0);
});

test("Distribución proporcional reparte exacto en USD y convierte desde ARS mixto", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const personalGoals = demo.savingsGoals.filter(
    (g) => g.workspace_id === wsPersonal.id
  );

  const slicesUsd = calculateProportionalDistribution({
    amount: 440,
    currency: "USD",
    goals: personalGoals,
    fxRate: 1200,
  });

  const byId = new Map(
    slicesUsd.map((s) => [s.goalId, s.deltaInGoalCurrency])
  );
  assert.equal(byId.get("goal-p-jubilacion"), 176);
  assert.equal(byId.get("goal-p-auto"), 132);
  assert.equal(byId.get("goal-p-pc"), 88);
  assert.equal(byId.get("goal-p-viaje"), 44);

  // Ingreso mixto: 1.200.000 ARS a TC 1200 (= USD 1.000) -> 400 / 300 / 200 / 100
  const slicesArsToUsd = calculateProportionalDistribution({
    amount: 1200000,
    currency: "ARS",
    goals: personalGoals,
    fxRate: 1200,
  });
  const byIdMixed = new Map(
    slicesArsToUsd.map((s) => [s.goalId, s.deltaInGoalCurrency])
  );
  assert.equal(byIdMixed.get("goal-p-jubilacion"), 400);
  assert.equal(byIdMixed.get("goal-p-auto"), 300);
  assert.equal(byIdMixed.get("goal-p-pc"), 200);
  assert.equal(byIdMixed.get("goal-p-viaje"), 100);
});

test("Registrar uso de un objetivo (monto_usado) descuenta disponible sin inflar Libre sin asignar", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();

  const updatedGoals = demo.savingsGoals.map((g) =>
    g.id === "goal-p-pc" ? { ...g, monto_asignado: 0, monto_usado: 420 } : g
  );

  const summary = calculateWorkspaceSavingsSummary({
    workspace: wsPersonal,
    transactions: demo.transactions,
    goals: updatedGoals,
    currentFxRate: 1185,
    currentPeriod: curPeriod,
  });

  assert.equal(summary.ahorroHistoricoUsd, 2500);
  assert.equal(summary.totalUsadoUsd, 420);
  assert.equal(summary.patrimonioAhorradoUsd, 2080);
  assert.equal(summary.totalAsignadoUsd, 1640);
  assert.equal(summary.libreSinAsignarUsd, 440);
});

test("Margen disponible descuenta max(ahorroObjetivo, ahorroEjecutado) al ahorrar de más", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const period = "2028-03";
  const baseTx = demo.transactions[0];

  const summary = calculateUnifiedBudget({
    workspace: { ...wsPersonal, pct_ahorro: 20 },
    transactions: [
      {
        ...baseTx,
        id: "tx-t1-ing",
        workspace_id: wsPersonal.id,
        tipo: "INGRESO",
        monto: 1000,
        moneda: "USD",
        fecha: `${period}-01`,
        periodo_presupuestario: period,
      },
      {
        ...baseTx,
        id: "tx-t1-aho",
        workspace_id: wsPersonal.id,
        tipo: "AHORRO",
        monto: 450,
        moneda: "USD",
        fecha: `${period}-02`,
        periodo_presupuestario: period,
      },
      {
        ...baseTx,
        id: "tx-t1-egr",
        workspace_id: wsPersonal.id,
        tipo: "EGRESO",
        monto: 200,
        moneda: "USD",
        es_necesario: true,
        fecha: `${period}-05`,
        periodo_presupuestario: period,
      },
    ],
    plans: [],
    installments: [],
    cards: [],
    period,
    displayCurrency: "USD",
    currentFxRate: 1200,
  });

  assert.equal(summary.ahorroObjetivo, 200);
  assert.equal(summary.ahorroEjecutado, 450);
  assert.equal(summary.ahorroReservadoParaMargen, 450);
  assert.equal(summary.ahorroPendienteObjetivo, 0);
  assert.equal(summary.saldoDisponibleParaGastar, 350);
  assert.equal(summary.saldoSinReservaAhorro, 350);
});

test("Margen disponible protege reserva pendiente cuando ahorroEjecutado < meta", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const period = "2028-04";
  const baseTx = demo.transactions[0];

  const summary = calculateUnifiedBudget({
    workspace: { ...wsPersonal, pct_ahorro: 20 },
    transactions: [
      {
        ...baseTx,
        id: "tx-t2-ing",
        workspace_id: wsPersonal.id,
        tipo: "INGRESO",
        monto: 1000,
        moneda: "USD",
        fecha: `${period}-01`,
        periodo_presupuestario: period,
      },
      {
        ...baseTx,
        id: "tx-t2-egr",
        workspace_id: wsPersonal.id,
        tipo: "EGRESO",
        monto: 300,
        moneda: "USD",
        es_necesario: true,
        fecha: `${period}-05`,
        periodo_presupuestario: period,
      },
    ],
    plans: [],
    installments: [],
    cards: [],
    period,
    displayCurrency: "USD",
    currentFxRate: 1200,
  });

  assert.equal(summary.ahorroObjetivo, 200);
  assert.equal(summary.ahorroEjecutado, 0);
  assert.equal(summary.ahorroReservadoParaMargen, 200);
  assert.equal(summary.ahorroPendienteObjetivo, 200);
  assert.equal(summary.saldoDisponibleParaGastar, 500);
  assert.equal(summary.saldoSinReservaAhorro, 700);
});

test("Sobre-ahorro por encima del ingreso deja margen negativo transparente", () => {
  const demo = buildDemoStateSnapshot();
  const wsPersonal = demo.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const period = "2028-05";
  const baseTx = demo.transactions[0];

  const summary = calculateUnifiedBudget({
    workspace: { ...wsPersonal, pct_ahorro: 20 },
    transactions: [
      {
        ...baseTx,
        id: "tx-t3-ing",
        workspace_id: wsPersonal.id,
        tipo: "INGRESO",
        monto: 1000,
        moneda: "USD",
        fecha: `${period}-01`,
        periodo_presupuestario: period,
      },
      {
        ...baseTx,
        id: "tx-t3-aho",
        workspace_id: wsPersonal.id,
        tipo: "AHORRO",
        monto: 1500,
        moneda: "USD",
        fecha: `${period}-02`,
        periodo_presupuestario: period,
      },
    ],
    plans: [],
    installments: [],
    cards: [],
    period,
    displayCurrency: "USD",
    currentFxRate: 1200,
  });

  assert.equal(summary.saldoDisponibleParaGastar, -500);
  assert.equal(summary.saldoSinReservaAhorro, -500);
});

test("Capa 1A: Parser Excel Santander Últimos consumos (sin cierre) extrae consumos ARS/USD, cuotas, pagos y devoluciones", () => {
  const rows: string[][] = [
    ["Últimos consumos"],
    ["Tarjeta Visa Crédito terminada en 0000"],
    [],
    ["Fecha de cierre", "Fecha de vencimiento"],
    ["26/11/2026", "04/12/2026"],
    ["Consumido hasta el momento", ""],
    ["$350.000,00", "U$S11,59"],
    [],
    ["Pago de tarjeta y devoluciones", "", "", "", "", ""],
    ["Fecha", "Descripción", "Cuotas", "Comprobante", "Monto en pesos", "Monto en dólares"],
    ["11/11/2026", "Su pago en pesos", "", "05127773", "$-500.000,00", ""],
    ["", "Cr.rg 5617 30% m", "", "04138629", "$-5.481,81", ""],
    [],
    ["Tarjeta de Alex Gómez - Visa Crédito terminada en 0000", "", "", "", "", ""],
    ["Fecha", "Descripción", "Cuotas", "Comprobante", "Monto en pesos", "Monto en dólares"],
    ["12/01/2026", "Supermercado Central", "11 de 12", "00004004", "$108.524,91", ""],
    ["16/11/2026", "Tienda Local", "", "00744938", "$29.300,00", ""],
    ["", "Cloud Workspace Intl", "", "00470898", "", "U$S11,59"],
    ["20/11/2026", "Devolucion Comercio", "", "00825161", "$-19.297,00", ""],
    ["Subtotal de Visa Crédito terminada en 0000", "", "", "", "$118.527,91", "U$S11,59"],
  ];

  const parsed = parseSpreadsheetStatement({
    rows,
    sheetName: "Visa 0000",
    fallbackPeriod: "2026-11",
    fileName: "ultimos_consumos.xlsx",
  });

  assert.equal(parsed.format, "SANTANDER_VISA_EXCEL");
  assert.equal(parsed.isPartialStatement, true);
  assert.equal(parsed.closingDate, "2026-11-26");
  assert.equal(parsed.dueDate, "2026-12-04");
  assert.equal(parsed.statementPeriod, "2026-12");

  const cardPayments = parsed.entries.filter((e) => e.entryKind === "CARD_PAYMENT");
  const taxCredits = parsed.entries.filter((e) => e.entryKind === "TAX_CREDIT");
  const movements = parsed.entries.filter((e) => e.entryKind === "MOVEMENT");

  assert.equal(cardPayments.length, 1);
  assert.equal(taxCredits.length, 1);
  assert.equal(taxCredits[0].tipo, "INGRESO");
  assert.equal(movements.length, 4);

  const cuotaItem = movements.find((m) => /supermercado central/i.test(m.descripcion));
  assert.ok(cuotaItem && cuotaItem.cuotaActual === 11 && cuotaItem.cantidadCuotas === 12);

  const usdItem = movements.find((m) => m.moneda === "USD");
  assert.ok(usdItem && usdItem.monto === 11.59 && usdItem.fecha === "2026-11-16");

  const refund = movements.find((m) => /devolucion comercio/i.test(m.descripcion));
  assert.ok(refund && refund.tipo === "INGRESO" && refund.monto === 19297);
});

test("Capa 1A: Parser Excel Santander Último resumen extrae consumos e impuestos de Otros conceptos", () => {
  const rows: string[][] = [
    ["Movimientos del resumen"],
    ["Tarjeta Visa Crédito terminada en 0000"],
    ["Fecha de cierre", "Fecha de vencimiento"],
    ["28/05/2026", "05/06/2026"],
    ["Total a pagar", ""],
    ["$150.000,00", "U$S10,00"],
    ["Tarjeta de Alex Gómez - Visa Crédito terminada en 0000"],
    ["Fecha", "Descripción", "Cuotas", "Comprobante", "Monto en pesos", "Monto en dólares"],
    ["20/05/2026", "Combustible Ruta", "", "403904*", "$87.456,05", ""],
    ["", "Refund Global", "", "", "", "U$S-10,00"],
    ["Total de Visa Crédito terminada en 0000", "", "", "", "$87.456,05", "U$S-10,00"],
    ["Otros conceptos"],
    ["Descripción", "Monto en pesos"],
    ["Impuesto de sellos $", "$29.795,59"],
    ["Iva rg 4240 21%", "$1.459,39"],
    ["Aviso importante: Este archivo no posee validez legal."],
  ];

  const parsed = parseSpreadsheetStatement({
    rows,
    sheetName: "Visa 0000",
    fallbackPeriod: "2026-06",
  });

  assert.equal(parsed.format, "SANTANDER_VISA_EXCEL");
  assert.equal(parsed.isPartialStatement, false);
  const taxes = parsed.entries.filter((e) => e.entryKind === "TAX_FEE");
  assert.equal(taxes.length, 2);
  assert.ok(Math.abs(taxes[0].monto - 29795.59) < 0.01);
  const refund = parsed.entries.find((e) => /refund global/i.test(e.descripcion));
  assert.ok(refund && refund.moneda === "USD" && refund.tipo === "INGRESO");
});

test("Capa 1B: Parser Excel Movimientos Cuenta Santander maneja filas desplazadas, decimales con punto e ignora Saldo", () => {
  const rows: string[][] = [
    ["", "Cuenta", "Cuenta única 000-000000/0"],
    ["", "Moneda", "Pesos"],
    ["", "Fecha", "01/10/2026 - 24/11/2026"],
    ["", "Últimos movimientos"],
    ["", "Fecha", "Sucursal origen", "Descripción", "Referencia", "Caja de Ahorro", "Cuenta Corriente", "Saldo"],
    ["", "16/11/2026", "001 - CENTRO", "Extraccion autoservicio \t Tarj nro. 0001", "00000134", "-42000.00", "", "55.81"],
    ["", "12/11/2026", "001 - CENTRO", "Pago interes por saldo en cuenta \t Del 01/10/26", "000001504", "0.21", "", "55.81"],
    ["", "11/11/2026", "000 - CENTRAL", "Transferencia recibida \t De ALEX GOMEZ / varios", "67789451", "82800.00", "", "82855.81"],
    ["", "11/11/2026", "000 - CENTRAL", "Pago de tarjeta de credito \t ", "000001502", "-1617145.60", "", "55.60"],
    ["", "06/11/2026", "000 - CENTRAL", "Promo modo \t 20% en supermercado", "10320308", "25000.00", "", "475001.20"],
    ["", "", "", "", "", "", "", ""],
  ];

  const parsed = parseSpreadsheetStatement({
    rows,
    sheetName: "UltimosMovimientos",
    fallbackPeriod: "2026-11",
    userFullName: "Alex Gómez",
  });

  assert.equal(parsed.format, "SANTANDER_ACCOUNT_EXCEL");
  assert.equal(parsed.entries.length, 5);
  assert.ok(parsed.entries.some((e) => e.entryKind === "YIELD" && e.monto === 0.21));
  assert.ok(parsed.entries.some((e) => e.entryKind === "SELF_TRANSFER" && e.monto === 82800));
  assert.ok(parsed.entries.some((e) => e.entryKind === "CARD_PAYMENT" && e.monto === 1617145.6));
  const cashW = parsed.entries.find((e) => /extraccion/i.test(e.descripcion));
  assert.ok(cashW && cashW.metodo_pago === "EFECTIVO" && cashW.tipo === "EGRESO");
  const promo = parsed.entries.find((e) => /promo modo/i.test(e.descripcion));
  assert.ok(promo && promo.tipo === "INGRESO" && promo.monto === 25000);
});

test("Capa 2: Parser universal detecta planillas de otros bancos (Débito/Crédito) y permite remapeo manual", () => {
  // Caso A: Otro banco genérico con metadata arriba y columnas Débito / Crédito separadas
  const csvOtroBanco = [
    "Extracto Cuenta Banco Genérico",
    "Titular;Alex Gómez",
    "F. Operación;Concepto;Sucursal;Débito;Crédito;Saldo",
    "05/11/2026;Supermercado Barrio;01;$45.500,00;;154.500,00",
    "07/11/2026;Sueldo Empresa SA;01;;$1.500.000,00;1.654.500,00",
  ].join("\n");

  const rowsA = parseCsvTextToRows(csvOtroBanco);
  const parsedA = parseSpreadsheetStatement({
    rows: rowsA,
    sheetName: "Extracto",
    fallbackPeriod: "2026-11",
  });

  assert.equal(parsedA.format, "GENERIC_SPREADSHEET");
  assert.equal(parsedA.needsColumnMapping, false);
  assert.equal(parsedA.entries.length, 2);
  assert.equal(parsedA.entries[0].tipo, "EGRESO");
  assert.equal(parsedA.entries[0].monto, 45500);
  assert.equal(parsedA.entries[1].tipo, "INGRESO");
  assert.equal(parsedA.entries[1].monto, 1500000);

  // Caso B: Planilla con títulos irreconocibles -> dispara needsColumnMapping y remapea manual
  const rowsB: string[][] = [
    ["ColX", "ColY", "ColZ"],
    ["10/11/2026", "Farmacia 24hs", "18500"],
  ];
  const parsedB = parseSpreadsheetStatement({
    rows: rowsB,
    sheetName: "Raro",
    fallbackPeriod: "2026-11",
  });
  assert.equal(parsedB.needsColumnMapping, true);

  const remapped = parseRowsWithColumnMapping({
    rows: rowsB,
    headerRowIndex: 0,
    sheetName: "Raro",
    fallbackPeriod: "2026-11",
    mapping: {
      dateCol: 0,
      descriptionCol: 1,
      amountCol: 2,
      usdAmountCol: null,
      debitCol: null,
      creditCol: null,
      installmentsCol: null,
      currencyHint: "ARS",
      sourceKind: "CREDIT_CARD",
      invertSign: true,
    },
  });
  assert.equal(remapped.needsColumnMapping, false);
  assert.equal(remapped.entries.length, 1);
  assert.equal(remapped.entries[0].descripcion, "Farmacia 24hs");
  assert.equal(remapped.entries[0].monto, 18500);
  assert.equal(remapped.entries[0].tipo, "EGRESO");
});

test("Estado inicial limpio (buildCleanStateSnapshot) arranca en cero y calcula métricas sin NaN", () => {
  const clean = buildCleanStateSnapshot();
  assert.equal(clean.transactions.length, 0);
  assert.equal(clean.creditCards.length, 0);
  assert.equal(clean.installmentPlans.length, 0);
  assert.equal(clean.installments.length, 0);
  assert.equal(clean.exchangeRates.length, 0);
  assert.equal(clean.savingsGoals.length, 0);
  assert.equal(clean.recurringTemplates.length, 0);
  assert.ok(clean.categories.length > 0);
  assert.ok(clean.workspaces.length === 2);

  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();

  const summary = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: clean.transactions,
    plans: clean.installmentPlans,
    installments: clean.installments,
    cards: clean.creditCards,
    period: curPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1185,
  });
  assert.equal(summary.ingresosTotales, 0);
  assert.equal(summary.egresosTotales, 0);
  assert.equal(summary.saldoDisponibleParaGastar, 0);
  assert.equal(summary.tasaAhorroRealPct, 0);

  const savings = calculateWorkspaceSavingsSummary({
    workspace: wsPersonal,
    transactions: clean.transactions,
    goals: clean.savingsGoals,
    currentFxRate: 1185,
    currentPeriod: curPeriod,
  });
  assert.equal(savings.patrimonioAhorradoUsd, 0);
  assert.equal(savings.libreSinAsignarUsd, 0);

  // Al actualizar fx_rate_snapshot de un sueldo en USD, el ingreso en ARS se recalcula exacto
  const usdSalary = {
    id: "tx-usd-salary",
    workspace_id: wsPersonal.id,
    created_by_user_id: "u1",
    paid_by_user_id: "u1",
    tipo: "INGRESO" as const,
    descripcion: "Sueldo USD",
    monto: 2000,
    moneda: "USD" as const,
    fx_rate_snapshot: 1185,
    es_fijo: true,
    es_necesario: true,
    category_id: null,
    metodo_pago: "TRANSFERENCIA" as const,
    fecha: `${curPeriod}-05`,
    periodo_presupuestario: curPeriod,
    estado: "CONFIRMADO" as const,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
    linked_transaction_id: null,
  };
  const beforeSync = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: [usdSalary],
    plans: [],
    installments: [],
    cards: [],
    period: curPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1480,
  });
  assert.equal(beforeSync.ingresosTotales, 2000 * 1185);

  const afterSync = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: [{ ...usdSalary, fx_rate_snapshot: 1480 }],
    plans: [],
    installments: [],
    cards: [],
    period: curPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1480,
  });
  assert.equal(afterSync.ingresosTotales, 2000 * 1480);
});

test("Cuotas y consumos de tarjeta con es_fijo=true impactan en Fijo de la matriz 2x2", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const curPeriod = getCurrentPeriod();

  const card = {
    id: "card-1",
    workspace_id: wsPersonal.id,
    owner_user_id: "u1",
    nombre: "Visa",
    dia_cierre_habitual: 20,
    dia_vencimiento_habitual: 4,
  };

  const fixedPlan = {
    id: "plan-fixed",
    workspace_id: wsPersonal.id,
    card_id: card.id,
    paid_by_user_id: "u1",
    descripcion: "Internet Fibra",
    monto_total: 40000,
    moneda: "ARS" as const,
    cantidad_cuotas: 1,
    fecha_compra: `${curPeriod}-10`,
    es_fijo: true,
    es_necesario: true,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };

  const variablePlan = {
    id: "plan-var",
    workspace_id: wsPersonal.id,
    card_id: card.id,
    paid_by_user_id: "u1",
    descripcion: "Zapatillas",
    monto_total: 60000,
    moneda: "ARS" as const,
    cantidad_cuotas: 2,
    fecha_compra: `${curPeriod}-11`,
    es_necesario: false,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };

  const insts = [
    {
      id: "i-fixed",
      plan_id: fixedPlan.id,
      numero_cuota: 1,
      monto_cuota: 40000,
      periodo_resumen: curPeriod,
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
    {
      id: "i-var",
      plan_id: variablePlan.id,
      numero_cuota: 1,
      monto_cuota: 30000,
      periodo_resumen: curPeriod,
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
  ];

  const summary = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: [],
    plans: [fixedPlan, variablePlan],
    installments: insts,
    cards: [card],
    period: curPeriod,
    displayCurrency: "ARS",
    currentFxRate: 1480,
  });

  assert.equal(summary.matrix2x2.fijoNecesario, 40000);
  assert.equal(summary.matrix2x2.variableNecesario, 0);
  assert.equal(summary.matrix2x2.variableEvitable, 30000);
  const fixedItem = summary.gastosDelMes.find((g) => g.id === "i-fixed");
  const varItem = summary.gastosDelMes.find((g) => g.id === "i-var");
  assert.equal(fixedItem?.es_fijo, true);
  assert.equal(varItem?.es_fijo, false);
});

test("Conciliador evita falsos positivos por monto similar y garantiza idempotencia al re-importar", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const targetPeriod = "2026-11";

  // 1. Caso real reportado: comercios y montos cercanos NO deben cruzarse con otros comercios distintos
  const existingTxs = [
    {
      id: "tx-lorien",
      workspace_id: wsPersonal.id,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Lorien bakehouse",
      monto: 41000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1480,
      es_fijo: false,
      es_necesario: false,
      category_id: null,
      metodo_pago: "CREDITO" as const,
      fecha: "2026-11-25",
      periodo_presupuestario: targetPeriod,
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
  ];
  const existingPlans = [
    {
      id: "plan-jbl",
      workspace_id: wsPersonal.id,
      card_id: "card-visa",
      paid_by_user_id: "u1",
      descripcion: "JBL",
      monto_total: 327000,
      moneda: "ARS" as const,
      cantidad_cuotas: 3,
      fecha_compra: "2026-10-27",
      es_necesario: false,
      category_id: null,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
    },
  ];
  const existingInsts = [
    {
      id: "inst-jbl-2",
      plan_id: "plan-jbl",
      numero_cuota: 2,
      monto_cuota: 109000,
      periodo_resumen: targetPeriod,
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
  ];

  const baseParsedFields = {
    accountHolder: null,
    statementPeriod: targetPeriod,
    closingDate: null,
    dueDate: null,
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
  };

  const unrelatedParsed = {
    ...baseParsedFields,
    format: "SANTANDER_VISA_EXCEL" as const,
    formatLabel: "Santander Últimos consumos",
    entries: [
      {
        fecha: "2026-11-20",
        descripcion: "Cetrogar sa",
        monto: 41668,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
      {
        fecha: "2026-11-26",
        descripcion: "Www.carrefour.com.ar",
        monto: 108525,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
    ],
  };

  const noFalsePositives = reconcileParsedPdfEntries({
    parsed: unrelatedParsed,
    workspaceId: wsPersonal.id,
    targetPeriod,
    existingTransactions: existingTxs,
    existingInstallments: existingInsts,
    existingPlans,
    rules: clean.keywordRules,
    currentFxRate: 1480,
  });

  assert.equal(noFalsePositives[0].status, "NEW");
  assert.equal(noFalsePositives[1].status, "NEW");

  // 2. Idempotencia 100%: volver a subir exactamente el mismo resumen con montos cercanos, 1 pago, cuotas y USD
  const fullParsed = {
    ...baseParsedFields,
    format: "SANTANDER_VISA_EXCEL" as const,
    formatLabel: "Santander Últimos consumos",
    entries: [
      {
        fecha: "2026-11-20",
        descripcion: "Cetrogar sa",
        monto: 41668,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
      {
        fecha: "2026-11-25",
        descripcion: "Lorien bakehouse",
        monto: 41000,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
      {
        fecha: "2026-10-27",
        descripcion: "JBL",
        monto: 109000,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
        cuotaActual: 2,
        cantidadCuotas: 3,
      },
      {
        fecha: "2026-11-26",
        descripcion: "Www.carrefour.com.ar",
        monto: 108525,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
      {
        fecha: "2026-11-19",
        descripcion: "OPENAI *CHATGPT SUBSCR",
        monto: 20,
        moneda: "USD" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
    ],
  };

  const storedTxs = [
    ...existingTxs,
    {
      ...existingTxs[0],
      id: "tx-cetrogar",
      descripcion: "Cetrogar sa",
      monto: 41668,
      fecha: "2026-11-20",
    },
    {
      ...existingTxs[0],
      id: "tx-carrefour",
      descripcion: "Www.carrefour.com.ar",
      monto: 108525,
      fecha: "2026-11-26",
    },
    {
      ...existingTxs[0],
      id: "tx-openai",
      descripcion: "OPENAI *CHATGPT SUBSCR",
      monto: 20,
      moneda: "USD" as const,
      fecha: "2026-11-19",
    },
  ];

  const reimported = reconcileParsedPdfEntries({
    parsed: fullParsed,
    workspaceId: wsPersonal.id,
    targetPeriod,
    existingTransactions: storedTxs,
    existingInstallments: existingInsts,
    existingPlans,
    rules: clean.keywordRules,
    currentFxRate: 1480,
  });

  assert.equal(reimported.length, 5);
  assert.ok(reimported.every((line) => line.status === "MATCHED"));
  assert.equal(reimported[0].matchedTransactionId, "tx-cetrogar");
  assert.equal(reimported[1].matchedTransactionId, "tx-lorien");
  assert.equal(reimported[2].matchedTransactionId, "inst-jbl-2");
  assert.equal(reimported[3].matchedTransactionId, "tx-carrefour");
  assert.equal(reimported[4].matchedTransactionId, "tx-openai");
});

test("Cuota proyectada desde mes previo (10/12 -> 11/12) matchea en el período actual y en período adyacente ±1 mes", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;

  const plan = {
    id: "plan-super",
    workspace_id: wsPersonal.id,
    card_id: "card-visa",
    paid_by_user_id: "u1",
    descripcion: "Supermercado Online",
    monto_total: 1200000,
    moneda: "ARS" as const,
    cantidad_cuotas: 12,
    fecha_compra: "2026-01-12",
    es_necesario: false,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };

  // Cargado en octubre (cuota 10/12), genera automáticamente 10/12 (oct), 11/12 (nov) y 12/12 (dic)
  const insts = generateInstallments(plan, "2026-01");

  const nextMonthParsed = {
    accountHolder: null,
    statementPeriod: "2026-12",
    closingDate: "2026-11-26",
    dueDate: "2026-12-04",
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
    format: "SANTANDER_VISA_EXCEL" as const,
    formatLabel: "Santander Últimos consumos",
    entries: [
      {
        fecha: "2026-01-12",
        descripcion: "Supermercado Online",
        monto: 100000,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
        cuotaActual: 11,
        cantidadCuotas: 12,
      },
      {
        fecha: "2026-11-05",
        descripcion: "Compra Nueva Cuotas",
        monto: 50000,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
        cuotaActual: 1,
        cantidadCuotas: 3,
      },
    ],
  };

  // 1. Conciliado en noviembre (2026-11): matchea exacto contra cuota 11/12 proyectada en nov
  const recNov = reconcileParsedPdfEntries({
    parsed: nextMonthParsed,
    workspaceId: wsPersonal.id,
    targetPeriod: "2026-11",
    existingTransactions: [],
    existingInstallments: insts,
    existingPlans: [plan],
    rules: clean.keywordRules,
    currentFxRate: 1480,
  });
  assert.equal(recNov[0].status, "MATCHED");
  assert.equal(recNov[0].matchedTransactionId, "plan-super-cuota-11");
  assert.equal(recNov[1].status, "NEW");

  // 2. Conciliado incluso en diciembre (2026-12, por fecha de vencimiento): la red ±1 mes detecta 11/12 sin duplicar
  const recDec = reconcileParsedPdfEntries({
    parsed: nextMonthParsed,
    workspaceId: wsPersonal.id,
    targetPeriod: "2026-12",
    existingTransactions: [],
    existingInstallments: insts,
    existingPlans: [plan],
    rules: clean.keywordRules,
    currentFxRate: 1480,
  });
  assert.equal(recDec[0].status, "MATCHED");
  assert.equal(recDec[0].matchedTransactionId, "plan-super-cuota-11");
  assert.match(recDec[0].matchedDescripcion ?? "", /ya en Nov 26/i);
  assert.equal(recDec[1].status, "NEW");
});

test("Plata que se libera por fin de cuotas calcula mes de liberación exacto, acumulado y excluye 1 pago", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const wsShared = clean.workspaces.find((w) => w.tipo === "SHARED")!;

  const visa = {
    id: "card-visa",
    workspace_id: wsPersonal.id,
    owner_user_id: "u1",
    nombre: "Visa Santander",
    dia_cierre_habitual: 26,
    dia_vencimiento_habitual: 4,
  };

  // Plan 1: 12 cuotas, última en 2026-12 -> se libera en 2027-01 ($100.000/mes)
  const plan1 = {
    id: "plan-carrefour",
    workspace_id: wsPersonal.id,
    card_id: visa.id,
    paid_by_user_id: "u1",
    descripcion: "Carrefour Electro",
    monto_total: 1200000,
    moneda: "ARS" as const,
    cantidad_cuotas: 12,
    fecha_compra: "2026-01-10",
    es_necesario: true,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const insts1 = generateInstallments(plan1, "2026-01");

  // Plan 2: 3 cuotas en USD ($50/mes = $75.000 ARS @ 1500), última en 2027-02 -> se libera en 2027-03
  const plan2 = {
    id: "plan-usd-cuotas",
    workspace_id: wsPersonal.id,
    card_id: visa.id,
    paid_by_user_id: "u1",
    descripcion: "Pasajes USD",
    monto_total: 150,
    moneda: "USD" as const,
    cantidad_cuotas: 3,
    fecha_compra: "2026-12-05",
    es_necesario: false,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const insts2 = generateInstallments(plan2, "2026-12");

  // Plan 3: 1 pago en 2026-12 -> NO debe incluirse en liberación de cuotas
  const planSingle = {
    id: "plan-single",
    workspace_id: wsPersonal.id,
    card_id: visa.id,
    paid_by_user_id: "u1",
    descripcion: "Supermercado 1 pago",
    monto_total: 90000,
    moneda: "ARS" as const,
    cantidad_cuotas: 1,
    fecha_compra: "2026-12-02",
    es_necesario: true,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const instsSingle = generateInstallments(planSingle, "2026-12");

  // Plan 4: ya finalizado en 2026-10 (< startPeriod 2026-12) -> NO debe incluirse
  const planOld = {
    id: "plan-old",
    workspace_id: wsPersonal.id,
    card_id: visa.id,
    paid_by_user_id: "u1",
    descripcion: "Compra vieja",
    monto_total: 40000,
    moneda: "ARS" as const,
    cantidad_cuotas: 2,
    fecha_compra: "2026-09-02",
    es_necesario: false,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const instsOld = generateInstallments(planOld, "2026-09");

  // Plan 5: otro workspace -> NO debe incluirse
  const planOtherWs = {
    ...plan1,
    id: "plan-other-ws",
    workspace_id: wsShared.id,
  };
  const instsOther = generateInstallments(planOtherWs, "2026-01");

  const releases = getFutureInstallmentReleases({
    plans: [plan1, plan2, planSingle, planOld, planOtherWs],
    installments: [...insts1, ...insts2, ...instsSingle, ...instsOld, ...instsOther],
    cards: [visa],
    workspaceId: wsPersonal.id,
    startPeriod: "2026-12",
    monthsCount: 12,
    currentFxRate: 1500,
  });

  assert.equal(releases.length, 12);
  assert.equal(releases[0].periodo, "2027-01");
  assert.equal(releases[0].liberadoMesArs, 100000);
  assert.equal(releases[0].liberadoAcumuladoArs, 100000);
  assert.equal(releases[0].planesFinalizados.length, 1);
  assert.equal(releases[0].planesFinalizados[0].descripcion, "Carrefour Electro");

  // Febrero 2027 sin vencimientos nuevos, mantiene acumulado
  assert.equal(releases[1].periodo, "2027-02");
  assert.equal(releases[1].liberadoMesArs, 0);
  assert.equal(releases[1].liberadoAcumuladoArs, 100000);
  assert.equal(releases[1].planesFinalizados.length, 0);

  // Marzo 2027 libera las cuotas en USD ($50 * 1500 = $75.000 ARS)
  assert.equal(releases[2].periodo, "2027-03");
  assert.equal(releases[2].liberadoMesArs, 75000);
  assert.equal(releases[2].liberadoAcumuladoArs, 175000);
  assert.equal(releases[2].liberadoMesUsd, 50);
  assert.equal(releases[2].planesFinalizados[0].descripcion, "Pasajes USD");
});

test("Migración localStorage -> nube valida respaldos, resume movimientos y normaliza categorías", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  clean.transactions.push({
    id: "tx-local-1",
    workspace_id: wsPersonal.id,
    created_by_user_id: "u1",
    paid_by_user_id: "u1",
    tipo: "INGRESO",
    descripcion: "Sueldo local",
    monto: 1500,
    moneda: "USD",
    fx_rate_snapshot: 1500,
    es_fijo: true,
    es_necesario: true,
    category_id: "cat-sueldo",
    metodo_pago: "TRANSFERENCIA",
    fecha: "2026-11-01",
    periodo_presupuestario: "2026-11",
    estado: "CONFIRMADO",
    origen_fondos: null,
    modo_reintegro: "NO_APLICA",
    estado_reintegro: "NO_APLICA",
    linked_transaction_id: null,
  });

  const parsed = parseAndValidateLocalBackup(JSON.stringify(clean));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.summary.hasAnyData, true);
    assert.equal(parsed.summary.personalTransactions, 1);
    assert.equal(parsed.summary.hasSharedData, false);
  }

  const invalid = parseAndValidateLocalBackup("{not valid json");
  assert.equal(invalid.ok, false);

  assert.equal(
    normalizeCategoryNameKey("  Supermercado  y  Almacén "),
    "supermercado y almacen"
  );
});


test("Helpers MFA 2FA normalizan SVG QR con #, sanitizan código TOTP y evalúan AAL2", () => {
  const rawQr = 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#000"/></svg>';
  const normalized = normalizeTotpQrDataUri(rawQr);
  assert.equal(normalized.startsWith("data:image/svg+xml;utf-8,%3Csvg"), true);
  assert.equal(normalized.includes("#"), false);

  assert.equal(sanitizeTotpCode("12a-34 5678"), "123456");

  assert.equal(
    isMfaChallengeRequired({ currentLevel: "aal1", nextLevel: "aal2", hasVerifiedFactor: true }),
    true
  );
  assert.equal(
    isMfaChallengeRequired({ currentLevel: "aal2", nextLevel: "aal2", hasVerifiedFactor: true }),
    false
  );
  assert.equal(
    isMfaChallengeRequired({ currentLevel: "aal1", nextLevel: "aal1", hasVerifiedFactor: false }),
    false
  );
  assert.equal(
    isMfaChallengeRequired({ currentLevel: "aal1", nextLevel: "aal1", hasVerifiedFactor: true }),
    true
  );

  assert.match(translateMfaError("Invalid TOTP code entered"), /Código incorrecto/i);
});

test("Conciliador detecta impuestos ya cargados (tarjeta sumada, duplicado previo, subconjunto y cuenta sin tarjeta) y sanea categoría INGRESO", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const targetPeriod = "2026-12";
  const cardId = "card-visa-santander";

  const parsedTaxes = {
    accountHolder: null,
    statementPeriod: targetPeriod,
    closingDate: "2026-11-26",
    dueDate: "2026-12-04",
    nextClosingDate: null,
    nextDueDate: null,
    declaredTotalArs: null,
    declaredTotalUsd: null,
    format: "SANTANDER_VISA_EXCEL" as const,
    formatLabel: "Santander Último resumen",
    entries: [
      {
        fecha: "2026-11-26",
        descripcion: "Impuesto de sellos $",
        monto: 29795.59,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "TAX_FEE" as const,
      },
      {
        fecha: "2026-11-26",
        descripcion: "Iva rg 4240 21%",
        monto: 1459.39,
        moneda: "ARS" as const,
        tipo: "EGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "TAX_FEE" as const,
      },
      {
        fecha: "2026-11-26",
        descripcion: "Cr.rg 5617 30% m",
        monto: 5481.81,
        moneda: "ARS" as const,
        tipo: "INGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "TAX_CREDIT" as const,
      },
      {
        fecha: "2026-11-25",
        descripcion: "Reintegro promo",
        monto: 5000,
        moneda: "ARS" as const,
        tipo: "INGRESO" as const,
        metodo_pago: "CREDITO" as const,
        entryKind: "MOVEMENT" as const,
      },
    ],
  };

  // Net = 29795.59 + 1459.39 - 5481.81 = 25773.17 -> round = 25773
  const exactMatch = reconcileParsedPdfEntries({
    parsed: parsedTaxes,
    workspaceId: wsPersonal.id,
    targetPeriod,
    cardId,
    existingTransactions: [],
    existingInstallments: [],
    existingPlans: [],
    existingCardStatementOverrides: [
      {
        id: "ov-1",
        workspace_id: wsPersonal.id,
        card_id: cardId,
        periodo: targetPeriod,
        fecha_cierre_real: "2026-11-26",
        fecha_vencimiento_real: "2026-12-04",
        impuestos_resumen_ars: 25773,
      },
    ],
    categories: [
      {
        id: "00000000-0000-4000-8000-000000000001",
        workspace_id: wsPersonal.id,
        nombre: "Supermercado",
        icono: "cart",
        color: "#10b981",
        es_fijo_default: false,
        es_necesario_default: true,
      },
    ],
    rules: [],
    currentFxRate: 1480,
  });

  const exactTaxLines = exactMatch.filter((l) => l.status === "TAX_FEE");
  assert.equal(exactTaxLines.length, 3);
  assert.ok(exactTaxLines.every((t) => t.includeTaxInCardOverride === false));
  assert.ok(exactTaxLines.every((t) => t.taxAlreadyImputed === true));

  // Categoría INGRESO no debe emitir literal "cat-sueldo" si los IDs son UUIDs reales
  const ingresoLine = exactMatch.find((l) => l.descripcion === "Reintegro promo");
  assert.equal(ingresoLine?.category_id, null);

  // Caso duplicado previo (existing > net del resumen) -> también todos destildados
  const overLoaded = reconcileParsedPdfEntries({
    parsed: parsedTaxes,
    workspaceId: wsPersonal.id,
    targetPeriod,
    cardId,
    existingTransactions: [],
    existingCardStatementOverrides: [
      {
        id: "ov-1",
        workspace_id: wsPersonal.id,
        card_id: cardId,
        periodo: targetPeriod,
        fecha_cierre_real: null,
        fecha_vencimiento_real: null,
        impuestos_resumen_ars: 51546,
      },
    ],
    rules: [],
    currentFxRate: 1480,
  });
  const overTaxLines = overLoaded.filter((l) => l.status === "TAX_FEE");
  assert.ok(overTaxLines.every((t) => !t.includeTaxInCardOverride && t.taxAlreadyImputed));

  // Match parcial por subconjunto: ya cargado IVA 1459, resumen tiene Sellos 29795.59 + IVA 1459.39
  const twoTaxParsed = {
    ...parsedTaxes,
    entries: parsedTaxes.entries.slice(0, 2),
  };
  const subsetMatch = reconcileParsedPdfEntries({
    parsed: twoTaxParsed,
    workspaceId: wsPersonal.id,
    targetPeriod,
    cardId,
    existingTransactions: [],
    existingCardStatementOverrides: [
      {
        id: "ov-2",
        workspace_id: wsPersonal.id,
        card_id: cardId,
        periodo: targetPeriod,
        fecha_cierre_real: null,
        fecha_vencimiento_real: null,
        impuestos_resumen_ars: 1459,
      },
    ],
    rules: [],
    currentFxRate: 1480,
  });
  assert.equal(subsetMatch[0].includeTaxInCardOverride, true);
  assert.equal(subsetMatch[0].taxAlreadyImputed, false);
  assert.equal(subsetMatch[1].includeTaxInCardOverride, false);
  assert.equal(subsetMatch[1].taxAlreadyImputed, true);

  // Cambiar cardId con reconcileTaxLines preserva category_id editada por el usuario en NEW
  const manualEditedLines = parseAndReconcileStatement({
    rawText: "05/12/2026;Farmacity;$32.400\n15/12/2026;Impuesto de Sellos;$6.850",
    workspaceId: wsPersonal.id,
    targetPeriod,
    cardId: null,
    defaultPaymentMethod: "CREDITO",
    existingTransactions: [],
    rules: [],
    currentFxRate: 1480,
  }).map((l) =>
    l.status === "NEW" ? { ...l, category_id: "00000000-0000-4000-8000-000000000099" } : l
  );

  const switchedToCardWithTax = reconcileTaxLines({
    lines: manualEditedLines,
    workspaceId: wsPersonal.id,
    targetPeriod,
    cardId,
    existingCardStatementOverrides: [
      {
        id: "ov-3",
        workspace_id: wsPersonal.id,
        card_id: cardId,
        periodo: targetPeriod,
        fecha_cierre_real: null,
        fecha_vencimiento_real: null,
        impuestos_resumen_ars: 6850,
      },
    ],
    existingTransactions: [],
    currentFxRate: 1480,
  });
  assert.equal(
    switchedToCardWithTax.find((l) => l.status === "NEW")?.category_id,
    "00000000-0000-4000-8000-000000000099"
  );
  assert.equal(
    switchedToCardWithTax.find((l) => l.status === "TAX_FEE")?.includeTaxInCardOverride,
    false
  );
  assert.equal(
    switchedToCardWithTax.find((l) => l.status === "TAX_FEE")?.taxAlreadyImputed,
    true
  );

  // Sin tarjeta (cuenta bancaria / sueltos): matchea TAX_FEE contra existingTransactions
  const bankTaxReconcile = parseAndReconcileStatement({
    rawText: "15/12/2026;Impuesto de Sellos;$6.850",
    workspaceId: wsPersonal.id,
    targetPeriod,
    cardId: null,
    defaultPaymentMethod: "TRANSFERENCIA",
    existingTransactions: [
      {
        id: "tx-tax-1",
        workspace_id: wsPersonal.id,
        created_by_user_id: "u1",
        paid_by_user_id: "u1",
        tipo: "EGRESO",
        descripcion: "Impuesto de Sellos",
        monto: 6850,
        moneda: "ARS",
        fx_rate_snapshot: 1480,
        es_fijo: true,
        es_necesario: true,
        category_id: null,
        metodo_pago: "TRANSFERENCIA",
        fecha: "2026-12-15",
        periodo_presupuestario: targetPeriod,
        estado: "CONFIRMADO",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: null,
      },
    ],
    rules: [],
    currentFxRate: 1480,
  });
  assert.equal(bankTaxReconcile[0].status, "TAX_FEE");
  assert.equal(bankTaxReconcile[0].includeTaxInCardOverride, false);
  assert.equal(bankTaxReconcile[0].taxAlreadyImputed, true);
  assert.equal(bankTaxReconcile[0].matchedTransactionId, "tx-tax-1");
});

test("Movimientos ordena por monto real ARS/USD, agrupa cuotas arriba y filtra Solo Cuotas", () => {
  const clean = buildCleanStateSnapshot();
  const wsId = clean.workspaces[0].id;

  const baseTx = {
    workspace_id: wsId,
    created_by_user_id: "u1",
    paid_by_user_id: "u1",
    tipo: "EGRESO" as const,
    es_fijo: false,
    es_necesario: false,
    category_id: null,
    metodo_pago: "TRANSFERENCIA" as const,
    periodo_presupuestario: "2026-12",
    estado: "CONFIRMADO" as const,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
    linked_transaction_id: null,
  };

  const rows: UnifiedMovementRow[] = [
    {
      kind: "TRANSACTION",
      id: "tx-100-ars",
      sortDate: "2026-12-01",
      tx: {
        ...baseTx,
        id: "tx-100-ars",
        descripcion: "Caramelos 100 ARS",
        monto: 100,
        moneda: "ARS",
        fx_rate_snapshot: 1500,
        fecha: "2026-12-01",
      },
    },
    {
      kind: "TRANSACTION",
      id: "tx-50-usd",
      sortDate: "2026-12-03",
      tx: {
        ...baseTx,
        id: "tx-50-usd",
        descripcion: "Software 50 USD",
        monto: 50,
        moneda: "USD",
        fx_rate_snapshot: 1500, // 75.000 ARS
        fecha: "2026-12-03",
      },
    },
    {
      kind: "TRANSACTION",
      id: "tx-20k-ars",
      sortDate: "2026-12-05",
      tx: {
        ...baseTx,
        id: "tx-20k-ars",
        descripcion: "Cena 20.000 ARS",
        monto: 20000,
        moneda: "ARS",
        fx_rate_snapshot: 1500,
        fecha: "2026-12-05",
      },
    },
    {
      kind: "INSTALLMENT",
      id: "inst-30-usd",
      sortDate: "2026-12-02",
      cardName: "Visa",
      inst: {
        id: "i-30-usd",
        plan_id: "p-30-usd",
        numero_cuota: 2,
        monto_cuota: 30, // 45.000 ARS usando currentFxRate 1500
        periodo_resumen: "2026-12",
        estado: "PENDIENTE",
        fx_rate_snapshot: null,
        paid_at: null,
      },
      plan: {
        id: "p-30-usd",
        workspace_id: wsId,
        card_id: "c1",
        paid_by_user_id: "u1",
        descripcion: "Cuota Curso 30 USD",
        monto_total: 90,
        moneda: "USD",
        cantidad_cuotas: 3,
        fecha_compra: "2026-12-02",
        es_fijo: true,
        es_necesario: true,
        category_id: null,
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      },
    },
    {
      kind: "INSTALLMENT",
      id: "inst-1-pago",
      sortDate: "2026-12-06",
      cardName: "Visa",
      inst: {
        id: "i-1-pago",
        plan_id: "p-1-pago",
        numero_cuota: 1,
        monto_cuota: 5000,
        periodo_resumen: "2026-12",
        estado: "PENDIENTE",
        fx_rate_snapshot: null,
        paid_at: null,
      },
      plan: {
        id: "p-1-pago",
        workspace_id: wsId,
        card_id: "c1",
        paid_by_user_id: "u1",
        descripcion: "Farmacia 1 pago",
        monto_total: 5000,
        moneda: "ARS",
        cantidad_cuotas: 1,
        fecha_compra: "2026-12-06",
        es_fijo: false,
        es_necesario: true,
        category_id: null,
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      },
    },
    {
      kind: "CARD_TAX",
      id: "tax-10k",
      sortDate: "2026-12-04",
      cardName: "Visa",
      ov: {
        id: "ov-tax",
        workspace_id: wsId,
        card_id: "c1",
        periodo: "2026-12",
        fecha_cierre_real: null,
        fecha_vencimiento_real: "2026-12-04",
        impuestos_resumen_ars: 10000,
      },
    },
  ];

  // 1. Mayor monto real ARS: 50 USD (75k) > cuota 30 USD (45k) > 20k ARS > tax 10k ARS > 1 pago 5k > 100 ARS
  const desc = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: "ALL",
    quadrant: "ALL",
    currencyFilter: "ALL",
    sortBy: "AMOUNT_DESC",
    currentFxRate: 1500,
  });
  assert.deepEqual(
    desc.map((r) => r.id),
    ["tx-50-usd", "inst-30-usd", "tx-20k-ars", "tax-10k", "inst-1-pago", "tx-100-ars"]
  );

  // 2. Menor monto real ARS: orden exactamente inverso
  const asc = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: "ALL",
    quadrant: "ALL",
    currencyFilter: "ALL",
    sortBy: "AMOUNT_ASC",
    currentFxRate: 1500,
  });
  assert.deepEqual(
    asc.map((r) => r.id),
    ["tx-100-ars", "inst-1-pago", "tax-10k", "tx-20k-ars", "inst-30-usd", "tx-50-usd"]
  );

  // 3. Solo Cuotas (> 1 cuota): excluye tarjeta 1 pago, txs comunes e impuestos
  const onlyCuotas = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: "CUOTAS",
    quadrant: "ALL",
    currencyFilter: "ALL",
    sortBy: "AMOUNT_DESC",
    currentFxRate: 1500,
  });
  assert.deepEqual(
    onlyCuotas.map((r) => r.id),
    ["inst-30-usd"]
  );

  // 4. Cuotas primero: cuotas (> 1) arriba ordenadas por monto real, resto por fecha descendente
  const instFirst = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: "ALL",
    quadrant: "ALL",
    currencyFilter: "ALL",
    sortBy: "INSTALLMENTS_FIRST",
    currentFxRate: 1500,
  });
  assert.deepEqual(
    instFirst.map((r) => r.id),
    ["inst-30-usd", "inst-1-pago", "tx-20k-ars", "tax-10k", "tx-50-usd", "tx-100-ars"]
  );

  // 5. Orden cronológico ascendente vs descendente
  const dateAsc = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: "ALL",
    quadrant: "ALL",
    currencyFilter: "ALL",
    sortBy: "DATE_ASC",
    currentFxRate: 1500,
  });
  assert.deepEqual(
    dateAsc.map((r) => r.id),
    ["tx-100-ars", "inst-30-usd", "tx-50-usd", "tax-10k", "tx-20k-ars", "inst-1-pago"]
  );
});

test("formatMoney y formatDualMoney muestran U$S en dólares y $ en pesos", () => {
  assert.equal(formatMoney(50, "USD"), "U$S\u00A050.00");
  assert.equal(formatMoney(-50, "USD"), "-U$S\u00A050.00");
  assert.equal(formatMoney(-0, "USD"), "U$S\u00A00.00");
  assert.equal(formatMoney(15000, "USD", true), "U$S\u00A015K");

  const usdDual = formatDualMoney(50, "USD", 1500);
  assert.equal(usdDual.primary, "U$S\u00A050.00");
  assert.ok(!usdDual.secondary.includes("U$S"));
  assert.ok(usdDual.secondary.includes("75.000"));

  const arsDual = formatDualMoney(75000, "ARS", 1500);
  assert.ok(!arsDual.primary.includes("U$S"));
  assert.ok(arsDual.primary.includes("75.000"));
  assert.equal(arsDual.secondary, "≈ U$S\u00A050.00");
});

test("Paridad exacta Inicio vs Análisis: USD constantes, impuestos, fin de período y cuotas fijas", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const period = "2026-12";
  const card = {
    id: "card-visa",
    workspace_id: wsPersonal.id,
    owner_user_id: "u1",
    nombre: "Visa",
    dia_cierre_habitual: 20,
    dia_vencimiento_habitual: 4,
  };

  const txs = [
    {
      id: "tx-ing",
      workspace_id: wsPersonal.id,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "INGRESO" as const,
      descripcion: "Sueldo",
      monto: 2050,
      moneda: "USD" as const,
      fx_rate_snapshot: 1668.4, // distinto al currentFxRate 1656.7
      es_fijo: true,
      es_necesario: true,
      category_id: null,
      metodo_pago: "TRANSFERENCIA" as const,
      fecha: "2026-12-01",
      periodo_presupuestario: period,
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-egr-ars",
      workspace_id: wsPersonal.id,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Alquiler",
      monto: 1656700,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1656.7,
      es_fijo: true,
      es_necesario: true,
      category_id: null,
      metodo_pago: "TRANSFERENCIA" as const,
      fecha: "2026-12-02",
      periodo_presupuestario: period,
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
  ];

  const fixedPlan = {
    id: "plan-fijo-cuotas",
    workspace_id: wsPersonal.id,
    card_id: card.id,
    paid_by_user_id: "u1",
    descripcion: "Seguro Automotor",
    monto_total: 497010, // 3 cuotas de 165.670 ARS = 100 USD c/u @ 1656.7
    moneda: "ARS" as const,
    cantidad_cuotas: 3,
    fecha_compra: "2026-12-01",
    es_fijo: true,
    es_necesario: true,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const insts = generateInstallments(fixedPlan, "2026-12"); // 2026-12, 2027-01, 2027-02

  const overrides = [
    {
      id: "ov-1",
      workspace_id: wsPersonal.id,
      card_id: card.id,
      periodo: period,
      fecha_cierre_real: "2026-11-26",
      fecha_vencimiento_real: "2026-12-04",
      impuestos_resumen_ars: 33134, // 20 USD @ 1656.7
    },
  ];

  const budget = calculateUnifiedBudget({
    workspace: wsPersonal,
    transactions: txs,
    plans: [fixedPlan],
    installments: insts,
    cards: [card],
    period,
    displayCurrency: "ARS",
    currentFxRate: 1656.7,
    statementOverrides: overrides,
  });

  // 1. Ingresos en USD mantiene 2050 exacto aunque currentFxRate haya cambiado
  assert.equal(Number(budget.ingresosTotalesUsd.toFixed(2)), 2050);
  // 2. Egresos en USD: 1000 (tx) + 100 (cuota) + 20 (impuesto) = 1120 exacto
  assert.equal(Number(budget.egresosTotalesUsd.toFixed(2)), 1120);

  // 3. getHistoricalUsdSeries incluye impuestos, corta meses futuros posteriores a endPeriod y coincide al centavo
  const usdSeries = getHistoricalUsdSeries({
    workspaceId: wsPersonal.id,
    transactions: txs,
    plans: [fixedPlan],
    installments: insts,
    statementOverrides: overrides,
    endPeriod: period,
    currentFxRate: 1656.7,
  });
  assert.equal(usdSeries.length, 1);
  assert.equal(usdSeries[0].periodo, period);
  assert.equal(usdSeries[0].ingresosUsd, Number(budget.ingresosTotalesUsd.toFixed(2)));
  assert.equal(usdSeries[0].egresosUsd, Number(budget.egresosTotalesUsd.toFixed(2)));

  // 4. calculateHistoricalAnalytics (USD_CONSTANTE) coincide al centavo y respeta plan.es_fijo en matrix2x2
  const analyticsUsd = calculateHistoricalAnalytics({
    workspace: wsPersonal,
    transactions: txs,
    plans: [fixedPlan],
    installments: insts,
    categories: clean.categories,
    statementOverrides: overrides,
    inflationRates: [],
    startPeriod: period,
    endPeriod: period,
    valuationMode: "USD_CONSTANTE",
    currentFxRate: 1656.7,
  });
  assert.equal(analyticsUsd.totals.ingresos, usdSeries[0].ingresosUsd);
  assert.equal(analyticsUsd.totals.egresos, usdSeries[0].egresosUsd);
  assert.equal(analyticsUsd.quadrantTotals.fijoNecesario, 1120);
  assert.equal(analyticsUsd.quadrantTotals.variableNecesario, 0);
});

test("Análisis desglosa expenseItems ordenados, separa card_tax de general y Movimientos filtra por categoría", () => {
  const clean = buildCleanStateSnapshot();
  const wsPersonal = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const period = "2027-01";
  const superCat = clean.categories.find((c) => /super/i.test(c.nombre))!;
  const card = {
    id: "card-visa",
    workspace_id: wsPersonal.id,
    owner_user_id: "u1",
    nombre: "Visa",
    dia_cierre_habitual: 20,
    dia_vencimiento_habitual: 4,
  };

  const txs = [
    {
      id: "tx-gen-1",
      workspace_id: wsPersonal.id,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Compra General Chica",
      monto: 15000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: false,
      es_necesario: true,
      category_id: null,
      metodo_pago: "DEBITO" as const,
      fecha: "2027-01-05",
      periodo_presupuestario: period,
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-gen-2",
      workspace_id: wsPersonal.id,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Compra General Grande",
      monto: 85000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: false,
      es_necesario: false,
      category_id: null,
      metodo_pago: "TRANSFERENCIA" as const,
      fecha: "2027-01-12",
      periodo_presupuestario: period,
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-super",
      workspace_id: wsPersonal.id,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Supermercado Barrio",
      monto: 40000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: false,
      es_necesario: true,
      category_id: superCat.id,
      metodo_pago: "DEBITO" as const,
      fecha: "2027-01-10",
      periodo_presupuestario: period,
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
  ];

  const plan = {
    id: "plan-super-cuotas",
    workspace_id: wsPersonal.id,
    card_id: card.id,
    paid_by_user_id: "u1",
    descripcion: "Mayorista Cuotas",
    monto_total: 120000,
    moneda: "ARS" as const,
    cantidad_cuotas: 3,
    fecha_compra: "2027-01-03",
    es_fijo: false,
    es_necesario: true,
    category_id: superCat.id,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const insts = generateInstallments(plan, period);

  const overrides = [
    {
      id: "ov-jan",
      workspace_id: wsPersonal.id,
      card_id: card.id,
      periodo: period,
      fecha_cierre_real: null,
      fecha_vencimiento_real: "2027-01-04",
      impuestos_resumen_ars: 12000,
    },
  ];

  const analytics1M = calculateHistoricalAnalytics({
    workspace: wsPersonal,
    transactions: txs,
    plans: [plan],
    installments: insts,
    categories: clean.categories,
    cards: [card],
    statementOverrides: overrides,
    inflationRates: [],
    startPeriod: period,
    endPeriod: period,
    valuationMode: "ARS_NOMINAL",
    currentFxRate: 1500,
  });

  assert.equal(analytics1M.months.length, 1);
  // 5 ítems: 85k (general), 40k (super tx), 40k (super cuota), 15k (general), 12k (card_tax)
  assert.equal(analytics1M.expenseItems.length, 5);
  assert.deepEqual(
    analytics1M.expenseItems.map((i) => i.montoValuado),
    [85000, 40000, 40000, 15000, 12000]
  );

  const generalCat = analytics1M.categoryTotals.find((c) => c.categoryId === "general");
  const cardTaxCat = analytics1M.categoryTotals.find((c) => c.categoryId === "card_tax");
  const superCatTotal = analytics1M.categoryTotals.find((c) => c.categoryId === superCat.id);
  assert.equal(generalCat?.total, 100000);
  assert.equal(cardTaxCat?.total, 12000);
  assert.equal(superCatTotal?.total, 80000);

  const generalItemsSum = analytics1M.expenseItems
    .filter((i) => i.categoryId === "general")
    .reduce((acc, i) => acc + i.montoValuado, 0);
  assert.equal(generalItemsSum, generalCat?.total);

  const varNecSum = analytics1M.expenseItems
    .filter((i) => i.quadrant === "VAR_NECESARIO")
    .reduce((acc, i) => acc + i.montoValuado, 0);
  assert.equal(varNecSum, analytics1M.quadrantTotals.variableNecesario);

  // Filtro por categoría en Movimientos
  const unifiedRows: UnifiedMovementRow[] = [
    ...txs.map((tx) => ({
      kind: "TRANSACTION" as const,
      id: tx.id,
      sortDate: tx.fecha,
      tx,
    })),
    {
      kind: "INSTALLMENT",
      id: `inst-${insts[0].id}`,
      sortDate: plan.fecha_compra,
      inst: insts[0],
      plan,
      cardName: card.nombre,
    },
    {
      kind: "CARD_TAX",
      id: `tax-${overrides[0].id}`,
      sortDate: "2027-01-04",
      ov: overrides[0],
      cardName: card.nombre,
    },
  ];

  const onlyGeneral = filterAndSortMovementRows({
    rows: unifiedRows,
    search: "",
    tipoFilter: "ALL",
    quadrant: "ALL",
    categoryFilter: "GENERAL",
    currencyFilter: "ALL",
    sortBy: "AMOUNT_DESC",
    currentFxRate: 1500,
  });
  assert.deepEqual(
    onlyGeneral.map((r) => r.id),
    ["tx-gen-2", "tx-gen-1"]
  );

  const onlySuper = filterAndSortMovementRows({
    rows: unifiedRows,
    search: "",
    tipoFilter: "ALL",
    quadrant: "ALL",
    categoryFilter: superCat.id,
    currencyFilter: "ALL",
    sortBy: "AMOUNT_DESC",
    currentFxRate: 1500,
  });
  assert.equal(onlySuper.length, 2);
  assert.ok(onlySuper.some((r) => r.id === "tx-super"));
  assert.ok(onlySuper.some((r) => r.id === `inst-${insts[0].id}`));
});

test("Sugerencia de 1° resumen de tarjeta imputa al mes de vencimiento/pago", () => {
  // Cierre 30, vence el 8 (vence al mes siguiente del cierre)
  assert.equal(suggestFirstStatementPeriod("2026-12-01", 30, 8), "2027-01");
  assert.equal(suggestFirstStatementPeriod("2026-12-30", 30, 8), "2027-01");
  assert.equal(suggestFirstStatementPeriod("2026-12-31", 30, 8), "2027-02");

  // Cierre 20, vence el 4 (vence al mes siguiente del cierre)
  assert.equal(suggestFirstStatementPeriod("2026-11-15", 20, 4), "2026-12");
  assert.equal(suggestFirstStatementPeriod("2026-11-20", 20, 4), "2026-12");
  assert.equal(suggestFirstStatementPeriod("2026-11-21", 20, 4), "2027-01");

  // Cierre 5, vence el 15 (vence el mismo mes del cierre)
  assert.equal(suggestFirstStatementPeriod("2026-12-01", 5, 15), "2026-12");
  assert.equal(suggestFirstStatementPeriod("2026-12-06", 5, 15), "2027-01");

  // Días hasta el primer vencimiento (1/12 -> 8/1 = 38 días)
  assert.equal(estimateDaysToFirstDueDate("2026-12-01", 30, 8), 38);
});

test("Formato y parseo de fechas en formato argentino dd/mm/aaaa", () => {
  assert.equal(formatDateDisplay("2026-12-01"), "01/12/2026");
  assert.equal(formatDateDisplay("2026-12-01T14:30:00Z"), "01/12/2026");
  assert.equal(formatDateDisplay(""), "");
  assert.equal(formatDateDisplay(null), "");

  assert.equal(parseDateDisplayToIso("01/12/2026"), "2026-12-01");
  assert.equal(parseDateDisplayToIso("1/12/2026"), "2026-12-01");
  assert.equal(parseDateDisplayToIso("01122026"), "2026-12-01");
  assert.equal(parseDateDisplayToIso("29/02/2028"), "2028-02-29");
  assert.equal(parseDateDisplayToIso("31/02/2026"), null);
  assert.equal(parseDateDisplayToIso("29/02/2026"), null);
  assert.equal(parseDateDisplayToIso(""), null);
});

test("Opción B: proyección Cuotas + Fijos mezcla recurrentes y fijos por categoría sin contaminar con variables ni duplicar", () => {
  const wsId = "ws-opt-b";
  const card = {
    id: "card-1",
    workspace_id: wsId,
    owner_user_id: "u1",
    nombre: "Visa",
    dia_cierre_habitual: 20,
    dia_vencimiento_habitual: 4,
  };

  const categories = [
    { id: "cat-viv", workspace_id: null, nombre: "Vivienda y Servicios", color: "#0284c7", icono: "Home", es_fijo_default: true, es_necesario_default: true },
    { id: "cat-super", workspace_id: null, nombre: "Supermercado", color: "#16a34a", icono: "ShoppingCart", es_fijo_default: false, es_necesario_default: true },
    { id: "cat-comb", workspace_id: null, nombre: "Combustible", color: "#d97706", icono: "Fuel", es_fijo_default: true, es_necesario_default: true },
    { id: "cat-entr", workspace_id: null, nombre: "Entretenimiento", color: "#a855f7", icono: "Tv", es_fijo_default: true, es_necesario_default: false },
  ];

  // Capa 1: plantilla activa de Alquiler ($600k)
  const recurringTemplates = [
    {
      id: "tpl-alq",
      workspace_id: wsId,
      tipo: "EGRESO" as const,
      descripcion: "Alquiler depto",
      monto: 600000,
      moneda: "ARS" as const,
      category_id: "cat-viv",
      metodo_pago: "TRANSFERENCIA" as const,
      es_necesario: true,
      dia_habitual: 5,
      activo: true,
    },
  ];

  // Movimientos históricos en Oct, Nov y Dic 2026:
  // - Vivienda: "Alquiler depto" ($600k, coincide con plantilla -> NO se duplica) + "Internet Fibra" ($40k fijo -> SÍ queda)
  // - Supermercado (Dic): "Compra del mes" es_fijo=true ($280k) + "Juntada" es_fijo=false ($65k -> EXCLUIDO)
  // - Combustible (Oct y Nov, Dic vacío): Oct $80k + $95k = $175k; Nov $110k + $120k = $230k -> prom 2M = $202.5k
  // - Ingreso en Dic 2026: $2.000.000
  const transactions = [
    // Octubre 2026
    {
      id: "tx-comb-oct-1",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "YPF nafta",
      monto: 80000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-comb",
      metodo_pago: "DEBITO" as const,
      fecha: "2026-10-05",
      periodo_presupuestario: "2026-10",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-comb-oct-2",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Shell nafta",
      monto: 95000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-comb",
      metodo_pago: "DEBITO" as const,
      fecha: "2026-10-20",
      periodo_presupuestario: "2026-10",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    // Noviembre 2026
    {
      id: "tx-comb-nov-1",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "YPF nafta",
      monto: 110000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-comb",
      metodo_pago: "DEBITO" as const,
      fecha: "2026-11-06",
      periodo_presupuestario: "2026-11",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-comb-nov-2",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Axion nafta",
      monto: 120000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-comb",
      metodo_pago: "DEBITO" as const,
      fecha: "2026-11-22",
      periodo_presupuestario: "2026-11",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    // Diciembre 2026
    {
      id: "tx-ing-dic",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "INGRESO" as const,
      descripcion: "Sueldo Dic",
      monto: 2000000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: null,
      metodo_pago: "TRANSFERENCIA" as const,
      fecha: "2026-12-01",
      periodo_presupuestario: "2026-12",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-alq-dic",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Alquiler depto",
      monto: 600000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-viv",
      metodo_pago: "TRANSFERENCIA" as const,
      fecha: "2026-12-02",
      periodo_presupuestario: "2026-12",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-net-dic",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Internet Fibra",
      monto: 40000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-viv",
      metodo_pago: "DEBITO" as const,
      fecha: "2026-12-02",
      periodo_presupuestario: "2026-12",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-super-fijo-dic",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Compra del mes",
      monto: 280000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: true,
      es_necesario: true,
      category_id: "cat-super",
      metodo_pago: "DEBITO" as const,
      fecha: "2026-12-03",
      periodo_presupuestario: "2026-12",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
    {
      id: "tx-super-var-dic",
      workspace_id: wsId,
      created_by_user_id: "u1",
      paid_by_user_id: "u1",
      tipo: "EGRESO" as const,
      descripcion: "Juntada amigos (boludeces)",
      monto: 65000,
      moneda: "ARS" as const,
      fx_rate_snapshot: 1500,
      es_fijo: false,
      es_necesario: false,
      category_id: "cat-super",
      metodo_pago: "TRANSFERENCIA" as const,
      fecha: "2026-12-03",
      periodo_presupuestario: "2026-12",
      estado: "CONFIRMADO" as const,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
      linked_transaction_id: null,
    },
  ];

  // Tarjeta:
  // - Plan 3 cuotas (Dic 26 y Ene 27 pendientes de $100k cada una): es_fijo=false -> solo entra en Cuotas, no en piso fijo
  // - Suscripción Netflix 1 pago fija ($15k, pendiente en Dic 26): entra en piso fijo ($15k) y se descuenta de fijosAdicionalesArs en Dic 26
  const plans = [
    {
      id: "plan-cuotas",
      workspace_id: wsId,
      card_id: card.id,
      paid_by_user_id: "u1",
      descripcion: "Zapatillas",
      monto_total: 300000,
      moneda: "ARS" as const,
      cantidad_cuotas: 3,
      fecha_compra: "2026-10-10",
      es_fijo: false,
      es_necesario: false,
      category_id: null,
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
    },
    {
      id: "plan-netflix-1p",
      workspace_id: wsId,
      card_id: card.id,
      paid_by_user_id: "u1",
      descripcion: "Netflix",
      monto_total: 15000,
      moneda: "ARS" as const,
      cantidad_cuotas: 1,
      fecha_compra: "2026-12-01",
      es_fijo: true,
      es_necesario: false,
      category_id: "cat-entr",
      origen_fondos: null,
      modo_reintegro: "NO_APLICA" as const,
      estado_reintegro: "NO_APLICA" as const,
    },
  ];

  const installments = [
    {
      id: "inst-q2",
      plan_id: "plan-cuotas",
      numero_cuota: 2,
      monto_cuota: 100000,
      periodo_resumen: "2026-12",
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
    {
      id: "inst-q3",
      plan_id: "plan-cuotas",
      numero_cuota: 3,
      monto_cuota: 100000,
      periodo_resumen: "2027-01",
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
    {
      id: "inst-nf",
      plan_id: "plan-netflix-1p",
      numero_cuota: 1,
      monto_cuota: 15000,
      periodo_resumen: "2026-12",
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
  ];

  const futureCommitments = getFutureCardCommitments({
    plans,
    installments,
    cards: [card],
    workspaceId: wsId,
    startPeriod: "2026-12",
    monthsCount: 12,
    currentFxRate: 1500,
  });

  const result = calculateFutureCommitmentsWithFixed({
    workspaceId: wsId,
    startPeriod: "2026-12",
    currentFxRate: 1500,
    futureCommitments,
    recurringTemplates,
    transactions,
    plans,
    installments,
    categories,
  });

  // Esperado en Fijos mensuales:
  // - Alquiler depto (plantilla): 600,000
  // - Supermercado (solo es_fijo=true, excluye los 65k de juntada): 280,000
  // - Combustible (prom Oct 175k + Nov 230k = 202,500): 202,500
  // - Vivienda y Servicios (solo Internet 40,000; Alquiler ya deduplicado): 40,000
  // - Entretenimiento (Netflix 1 pago es_fijo=true): 15,000
  // Total = 1,137,500
  assert.equal(result.totalMensualFijosArs, 1137500);
  assert.equal(result.estimatedMonthlyIncomeArs, 2000000);
  assert.equal(result.incomeSourcePeriod, "2026-12");

  const tplItem = result.items.find((i) => i.key === "tpl-tpl-alq");
  assert.equal(tplItem?.montoMensualArs, 600000);
  assert.equal(tplItem?.source, "RECURRING_TEMPLATE");

  const superItem = result.items.find((i) => i.categoryId === "cat-super");
  assert.equal(superItem?.montoMensualArs, 280000);
  assert.equal(superItem?.monthsSampled, 1);

  const combItem = result.items.find((i) => i.categoryId === "cat-comb");
  assert.equal(combItem?.montoMensualArs, 202500);
  assert.equal(combItem?.monthsSampled, 2);

  const vivItem = result.items.find(
    (i) => i.categoryId === "cat-viv" && i.source === "FIXED_CATEGORY_AVG"
  );
  assert.equal(vivItem?.montoMensualArs, 40000);

  const entrItem = result.items.find((i) => i.categoryId === "cat-entr");
  assert.equal(entrItem?.montoMensualArs, 15000);

  // Mes 0 (Dic 26): cuotas = 100k + 15k = 115k; Netflix 15k se resta de fijosAdicionales (1,137,500 - 15k = 1,122,500) -> total = 1,237,500; libre = 762,500
  assert.equal(result.months[0].cuotasArs, 115000);
  assert.equal(result.months[0].fijosAdicionalesArs, 1122500);
  assert.equal(result.months[0].totalComprometidoArs, 1237500);
  assert.equal(result.months[0].libreEstimadoArs, 762500);

  // Mes 1 (Ene 27): cuota 100k + fijos 1,137,500 = 1,237,500; libre = 762,500
  assert.equal(result.months[1].cuotasArs, 100000);
  assert.equal(result.months[1].fijosAdicionalesArs, 1137500);
  assert.equal(result.months[1].totalComprometidoArs, 1237500);
  assert.equal(result.months[1].libreEstimadoArs, 762500);

  // Mes 2 (Feb 27): cuotas = 0 -> total = 1,137,500; libre = 862,500 (sube al liberarse las cuotas)
  assert.equal(result.months[2].cuotasArs, 0);
  assert.equal(result.months[2].fijosAdicionalesArs, 1137500);
  assert.equal(result.months[2].totalComprometidoArs, 1137500);
  assert.equal(result.months[2].libreEstimadoArs, 862500);
});

test("Edición de plan de cuotas recalcula importes/períodos y preserva cuotas ya pagadas", () => {
  const existing = [
    {
      id: "inst-1",
      plan_id: "plan-edit",
      numero_cuota: 1,
      monto_cuota: 100000,
      periodo_resumen: "2026-12",
      estado: "PAGADA" as const,
      fx_rate_snapshot: 1650,
      paid_at: "2026-12-08T12:00:00Z",
    },
    {
      id: "inst-2",
      plan_id: "plan-edit",
      numero_cuota: 2,
      monto_cuota: 100000,
      periodo_resumen: "2027-01",
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
    {
      id: "inst-3",
      plan_id: "plan-edit",
      numero_cuota: 3,
      monto_cuota: 100000,
      periodo_resumen: "2027-02",
      estado: "PENDIENTE" as const,
      fx_rate_snapshot: null,
      paid_at: null,
    },
  ];

  // Caso 1: corregir monto total de $300.000 a $360.000 (3 cuotas) preserva cuota #1 PAGADA
  const rebuiltAmount = rebuildInstallmentsForPlanEdit(
    {
      id: "plan-edit",
      monto_total: 360000,
      cantidad_cuotas: 3,
      fecha_compra: "2026-11-15",
    },
    "2026-12",
    existing
  );
  assert.equal(rebuiltAmount.length, 3);
  assert.equal(rebuiltAmount[0].monto_cuota, 120000);
  assert.equal(rebuiltAmount[0].estado, "PAGADA");
  assert.equal(rebuiltAmount[0].fx_rate_snapshot, 1650);
  assert.equal(rebuiltAmount[0].paid_at, "2026-12-08T12:00:00Z");
  assert.equal(rebuiltAmount[1].monto_cuota, 120000);
  assert.equal(rebuiltAmount[1].estado, "PENDIENTE");
  assert.equal(rebuiltAmount[2].periodo_resumen, "2027-02");

  // Caso 2: cambiar cuotas (3 -> 6) y primer resumen (2026-12 -> 2027-01) con centavos exactos
  const rebuiltSchedule = rebuildInstallmentsForPlanEdit(
    {
      id: "plan-edit",
      monto_total: 1000,
      cantidad_cuotas: 6,
      fecha_compra: "2026-12-01",
    },
    "2027-01",
    []
  );
  assert.equal(rebuiltSchedule.length, 6);
  assert.equal(rebuiltSchedule[0].periodo_resumen, "2027-01");
  assert.equal(rebuiltSchedule[5].periodo_resumen, "2027-06");
  const sum = rebuiltSchedule.reduce((acc, i) => acc + i.monto_cuota, 0);
  assert.equal(Number(sum.toFixed(2)), 1000);
});

test("Ingreso base en + Fijos toma solo Sueldo y Honorarios e ignora transferencias puntuales o regalos", () => {
  const wsId = "ws-salary-base";
  const categories = [
    {
      id: "cat-sueldo-uuid",
      workspace_id: null,
      nombre: "Sueldo y Honorarios",
      color: "#22c55e",
      icono: "wallet",
      es_fijo_default: true,
      es_necesario_default: true,
    },
    {
      id: "cat-otros-uuid",
      workspace_id: null,
      nombre: "Regalos",
      color: "#f59e0b",
      icono: "gift",
      es_fijo_default: false,
      es_necesario_default: false,
    },
  ];

  const baseTx = {
    workspace_id: wsId,
    created_by_user_id: "u1",
    paid_by_user_id: "u1",
    tipo: "INGRESO" as const,
    moneda: "ARS" as const,
    fx_rate_snapshot: 1600,
    es_fijo: true,
    es_necesario: true,
    metodo_pago: "TRANSFERENCIA" as const,
    fecha: "2026-12-01",
    periodo_presupuestario: "2026-12",
    estado: "CONFIRMADO" as const,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
    linked_transaction_id: null,
  };

  const futureCommitments = getFutureCardCommitments({
    plans: [],
    installments: [],
    cards: [],
    workspaceId: wsId,
    startPeriod: "2026-12",
    monthsCount: 12,
    currentFxRate: 1600,
  });

  // Caso 1: Sueldo clasificado en "Sueldo y Honorarios" ($2.000.000) + transferencia cena ($120.000) + regalo ($80.000)
  const resSalaryOnly = calculateFutureCommitmentsWithFixed({
    workspaceId: wsId,
    startPeriod: "2026-12",
    currentFxRate: 1600,
    futureCommitments,
    recurringTemplates: [],
    transactions: [
      { ...baseTx, id: "t-sueldo", descripcion: "Sueldo", monto: 2000000, category_id: "cat-sueldo-uuid" },
      { ...baseTx, id: "t-cena", descripcion: "Transferencia cena amigos", monto: 120000, category_id: null },
      { ...baseTx, id: "t-regalo", descripcion: "Regalo cumpleaños", monto: 80000, category_id: "cat-otros-uuid" },
    ],
    plans: [],
    installments: [],
    categories,
  });

  assert.equal(resSalaryOnly.incomeSourceKind, "SALARY_CATEGORY");
  assert.equal(resSalaryOnly.estimatedMonthlyIncomeArs, 2000000);
  assert.equal(resSalaryOnly.months[0].libreEstimadoArs, 2000000);

  // Caso 2: Sin categoría en ningún ingreso -> fallback por palabra clave ("Sueldo") excluye transferencias puntuales
  const resKeywordFallback = calculateFutureCommitmentsWithFixed({
    workspaceId: wsId,
    startPeriod: "2026-12",
    currentFxRate: 1600,
    futureCommitments,
    recurringTemplates: [],
    transactions: [
      { ...baseTx, id: "t-kw", descripcion: "Sueldo mensual", monto: 1800000, category_id: null },
      { ...baseTx, id: "t-cena2", descripcion: "Transferencia cena", monto: 90000, category_id: null },
    ],
    plans: [],
    installments: [],
    categories,
  });

  assert.equal(resKeywordFallback.incomeSourceKind, "SALARY_KEYWORD");
  assert.equal(resKeywordFallback.estimatedMonthlyIncomeArs, 1800000);

  // Caso 3: Conciliador PDF/Excel no auto-asigna "Sueldo y Honorarios" a transferencias de amigos, sí a "Acreditación sueldo"
  const reconciled = reconcileParsedPdfEntries({
    parsed: {
      accountHolder: null,
      statementPeriod: "2026-12",
      closingDate: null,
      dueDate: null,
      nextClosingDate: null,
      nextDueDate: null,
      declaredTotalArs: null,
      declaredTotalUsd: null,
      format: "SANTANDER_VISA_EXCEL" as const,
      formatLabel: "Mercado Pago",
      entries: [
        {
          fecha: "2026-12-02",
          descripcion: "Transferencia recibida Juan",
          monto: 45000,
          moneda: "ARS",
          tipo: "INGRESO",
          metodo_pago: "MERCADO_PAGO",
          entryKind: "MOVEMENT",
        },
        {
          fecha: "2026-12-01",
          descripcion: "Acreditación sueldo empresa",
          monto: 2000000,
          moneda: "ARS",
          tipo: "INGRESO",
          metodo_pago: "TRANSFERENCIA",
          entryKind: "MOVEMENT",
        },
      ],
    },
    workspaceId: wsId,
    targetPeriod: "2026-12",
    existingTransactions: [],
    categories,
    rules: [],
    currentFxRate: 1600,
  });

  const friendTransfer = reconciled.find((l) => l.descripcion.includes("Juan"));
  const salaryDeposit = reconciled.find((l) => l.descripcion.includes("sueldo"));
  assert.equal(friendTransfer?.category_id, null);
  assert.equal(salaryDeposit?.category_id, "cat-sueldo-uuid");
});

test("Filtro por tarjeta en Todos los tipos separa cada tarjeta y combina con categoría, moneda y orden", () => {
  const wsId = "ws-cards-filter";
  const visaId = "card-visa-santander";
  const mpCardId = "card-mercado-pago";

  assert.equal(makeCardTipoFilter(visaId), `CARD:${visaId}`);
  assert.equal(parseCardIdFromTipoFilter(`CARD:${visaId}`), visaId);
  assert.equal(parseCardIdFromTipoFilter("TARJETAS_ALL"), null);
  assert.equal(parseCardIdFromTipoFilter("ALL"), null);

  const rows: UnifiedMovementRow[] = [
    {
      kind: "TRANSACTION",
      id: "tx-mp-wallet",
      sortDate: "2026-12-05",
      tx: {
        id: "tx-mp-wallet",
        workspace_id: wsId,
        created_by_user_id: "u1",
        paid_by_user_id: "u1",
        tipo: "EGRESO",
        descripcion: "Pago QR Mercado Pago",
        monto: 15000,
        moneda: "ARS",
        fx_rate_snapshot: 1600,
        es_fijo: false,
        es_necesario: true,
        category_id: "cat-super",
        metodo_pago: "MERCADO_PAGO",
        fecha: "2026-12-05",
        periodo_presupuestario: "2026-12",
        estado: "CONFIRMADO",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: null,
      },
    },
    {
      kind: "INSTALLMENT",
      id: "inst-visa-1pago",
      sortDate: "2026-12-04",
      cardName: "Visa Santander",
      plan: {
        id: "plan-visa-1",
        workspace_id: wsId,
        card_id: visaId,
        paid_by_user_id: "u1",
        descripcion: "Supermercado Visa",
        monto_total: 80000,
        moneda: "ARS",
        cantidad_cuotas: 1,
        fecha_compra: "2026-12-04",
        es_fijo: true,
        es_necesario: true,
        category_id: "cat-super",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      },
      inst: {
        id: "i-visa-1",
        plan_id: "plan-visa-1",
        numero_cuota: 1,
        monto_cuota: 80000,
        periodo_resumen: "2026-12",
        estado: "PENDIENTE",
        paid_at: null,
        fx_rate_snapshot: 1600,
      },
    },
    {
      kind: "INSTALLMENT",
      id: "inst-visa-cuota",
      sortDate: "2026-11-10",
      cardName: "Visa Santander",
      plan: {
        id: "plan-visa-2",
        workspace_id: wsId,
        card_id: visaId,
        paid_by_user_id: "u1",
        descripcion: "Notebook USD",
        monto_total: 300,
        moneda: "USD",
        cantidad_cuotas: 3,
        fecha_compra: "2026-11-10",
        es_fijo: false,
        es_necesario: true,
        category_id: "cat-tech",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      },
      inst: {
        id: "i-visa-2",
        plan_id: "plan-visa-2",
        numero_cuota: 2,
        monto_cuota: 100,
        periodo_resumen: "2026-12",
        estado: "PENDIENTE",
        paid_at: null,
        fx_rate_snapshot: 1600,
      },
    },
    {
      kind: "CARD_TAX",
      id: "tax-visa",
      sortDate: "2026-12-10",
      cardName: "Visa Santander",
      ov: {
        id: "ov-visa",
        workspace_id: wsId,
        card_id: visaId,
        periodo: "2026-12",
        fecha_cierre_real: "2026-11-28",
        fecha_vencimiento_real: "2026-12-10",
        impuestos_resumen_ars: 12000,
      },
    },
    {
      kind: "INSTALLMENT",
      id: "inst-mp-card",
      sortDate: "2026-12-03",
      cardName: "Tarjeta Mercado Pago",
      plan: {
        id: "plan-mp-1",
        workspace_id: wsId,
        card_id: mpCardId,
        paid_by_user_id: "u1",
        descripcion: "Farmacia MP",
        monto_total: 25000,
        moneda: "ARS",
        cantidad_cuotas: 1,
        fecha_compra: "2026-12-03",
        es_fijo: false,
        es_necesario: true,
        category_id: "cat-salud",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      },
      inst: {
        id: "i-mp-1",
        plan_id: "plan-mp-1",
        numero_cuota: 1,
        monto_cuota: 25000,
        periodo_resumen: "2026-12",
        estado: "PENDIENTE",
        paid_at: null,
        fx_rate_snapshot: 1600,
      },
    },
  ];

  // 1. Todas las tarjetas excluye la transacción de cuenta/billetera Mercado Pago
  const allCards = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: "TARJETAS_ALL",
    quadrant: "ALL",
    categoryFilter: "ALL",
    currencyFilter: "ALL",
    sortBy: "DATE_DESC",
    currentFxRate: 1600,
  });
  assert.deepEqual(
    allCards.map((r) => r.id),
    ["tax-visa", "inst-visa-1pago", "inst-mp-card", "inst-visa-cuota"]
  );

  // 2. Solo Visa Santander incluye 1 pago, cuotas e impuestos de Visa (no MP)
  const visaOnly = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: makeCardTipoFilter(visaId),
    quadrant: "ALL",
    categoryFilter: "ALL",
    currencyFilter: "ALL",
    sortBy: "INSTALLMENTS_FIRST",
    currentFxRate: 1600,
  });
  assert.deepEqual(
    visaOnly.map((r) => r.id),
    ["inst-visa-cuota", "tax-visa", "inst-visa-1pago"]
  );

  // 3. Tarjeta Mercado Pago trae solo la tarjeta de crédito MP (no el pago QR de billetera)
  const mpCardOnly = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: makeCardTipoFilter(mpCardId),
    quadrant: "ALL",
    categoryFilter: "ALL",
    currencyFilter: "ALL",
    sortBy: "DATE_DESC",
    currentFxRate: 1600,
  });
  assert.deepEqual(
    mpCardOnly.map((r) => r.id),
    ["inst-mp-card"]
  );

  // 4. Combinación Visa Santander + USD
  const visaUsd = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: makeCardTipoFilter(visaId),
    quadrant: "ALL",
    categoryFilter: "ALL",
    currencyFilter: "USD",
    sortBy: "DATE_DESC",
    currentFxRate: 1600,
  });
  assert.deepEqual(
    visaUsd.map((r) => r.id),
    ["inst-visa-cuota"]
  );

  // 5. Combinación Visa Santander + Categoría Supermercado
  const visaSuper = filterAndSortMovementRows({
    rows,
    search: "",
    tipoFilter: makeCardTipoFilter(visaId),
    quadrant: "ALL",
    categoryFilter: "cat-super",
    currencyFilter: "ALL",
    sortBy: "DATE_DESC",
    currentFxRate: 1600,
  });
  assert.deepEqual(
    visaSuper.map((r) => r.id),
    ["inst-visa-1pago"]
  );
});

test("Importador PDF/Excel vincula compras en 1 pago a la tarjeta destino, deja devoluciones como Ingreso y evita duplicados al re-importar", () => {
  const wsId = "ws-reconcile-1pago";
  const cardId = "card-visa-santander";

  const lines = [
    {
      tipo: "EGRESO" as const,
      descripcion: "YPF Combustible",
      monto: 48200,
      moneda: "ARS" as const,
      es_fijo: false,
      es_necesario: true,
      category_id: "cat-transporte",
      metodo_pago: "CREDITO" as const,
      fecha: "2026-12-03",
    },
    {
      tipo: "EGRESO" as const,
      descripcion: "Cloud Workspace Intl",
      monto: 11.59,
      moneda: "USD" as const,
      es_fijo: true,
      es_necesario: true,
      category_id: null,
      metodo_pago: "CREDITO" as const,
      fecha: "2026-12-04",
    },
    {
      tipo: "EGRESO" as const,
      descripcion: "Supermercado Central",
      monto: 108524.91,
      moneda: "ARS" as const,
      es_fijo: false,
      es_necesario: true,
      category_id: "cat-super",
      metodo_pago: "CREDITO" as const,
      fecha: "2026-02-12",
      cuotaActual: 11,
      cantidadCuotas: 12,
    },
    {
      tipo: "INGRESO" as const,
      descripcion: "Devolucion Comercio",
      monto: 19297,
      moneda: "ARS" as const,
      es_fijo: false,
      es_necesario: true,
      category_id: null,
      metodo_pago: "CREDITO" as const,
      fecha: "2026-12-05",
    },
  ];

  // Con tarjeta destino: todos los EGRESO (1 pago + cuotas) van a planSpecs; INGRESO va a txSpecs
  const withCard = partitionStatementLinesForImport({
    lines,
    cardId,
    period: "2026-12",
    fallbackDate: "2026-12-10",
  });
  assert.equal(withCard.planSpecs.length, 3);
  assert.equal(withCard.txSpecs.length, 1);
  assert.equal(withCard.txSpecs[0].descripcion, "Devolucion Comercio");
  assert.equal(withCard.planSpecs[0].cantidadCuotas, 1);
  assert.equal(withCard.planSpecs[0].firstPeriod, "2026-12");
  assert.equal(withCard.planSpecs[1].cantidadCuotas, 1);
  assert.equal(withCard.planSpecs[1].line.moneda, "USD");
  assert.equal(withCard.planSpecs[2].cantidadCuotas, 12);
  assert.equal(withCard.planSpecs[2].firstPeriod, "2026-02");

  // Sin tarjeta destino (cuenta bancaria / sueltos): todo va a txSpecs
  const withoutCard = partitionStatementLinesForImport({
    lines,
    cardId: null,
    period: "2026-12",
    fallbackDate: "2026-12-10",
  });
  assert.equal(withoutCard.planSpecs.length, 0);
  assert.equal(withoutCard.txSpecs.length, 4);

  // Simular planes + cuotas creadas y verificar que re-importar el Excel los detecta como MATCHED
  const createdPlans = withCard.planSpecs.map((spec, i) => ({
    id: `plan-imp-${i}`,
    workspace_id: wsId,
    card_id: cardId,
    paid_by_user_id: "u1",
    descripcion: spec.line.descripcion,
    monto_total: Number((spec.line.monto * spec.cantidadCuotas).toFixed(2)),
    moneda: spec.line.moneda,
    cantidad_cuotas: spec.cantidadCuotas,
    fecha_compra: spec.fechaCompra,
    es_fijo: spec.line.es_fijo,
    es_necesario: spec.line.es_necesario,
    category_id: spec.line.category_id,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  }));
  const createdInstallments = createdPlans.flatMap((plan, i) =>
    generateInstallments(plan, withCard.planSpecs[i].firstPeriod)
  );

  const reimported = reconcileParsedPdfEntries({
    parsed: {
      accountHolder: null,
      statementPeriod: "2026-12",
      closingDate: null,
      dueDate: null,
      nextClosingDate: null,
      nextDueDate: null,
      declaredTotalArs: null,
      declaredTotalUsd: null,
      format: "SANTANDER_VISA_EXCEL",
      formatLabel: "Excel Santander Visa",
      entries: [
        {
          fecha: "2026-12-03",
          descripcion: "YPF Combustible",
          monto: 48200,
          moneda: "ARS",
          tipo: "EGRESO",
          metodo_pago: "CREDITO",
          entryKind: "MOVEMENT",
        },
        {
          fecha: "2026-12-04",
          descripcion: "Cloud Workspace Intl",
          monto: 11.59,
          moneda: "USD",
          tipo: "EGRESO",
          metodo_pago: "CREDITO",
          entryKind: "MOVEMENT",
        },
      ],
    },
    workspaceId: wsId,
    targetPeriod: "2026-12",
    cardId,
    existingTransactions: [],
    existingPlans: createdPlans,
    existingInstallments: createdInstallments,
    categories: [],
    rules: [],
    currentFxRate: 1600,
  });

  assert.equal(reimported.length, 2);
  assert.equal(reimported[0].status, "MATCHED");
  assert.equal(reimported[1].status, "MATCHED");

  // Además verificamos summarizeCardStatementPeriod separando ARS y USD sin mezclar monedas
  const decItems = createdInstallments
    .filter((inst) => inst.periodo_resumen === "2026-12")
    .map((inst) => ({
      inst,
      plan: createdPlans.find((p) => p.id === inst.plan_id)!,
    }));

  const summary = summarizeCardStatementPeriod({
    items: decItems,
    impuestosArs: 12500,
  });

  assert.equal(summary.cuotas.items.length, 1);
  assert.equal(summary.onePay.items.length, 2);
  assert.equal(summary.cuotas.totalArs, 108524.91);
  assert.equal(summary.cuotas.totalUsd, 0);
  assert.equal(summary.onePay.totalArs, 48200);
  assert.equal(summary.onePay.totalUsd, 11.59);
  assert.equal(summary.consumosArs, 156724.91);
  assert.equal(summary.totalArs, 169224.91);
  assert.equal(summary.totalUsd, 11.59);
  assert.equal(summary.hasPending, true);
});

test("Compensación de saldo negativo: se oculta sin ingresos, reduce ahorro del mes y descuenta rescates de ahorro libre sin alterar ingreso base", () => {
  const clean = buildCleanStateSnapshot();
  const ws = clean.workspaces.find((w) => w.tipo === "PERSONAL")!;
  const fx = 1600;

  const mkTx = (
    overrides: Partial<(typeof clean.transactions)[number]> & {
      id: string;
      tipo: "INGRESO" | "EGRESO" | "AHORRO";
      descripcion: string;
      monto: number;
      fecha: string;
      periodo_presupuestario: string;
    }
  ) => ({
    workspace_id: ws.id,
    created_by_user_id: "u1",
    paid_by_user_id: "u1",
    moneda: "ARS" as const,
    fx_rate_snapshot: fx,
    es_fijo: false,
    es_necesario: true,
    category_id: null,
    metodo_pago: "TRANSFERENCIA" as const,
    estado: "CONFIRMADO" as const,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
    linked_transaction_id: null,
    ...overrides,
  });

  // 1. Mes futuro (marzo) con cuotas cargadas pero SIN ingresos -> NO debe aparecer el botón
  const marchCard = {
    id: "card-march",
    workspace_id: ws.id,
    owner_user_id: "u1",
    nombre: "Visa",
    dia_cierre_habitual: 20,
    dia_vencimiento_habitual: 5,
  };
  const marchPlan = {
    id: "plan-march",
    workspace_id: ws.id,
    card_id: marchCard.id,
    paid_by_user_id: "u1",
    descripcion: "Heladera 6 cuotas",
    monto_total: 600000,
    moneda: "ARS" as const,
    cantidad_cuotas: 6,
    fecha_compra: "2026-12-01",
    es_fijo: false,
    es_necesario: true,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const marchInsts = generateInstallments(marchPlan, "2027-01");
  const priorSavingTx = mkTx({
    id: "tx-prior-sav",
    tipo: "AHORRO",
    descripcion: "Ahorro diciembre",
    monto: 300000,
    fecha: "2026-12-05",
    periodo_presupuestario: "2026-12",
  });

  const marchBudget = calculateUnifiedBudget({
    workspace: ws,
    transactions: [priorSavingTx],
    plans: [marchPlan],
    installments: marchInsts,
    cards: [marchCard],
    period: "2027-03",
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  const marchSavings = calculateWorkspaceSavingsSummary({
    workspace: ws,
    transactions: [priorSavingTx],
    goals: [],
    currentFxRate: fx,
    currentPeriod: "2027-03",
  });
  const marchEval = evaluateDeficitCompensation({
    workspace: ws,
    period: "2027-03",
    transactions: [priorSavingTx],
    budgetSummary: marchBudget,
    savingsSummary: marchSavings,
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  assert.equal(marchBudget.ingresosTotales, 0);
  assert.equal(marchEval.show, false);

  // 2. Mes con sueldo y gastos por debajo del ingreso (rojo SOLO por meta 20% sin confirmar) -> NO mostrar
  const txSalaryOnly = mkTx({
    id: "tx-sal-only",
    tipo: "INGRESO",
    descripcion: "Sueldo",
    monto: 2000000,
    fecha: "2027-01-01",
    periodo_presupuestario: "2027-01",
  });
  const txExpUnder = mkTx({
    id: "tx-exp-under",
    tipo: "EGRESO",
    descripcion: "Gastos varios",
    monto: 1700000,
    fecha: "2027-01-10",
    periodo_presupuestario: "2027-01",
  });
  const reserveOnlyBudget = calculateUnifiedBudget({
    workspace: ws,
    transactions: [priorSavingTx, txSalaryOnly, txExpUnder],
    plans: [],
    installments: [],
    cards: [],
    period: "2027-01",
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  const reserveOnlyEval = evaluateDeficitCompensation({
    workspace: ws,
    period: "2027-01",
    transactions: [priorSavingTx, txSalaryOnly, txExpUnder],
    budgetSummary: reserveOnlyBudget,
    savingsSummary: marchSavings,
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  assert.ok(reserveOnlyBudget.saldoDisponibleParaGastar < 0);
  assert.ok(reserveOnlyBudget.saldoSinReservaAhorro > 0);
  assert.equal(reserveOnlyEval.show, false);

  // 3. Caso real de enero: sueldo $2M, ahorro 20% ($400k), gastos $1.65M -> faltante -$50k, reduce ahorro del mes
  const txJanSav = mkTx({
    id: "tx-jan-sav",
    tipo: "AHORRO",
    descripcion: "Ahorro mensual (20%)",
    monto: 400000,
    fecha: "2027-01-02",
    periodo_presupuestario: "2027-01",
  });
  const txJanExp = mkTx({
    id: "tx-jan-exp",
    tipo: "EGRESO",
    descripcion: "Tarjeta + fijos",
    monto: 1650000,
    fecha: "2027-01-12",
    periodo_presupuestario: "2027-01",
  });
  const janTxsOnly = [txSalaryOnly, txJanSav, txJanExp];
  const janBudget = calculateUnifiedBudget({
    workspace: ws,
    transactions: janTxsOnly,
    plans: [],
    installments: [],
    cards: [],
    period: "2027-01",
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  const janSavings = calculateWorkspaceSavingsSummary({
    workspace: ws,
    transactions: janTxsOnly,
    goals: [],
    currentFxRate: fx,
    currentPeriod: "2027-01",
  });
  const janEval = evaluateDeficitCompensation({
    workspace: ws,
    period: "2027-01",
    transactions: janTxsOnly,
    budgetSummary: janBudget,
    savingsSummary: janSavings,
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  assert.equal(janEval.show, true);
  assert.equal(janEval.deficitAmount, 50000);
  assert.equal(janEval.canReduceMonthSavings, true);
  assert.equal(janEval.canRescueFromSavings, false);

  const reduction = planMonthSavingsReduction({
    monthSavingsTxs: janEval.monthSavingsTxs,
    targetAmountInDisplay: 50000,
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  assert.equal(reduction.operations.length, 1);
  assert.equal(reduction.operations[0].kind, "UPDATE");
  if (reduction.operations[0].kind === "UPDATE") {
    assert.equal(reduction.operations[0].nextMonto, 350000);
  }
  assert.equal(reduction.totalReducedInDisplay, 50000);

  // 4. Reducción sobre múltiples movimientos de ahorro del mismo mes (DELETE + UPDATE)
  const multiReduction = planMonthSavingsReduction({
    monthSavingsTxs: [
      mkTx({
        id: "tx-s1",
        tipo: "AHORRO",
        descripcion: "Ahorro 1",
        monto: 30000,
        fecha: "2027-01-03",
        periodo_presupuestario: "2027-01",
      }),
      mkTx({
        id: "tx-s2",
        tipo: "AHORRO",
        descripcion: "Ahorro 2",
        monto: 40000,
        fecha: "2027-01-05",
        periodo_presupuestario: "2027-01",
      }),
    ],
    targetAmountInDisplay: 50000,
    displayCurrency: "ARS",
    currentFxRate: fx,
  });
  assert.equal(multiReduction.operations.length, 2);
  assert.equal(multiReduction.operations[0].kind, "DELETE");
  assert.equal(multiReduction.operations[1].kind, "UPDATE");
  if (multiReduction.operations[1].kind === "UPDATE") {
    assert.equal(multiReduction.operations[1].nextMonto, 20000);
  }

  // 5. Rescate desde Ahorro libre descuenta patrimonio en Ahorros y NO contamina ingreso base de Análisis
  const rescueTx = mkTx({
    id: "tx-rescue-free",
    tipo: "INGRESO",
    descripcion: FREE_SAVINGS_RESCUE_PREFIX,
    monto: 80000,
    fecha: "2027-02-15",
    periodo_presupuestario: "2027-02",
  });
  assert.equal(isFreeSavingsRescueTransaction(rescueTx), true);
  assert.equal(
    isFreeSavingsRescueTransaction({
      tipo: "INGRESO",
      descripcion: "Rescate de ahorros (Fondo Emergencia)",
    }),
    false
  );

  const afterRescueSavings = calculateWorkspaceSavingsSummary({
    workspace: ws,
    transactions: [priorSavingTx, rescueTx],
    goals: [],
    currentFxRate: fx,
    currentPeriod: "2027-02",
  });
  assert.equal(afterRescueSavings.ahorroHistoricoArs, 300000);
  assert.equal(afterRescueSavings.totalUsadoArs, 80000);
  assert.equal(afterRescueSavings.patrimonioAhorradoArs, 220000);
  assert.equal(afterRescueSavings.libreSinAsignarArs, 220000);

  // Verificar que el rescate no entra como Sueldo y Honorarios en Análisis -> + Fijos
  const salaryCat = clean.categories.find((c) => /sueldo/i.test(c.nombre))!;
  const febSalary = mkTx({
    id: "tx-feb-sal",
    tipo: "INGRESO",
    descripcion: "Sueldo Febrero",
    monto: 2000000,
    category_id: salaryCat.id,
    fecha: "2027-02-01",
    periodo_presupuestario: "2027-02",
  });
  const futureCommitments = getFutureCardCommitments({
    plans: [],
    installments: [],
    cards: [],
    workspaceId: ws.id,
    startPeriod: "2027-02",
    monthsCount: 12,
    currentFxRate: fx,
  });
  const projection = calculateFutureCommitmentsWithFixed({
    workspaceId: ws.id,
    startPeriod: "2027-02",
    currentFxRate: fx,
    futureCommitments,
    recurringTemplates: [],
    transactions: [febSalary, rescueTx],
    plans: [],
    installments: [],
    categories: clean.categories,
  });
  assert.equal(projection.incomeSourceKind, "SALARY_CATEGORY");
  assert.equal(projection.estimatedMonthlyIncomeArs, 2000000);

  // 6. getFutureCardCommitments separa cuotas (>1) vs 1 pago para el tooltip de "Solo tarjetas"
  const onePayPlan = {
    id: "plan-1pago-jan",
    workspace_id: ws.id,
    card_id: marchCard.id,
    paid_by_user_id: "u1",
    descripcion: "Supermercado 1 pago",
    monto_total: 150000,
    moneda: "ARS" as const,
    cantidad_cuotas: 1,
    fecha_compra: "2026-12-20",
    es_fijo: false,
    es_necesario: true,
    category_id: null,
    origen_fondos: null,
    modo_reintegro: "NO_APLICA" as const,
    estado_reintegro: "NO_APLICA" as const,
  };
  const onePayInsts = generateInstallments(onePayPlan, "2027-01");
  const splitCommitments = getFutureCardCommitments({
    plans: [marchPlan, onePayPlan],
    installments: [...marchInsts, ...onePayInsts],
    cards: [marchCard],
    workspaceId: ws.id,
    startPeriod: "2027-01",
    monthsCount: 2,
    currentFxRate: fx,
  });
  assert.equal(splitCommitments[0].totalArs, 250000);
  assert.equal(splitCommitments[0].cuotasOnlyArs, 100000);
  assert.equal(splitCommitments[0].onePayArs, 150000);
  assert.equal(splitCommitments[1].totalArs, 100000);
  assert.equal(splitCommitments[1].cuotasOnlyArs, 100000);
  assert.equal(splitCommitments[1].onePayArs, 0);
});
