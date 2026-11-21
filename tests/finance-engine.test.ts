import assert from "node:assert/strict";
import test from "node:test";
import { buildDemoStateSnapshot } from "../src/lib/demo-data";
import {
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateCoupleReimbursements,
  calculateHouseholdFund,
  calculateUnifiedBudget,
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
  suggestFirstStatementPeriod,
} from "../src/lib/finance/installments";
import { parsePdfStatementText } from "../src/lib/finance/pdf-statement-parser";
import {
  calculateProportionalDistribution,
  calculateWorkspaceSavingsSummary,
} from "../src/lib/finance/savings";
import {
  buildSampleStatementForPeriod,
  parseAndReconcileStatement,
  reconcileParsedPdfEntries,
} from "../src/lib/finance/statement-reconciler";
import { parseTelegramMessageText } from "../src/lib/telegram/parser";
import { addMonthsToPeriod, getCurrentPeriod } from "../src/lib/utils";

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
