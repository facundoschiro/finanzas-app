import { formatMoney, formatPeriodLong } from "@/lib/utils";
import type {
  CashWalletSummary,
  FutureCommitmentPoint,
  HouseholdFundSummary,
  ReimbursementSummary,
  SavingsGoal,
  UnifiedBudgetSummary,
  Workspace,
} from "@/types/finance";

export function generateFinancialRadiographyMarkdown(params: {
  workspace: Workspace;
  summary: UnifiedBudgetSummary;
  futureCommitments: FutureCommitmentPoint[];
  cashWallet: CashWalletSummary;
  householdFund?: HouseholdFundSummary;
  reimbursements?: ReimbursementSummary;
  goals?: SavingsGoal[];
}): string {
  const {
    workspace,
    summary,
    futureCommitments,
    cashWallet,
    householdFund,
    reimbursements,
    goals,
  } = params;

  const cur = summary.displayCurrency;
  const lines: string[] = [
    `# Radiografía Financiera — ${workspace.nombre} (${formatPeriodLong(summary.period)})`,
    "",
    `> Archivo generado automáticamente para análisis o simulación en IA (Antigravity / ChatGPT / Claude).`,
    `- **Tipo de espacio:** ${workspace.tipo === "SHARED" ? "Compartido (Pareja / Casa)" : "Personal"}`,
    `- **Moneda del reporte:** ${cur} (Cotización ${workspace.tipo_dolar_referencia} de referencia: $${summary.currentFxRate} ARS/USD)`,
    `- **Regla presupuestaria configurada:** ${workspace.pct_ahorro}% Ahorro / ${workspace.pct_necesarios}% Necesarios / ${workspace.pct_evitables}% Evitables`,
    "",
    "## 1. KPIs del Mes",
    `- **Ingresos totales:** ${formatMoney(summary.ingresosTotales, cur)}`,
    `- **Ahorro/Inversión ejecutado:** ${formatMoney(summary.ahorroEjecutado, cur)} (Meta: ${formatMoney(summary.ahorroObjetivo, cur)} — Tasa real: ${summary.tasaAhorroRealPct.toFixed(1)}%)`,
    `- **Egresos totales (sin incluir ahorro):** ${formatMoney(summary.egresosTotales, cur)}`,
    `- **Saldo disponible real para gastar:** ${formatMoney(summary.saldoDisponibleParaGastar, cur)}`,
    `- **Saldo teórico billetera en efectivo:** ${formatMoney(cashWallet.saldoTeoricoArs, "ARS")}`,
    "",
    "## 2. Ejecución Presupuestaria y Matriz 2x2",
    `- **Gastos Necesarios:** ${formatMoney(summary.necesariosGastado, cur)} de ${formatMoney(summary.necesariosTope, cur)}`,
    `- **Gastos Evitables:** ${formatMoney(summary.evitablesGastado, cur)} de ${formatMoney(summary.evitablesTope, cur)}${summary.alertaEvitables80 ? " ⚠️ **(SUPERÓ EL 80% DEL TOPE)**" : ""}`,
    "",
    "| Cuadrante | Monto |",
    "| :--- | ---: |",
    `| Fijos Necesarios | ${formatMoney(summary.matrix2x2.fijoNecesario, cur)} |`,
    `| Variables Necesarios | ${formatMoney(summary.matrix2x2.variableNecesario, cur)} |`,
    `| Fijos Evitables | ${formatMoney(summary.matrix2x2.fijoEvitable, cur)} |`,
    `| Variables Evitables | ${formatMoney(summary.matrix2x2.variableEvitable, cur)} |`,
    "",
    "## 3. Top Gastos Evitables (Candidatos a Ajuste de Cinturón)",
  ];

  if (summary.gastosEvitablesOrdenados.length === 0) {
    lines.push("- No se registraron gastos evitables este mes.");
  } else {
    summary.gastosEvitablesOrdenados.slice(0, 12).forEach((item, idx) => {
      lines.push(
        `${idx + 1}. **${item.descripcion}** — ${formatMoney(item.montoEnMonedaBase, cur)} (${item.es_fijo ? "Fijo" : "Variable"}, ${item.fecha})`
      );
    });
  }

  lines.push("", "## 4. Sueldo Comprometido a Futuro (Cuotas Pendientes 12 meses)");
  const activeMonths = futureCommitments.filter((m) => m.totalArs > 0);
  if (activeMonths.length === 0) {
    lines.push("- Sin cuotas pendientes comprometidas.");
  } else {
    lines.push("| Mes | Compromiso ARS | Equivalente USD (a dólar hoy) |");
    lines.push("| :--- | ---: | ---: |");
    activeMonths.forEach((m) => {
      lines.push(
        `| ${m.label} (${m.periodo}) | ${formatMoney(m.totalArs, "ARS")} | ${formatMoney(m.totalUsd, "USD")} |`
      );
    });
  }

  if (workspace.tipo === "SHARED" && householdFund) {
    lines.push(
      "",
      "## 5. Estado del Fondo Común de la Casa",
      `- **Pozo Acumulado Histórico:** ${formatMoney(householdFund.pozoAcumuladoArs, "ARS")} (${formatMoney(householdFund.pozoAcumuladoUsd, "USD")})`,
      `- **Asignado en Cajitas/Metas:** ${formatMoney(householdFund.totalAsignadoCajitasArs, "ARS")}`,
      `- **Disponible libre en Pozo:** ${formatMoney(householdFund.disponibleSinAsignarArs, "ARS")}`
    );

    if (goals && goals.length > 0) {
      lines.push("", "### Cajitas / Sub-metas");
      goals.forEach((g) => {
        if (g.monto_objetivo && g.monto_objetivo > 0) {
          const pct = Math.min(100, Math.round((g.monto_asignado / g.monto_objetivo) * 100));
          lines.push(
            `- **${g.nombre}:** ${formatMoney(g.monto_asignado, g.moneda)} / ${formatMoney(g.monto_objetivo, g.moneda)} (${pct}%)`
          );
        } else {
          lines.push(
            `- **${g.nombre}:** ${formatMoney(g.monto_asignado, g.moneda)} (Largo plazo)`
          );
        }
      });
    }

    if (reimbursements) {
      lines.push("", "### Reintegros Pendientes");
      reimbursements.reintegroDesdePozoPorMiembro.forEach((r) => {
        lines.push(`- El Pozo debe reintegrarle a **${r.nombre}**: ${formatMoney(r.montoArs, "ARS")}`);
      });
      lines.push(`- **Balance entre miembros:** ${reimbursements.balanceEntreMiembros.detalle} (${formatMoney(reimbursements.balanceEntreMiembros.montoNetoArs, "ARS")})`);
    }
  } else if (workspace.tipo === "PERSONAL" && goals && goals.length > 0) {
    lines.push("", "## 5. Objetivos de Ahorro");
    goals.forEach((g) => {
      const pctRule = g.porcentaje_asignacion ?? 0;
      const ruleTag = pctRule > 0 ? ` — ${pctRule}% mensual` : "";
      if (g.monto_objetivo && g.monto_objetivo > 0) {
        const pct = Math.min(100, Math.round((g.monto_asignado / g.monto_objetivo) * 100));
        lines.push(
          `- **${g.nombre}${ruleTag}:** ${formatMoney(g.monto_asignado, g.moneda)} / ${formatMoney(g.monto_objetivo, g.moneda)} (${pct}%)`
        );
      } else {
        lines.push(
          `- **${g.nombre}${ruleTag}:** ${formatMoney(g.monto_asignado, g.moneda)} (Largo plazo · Sin techo)`
        );
      }
    });
  }

  lines.push(
    "",
    "---",
    "### Sugerencias de preguntas para hacerle a tu asistente IA con este archivo:",
    "- *¿Cuánto margen real tengo por mes para asumir una nueva compra de $X en 6 cuotas sin afectar mi meta de ahorro?*",
    "- *Analizá mis gastos evitables y decime qué 3 recortes generan mayor impacto con menor sacrificio.*",
    "- *¿Cómo viene evolucionando nuestro pozo común para las metas de la casa?*"
  );

  return lines.join("\n");
}
