"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CalendarClock,
  Check,
  CheckCircle2,
  Download,
  Filter,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Repeat,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  ConfirmDeleteModal,
  ExpenseClassificationBadge,
} from "@/components/ui/primitives";
import {
  EditCardTaxModal,
  EditInstallmentPlanModal,
  EditRecurringTemplateModal,
  EditTransactionModal,
} from "@/components/modals/edit-modals";
import { ReconcileLaunchButton } from "@/components/modals/statement-reconciler-modal";
import { useFinance, type QuadrantFilter } from "@/context/finance-context";
import { downloadTextFile } from "@/lib/finance/browser-download";
import { generateTransactionsCsv } from "@/lib/finance/export-csv";
import {
  filterAndSortMovementRows,
  makeCardTipoFilter,
  parseCardIdFromTipoFilter,
  type MovementSortOption,
  type MovementTipoFilter,
  type UnifiedMovementRow,
} from "@/lib/finance/movement-sorting";
import {
  formatDateDisplay,
  formatDualMoney,
  formatMoney,
  formatPeriodLabel,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  Installment,
  InstallmentPlan,
  RecurringTemplate,
  Transaction,
  TransactionType,
} from "@/types/finance";

function RecurringTemplateRow({
  template,
  currentFxRate,
  workspaceSavePct = 0,
  onConfirm,
  onEdit,
  onDelete,
}: {
  template: RecurringTemplate;
  currentFxRate: number;
  workspaceSavePct?: number;
  onConfirm: (monto: number, updateBase: boolean, autoSave: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [amountInput, setAmountInput] = useState(String(template.monto));
  const [updateBase, setUpdateBase] = useState(true);
  const [autoSave, setAutoSave] = useState(false);

  useEffect(() => {
    setAmountInput(String(template.monto));
  }, [template.monto]);

  const numeric = Number(amountInput);
  const valid = Number.isFinite(numeric) && numeric > 0;
  const dual = formatDualMoney(
    valid ? numeric : template.monto,
    template.moneda,
    currentFxRate
  );
  const changed = valid && Math.abs(numeric - template.monto) > 0.01;
  const showAutoSaveOption =
    template.tipo === "INGRESO" && workspaceSavePct > 0;
  const autoSaveAmt = valid
    ? template.moneda === "USD"
      ? Number(((numeric * workspaceSavePct) / 100).toFixed(2))
      : Math.round((numeric * workspaceSavePct) / 100)
    : 0;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e2dfd6] bg-white px-3.5 py-2.5 dark:border-[#2a3446] dark:bg-[#11161f]">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
            {template.descripcion}
          </span>
          <Badge
            variant={
              template.tipo === "INGRESO"
                ? "success"
                : template.tipo === "AHORRO"
                  ? "indigo"
                  : template.es_necesario
                    ? "info"
                    : "warning"
            }
          >
            {template.tipo} · {template.moneda}
          </Badge>
        </div>
        <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
          Día habitual {template.dia_habitual} · {dual.secondary}
        </p>
        {showAutoSaveOption && (
          <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-indigo-800 dark:text-indigo-300">
            <input
              type="checkbox"
              checked={autoSave}
              onChange={(e) => setAutoSave(e.target.checked)}
            />
            <span>
              Separar {workspaceSavePct}% a ahorro (
              <strong className="font-mono-num">
                {formatMoney(autoSaveAmt, template.moneda)}
              </strong>
              )
            </span>
          </label>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1 dark:border-[#2a3446] dark:bg-[#171d29]">
          <span className="font-mono-num text-[11px] font-semibold text-[#747b88]">
            {template.moneda}
          </span>
          <input
            type="number"
            min="1"
            step="0.01"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            aria-label={`Monto de ${template.descripcion}`}
            className="font-mono-num w-24 bg-transparent text-right text-xs font-bold text-[#111318] focus:outline-none dark:text-[#f3f4f6]"
          />
        </div>

        {changed && (
          <label className="flex cursor-pointer items-center gap-1 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
            <input
              type="checkbox"
              checked={updateBase}
              onChange={(e) => setUpdateBase(e.target.checked)}
            />
            Actualizar base
          </label>
        )}

        <button
          type="button"
          disabled={!valid}
          onClick={() => valid && onConfirm(numeric, updateBase, autoSave)}
          className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar mes
        </button>

        <button
          type="button"
          onClick={onEdit}
          aria-label={`Editar ${template.descripcion}`}
          className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
          title="Editar plantilla recurrente"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onDelete}
          aria-label={`Eliminar ${template.descripcion}`}
          className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
          title="Dejar de repetir para siempre (elimina la plantilla)"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function TransactionsView() {
  const {
    state,
    activeWorkspace,
    selectedPeriod,
    currentFxRate,
    savingsSummary,
    budgetSummary,
    transactionsTipoFilter,
    setTransactionsTipoFilter,
    transactionsQuadrantFilter,
    setTransactionsQuadrantFilter,
    transactionsCategoryFilter,
    setTransactionsCategoryFilter,
    deleteTransaction,
    deleteInstallmentPlan,
    clearTransactionsBulk,
    updateTransactionFxRate,
    confirmRecurringTemplateForPeriod,
    deleteRecurringTemplate,
    showSuccessToast,
  } = useFinance();

  const [search, setSearch] = useState("");
  const tipoFilter = transactionsTipoFilter;
  const setTipoFilter = setTransactionsTipoFilter;
  const quadrant = transactionsQuadrantFilter;
  const setQuadrant = setTransactionsQuadrantFilter;
  const categoryFilter = transactionsCategoryFilter;
  const setCategoryFilter = setTransactionsCategoryFilter;
  const [currencyFilter, setCurrencyFilter] = useState<"ALL" | "ARS" | "USD">("ALL");
  const [sortBy, setSortBy] = useState<MovementSortOption>("DATE_DESC");
  const [editingFxTxId, setEditingFxTxId] = useState<string | null>(null);
  const [editingFxValue, setEditingFxValue] = useState<string>("");
  const [showRecurringManager, setShowRecurringManager] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [includeCardItemsOnClear, setIncludeCardItemsOnClear] = useState(false);
  const [clearingMonth, setClearingMonth] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Modales de edición y confirmación de borrado
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editingPlan, setEditingPlan] = useState<InstallmentPlan | null>(null);
  const [editingTemplate, setEditingTemplate] = useState<RecurringTemplate | null>(
    null
  );
  const [editingCardTax, setEditingCardTax] = useState<{
    override: CardStatementOverride;
    cardName: string;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const wsCards = useMemo(
    () =>
      state.creditCards
        .filter((c) => c.workspace_id === activeWorkspace.id)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    [state.creditCards, activeWorkspace.id]
  );

  const selectedCardIdInFilter = parseCardIdFromTipoFilter(tipoFilter);
  const effectiveTipoFilter: MovementTipoFilter =
    selectedCardIdInFilter !== null &&
    !wsCards.some((c) => c.id === selectedCardIdInFilter)
      ? "ALL"
      : tipoFilter === "TARJETAS_ALL" && wsCards.length === 0
        ? "ALL"
        : tipoFilter;

  const activeFilterCount =
    (effectiveTipoFilter !== "ALL" ? 1 : 0) +
    (categoryFilter !== "ALL" ? 1 : 0) +
    (quadrant !== "ALL" ? 1 : 0) +
    (currencyFilter !== "ALL" ? 1 : 0) +
    (sortBy !== "DATE_DESC" ? 1 : 0);

  useEffect(() => {
    setShowClearConfirm(false);
    setIncludeCardItemsOnClear(false);
    setMobileActionsOpen(false);
  }, [selectedPeriod, activeWorkspace.id]);

  useEffect(() => {
    if (effectiveTipoFilter !== tipoFilter) {
      setTipoFilter("ALL");
    }
  }, [effectiveTipoFilter, tipoFilter]);

  const catMap = useMemo(
    () => new Map(state.categories.map((c) => [c.id, c])),
    [state.categories]
  );

  const memberMap = useMemo(
    () =>
      new Map(
        state.members
          .filter((m) => m.workspace_id === activeWorkspace.id)
          .map((m) => [m.user_id, m.profile?.nombre ?? "Miembro"])
      ),
    [state.members, activeWorkspace.id]
  );

  const monthTransactions = useMemo(
    () =>
      state.transactions
        .filter(
          (t) =>
            t.workspace_id === activeWorkspace.id &&
            getEffectiveTransactionPeriod(t) === selectedPeriod
        )
        .sort((a, b) => b.fecha.localeCompare(a.fecha)),
    [state.transactions, activeWorkspace.id, selectedPeriod]
  );

  // Plantillas activas del workspace y las que todavía faltan confirmar este mes
  const wsTemplates = useMemo(
    () =>
      state.recurringTemplates.filter(
        (tpl) => tpl.workspace_id === activeWorkspace.id && tpl.activo
      ),
    [state.recurringTemplates, activeWorkspace.id]
  );

  const confirmedTemplateNames = useMemo(
    () => new Set(monthTransactions.map((t) => t.descripcion.trim().toLowerCase())),
    [monthTransactions]
  );

  const cardMap = useMemo(
    () => new Map(state.creditCards.map((c) => [c.id, c])),
    [state.creditCards]
  );

  const monthInstallments = useMemo(() => {
    const wsPlans = new Map(
      state.installmentPlans
        .filter((p) => p.workspace_id === activeWorkspace.id)
        .map((p) => [p.id, p])
    );
    const list: Array<{
      inst: Installment;
      plan: InstallmentPlan;
      cardName: string;
    }> = [];
    for (const inst of state.installments) {
      if (inst.periodo_resumen !== selectedPeriod) continue;
      const plan = wsPlans.get(inst.plan_id);
      if (!plan) continue;
      const cardName = cardMap.get(plan.card_id)?.nombre ?? "Tarjeta";
      list.push({ inst, plan, cardName });
    }
    return list.sort((a, b) =>
      b.plan.fecha_compra.localeCompare(a.plan.fecha_compra)
    );
  }, [state.installmentPlans, state.installments, activeWorkspace.id, selectedPeriod, cardMap]);

  const monthCardTaxes = useMemo(
    () =>
      state.cardStatementOverrides
        .filter(
          (o) =>
            o.workspace_id === activeWorkspace.id &&
            o.periodo === selectedPeriod &&
            o.impuestos_resumen_ars > 0
        )
        .map((ov) => ({
          ov,
          cardName: cardMap.get(ov.card_id)?.nombre ?? "Tarjeta",
        })),
    [state.cardStatementOverrides, activeWorkspace.id, selectedPeriod, cardMap]
  );

  const periodCardPlanCount = useMemo(
    () => new Set(monthInstallments.map((item) => item.plan.id)).size,
    [monthInstallments]
  );

  const periodCardTaxCount = monthCardTaxes.length;

  const hasCardItemsToClear =
    periodCardPlanCount > 0 || periodCardTaxCount > 0;

  const totalMonthItems =
    monthTransactions.length + monthInstallments.length + monthCardTaxes.length;

  const hasAnythingToClear = totalMonthItems > 0;

  const pendingTemplates = useMemo(
    () =>
      wsTemplates.filter(
        (tpl) => !confirmedTemplateNames.has(tpl.descripcion.trim().toLowerCase())
      ),
    [wsTemplates, confirmedTemplateNames]
  );

  const allMonthRows = useMemo<UnifiedMovementRow[]>(() => {
    const rows: UnifiedMovementRow[] = [
      ...monthTransactions.map((tx) => ({
        kind: "TRANSACTION" as const,
        id: tx.id,
        sortDate: tx.fecha,
        tx,
      })),
      ...monthInstallments.map(({ inst, plan, cardName }) => ({
        kind: "INSTALLMENT" as const,
        id: `inst-${inst.id}`,
        sortDate: plan.fecha_compra,
        inst,
        plan,
        cardName,
      })),
      ...monthCardTaxes.map(({ ov, cardName }) => ({
        kind: "CARD_TAX" as const,
        id: `tax-${ov.id}`,
        sortDate: ov.fecha_vencimiento_real ?? `${selectedPeriod}-10`,
        ov,
        cardName,
      })),
    ];
    return rows.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  }, [monthTransactions, monthInstallments, monthCardTaxes, selectedPeriod]);

  const filteredRows = useMemo(
    () =>
      filterAndSortMovementRows({
        rows: allMonthRows,
        search,
        tipoFilter: effectiveTipoFilter,
        quadrant,
        categoryFilter,
        currencyFilter,
        sortBy,
        currentFxRate,
      }),
    [
      allMonthRows,
      search,
      effectiveTipoFilter,
      quadrant,
      categoryFilter,
      currencyFilter,
      sortBy,
      currentFxRate,
    ]
  );

  return (
    <div className="space-y-5">
      {/* FIJOS DEL MES PARA CONFIRMAR (Plantillas recurrentes) */}
      {pendingTemplates.length > 0 && (
        <Card className="border-indigo-200 bg-indigo-50/40 dark:border-indigo-800/70 dark:bg-indigo-950/20">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Fijos del mes para confirmar — {formatPeriodLabel(selectedPeriod)} ({pendingTemplates.length})
              </h3>
            </div>
            <p className="text-xs text-[#49505b] dark:text-[#9ca3af]">
              Confirmalos con un clic (podés ajustar el monto si aumentó). El ícono de borrar elimina la plantilla para siempre.
            </p>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingTemplates.map((tpl) => (
              <RecurringTemplateRow
                key={`${tpl.id}-${selectedPeriod}`}
                template={tpl}
                currentFxRate={currentFxRate}
                workspaceSavePct={activeWorkspace.pct_ahorro}
                onConfirm={(monto, updateBase, autoSave) =>
                  confirmRecurringTemplateForPeriod({
                    templateId: tpl.id,
                    period: selectedPeriod,
                    customMonto: monto,
                    updateBaseAmount: updateBase,
                    autoSavePct: autoSave ? activeWorkspace.pct_ahorro : undefined,
                    autoSaveAllocMode:
                      savingsSummary.porcentajeTotalAsignado > 0
                        ? "AUTO_PCT"
                        : "UNASSIGNED",
                  })
                }
                onEdit={() => setEditingTemplate(tpl)}
                onDelete={() =>
                  setPendingDelete({
                    title: "¿Dejar de repetir este fijo?",
                    description: `Se eliminará la plantilla «${tpl.descripcion}» (${formatMoney(tpl.monto, tpl.moneda)}). No volverá a aparecer en próximos meses y no borra los movimientos ya guardados.`,
                    confirmLabel: "Dejar de repetir",
                    onConfirm: () => deleteRecurringTemplate(tpl.id),
                  })
                }
              />
            ))}
          </CardContent>
        </Card>
      )}

      {/* LIBRO DIARIO DE MOVIMIENTOS */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-bold text-[#111318] sm:text-lg dark:text-[#f3f4f6]">
                Movimientos del período ({filteredRows.length})
              </h2>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Espacio: {activeWorkspace.nombre} / {formatPeriodLabel(selectedPeriod)}
              </p>
            </div>

            {/* ACCIONES DESKTOP (INTACTO) */}
            <div className="hidden sm:flex sm:flex-wrap sm:items-center sm:gap-2">
              {wsTemplates.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowRecurringManager(!showRecurringManager)}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    showRecurringManager
                      ? "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
                      : "border-[#e2dfd6] bg-white text-[#49505b] hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" />
                  Recurrentes activos ({wsTemplates.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const csv = generateTransactionsCsv({
                    transactions: state.transactions.filter(
                      (t) => t.workspace_id === activeWorkspace.id
                    ),
                    installmentItems: budgetSummary.gastosDelMes,
                    categories: state.categories,
                    period: selectedPeriod,
                  });
                  downloadTextFile(
                    `movimientos-${activeWorkspace.tipo.toLowerCase()}-${selectedPeriod}.csv`,
                    csv,
                    "text/csv"
                  );
                }}
                className="flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] transition hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                title="Exportar movimientos a CSV"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar CSV
              </button>
              <ReconcileLaunchButton
                source="MERCADO_PAGO"
                label="Importar PDF / Excel"
              />
              {hasAnythingToClear && (
                <button
                  type="button"
                  onClick={() => {
                    if (!showClearConfirm) {
                      setIncludeCardItemsOnClear(hasCardItemsToClear);
                      setShowClearConfirm(true);
                    } else {
                      setShowClearConfirm(false);
                    }
                  }}
                  className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    showClearConfirm
                      ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                      : "border-[#e2dfd6] bg-white text-[#747b88] hover:border-rose-200 hover:bg-rose-50/70 hover:text-rose-700 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af] dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                  }`}
                  title="Borrar en lote los movimientos cargados en este período"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Limpiar mes
                </button>
              )}
            </div>

            {/* ACCIONES MOBILE: IMPORTAR + MENÚ ⋯ */}
            <div className="relative flex items-center gap-2 sm:hidden">
              <ReconcileLaunchButton
                source="MERCADO_PAGO"
                label="Importar PDF / Excel"
                className="flex-1"
              />
              <button
                type="button"
                onClick={() => setMobileActionsOpen((v) => !v)}
                aria-label="Más acciones de movimientos"
                aria-expanded={mobileActionsOpen}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                  mobileActionsOpen
                    ? "border-[#111318] bg-[#111318] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0a0d12]"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {mobileActionsOpen && (
                <div className="absolute top-11 right-0 z-20 w-56 space-y-1 rounded-2xl border border-[#e2dfd6] bg-white p-1.5 shadow-xl dark:border-[#2a3446] dark:bg-[#11161f]">
                  {wsTemplates.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowRecurringManager((v) => !v);
                        setMobileActionsOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#111318] hover:bg-[#f5f4f0] dark:text-[#f3f4f6] dark:hover:bg-[#171d29]"
                    >
                      <Repeat className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                      Recurrentes activos ({wsTemplates.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const csv = generateTransactionsCsv({
                        transactions: state.transactions.filter(
                          (t) => t.workspace_id === activeWorkspace.id
                        ),
                        installmentItems: budgetSummary.gastosDelMes,
                        categories: state.categories,
                        period: selectedPeriod,
                      });
                      downloadTextFile(
                        `movimientos-${activeWorkspace.tipo.toLowerCase()}-${selectedPeriod}.csv`,
                        csv,
                        "text/csv"
                      );
                      setMobileActionsOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#111318] hover:bg-[#f5f4f0] dark:text-[#f3f4f6] dark:hover:bg-[#171d29]"
                  >
                    <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Exportar CSV
                  </button>
                  {hasAnythingToClear && (
                    <button
                      type="button"
                      onClick={() => {
                        setIncludeCardItemsOnClear(hasCardItemsToClear);
                        setShowClearConfirm(true);
                        setMobileActionsOpen(false);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Limpiar mes...
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {showClearConfirm && hasAnythingToClear && (
            <div className="space-y-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs dark:border-rose-900/60 dark:bg-rose-950/25">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-bold text-rose-950 dark:text-rose-200">
                    ¿Limpiar {formatPeriodLabel(selectedPeriod)} en {activeWorkspace.nombre}?
                  </p>
                  <p className="text-[#49505b] dark:text-[#d1d5db]">
                    Hay{" "}
                    <strong className="font-mono-num">
                      {monthTransactions.length}
                    </strong>{" "}
                    movimiento{monthTransactions.length === 1 ? "" : "s"}
                    {monthInstallments.length > 0 && (
                      <>
                        ,{" "}
                        <strong className="font-mono-num">
                          {monthInstallments.length}
                        </strong>{" "}
                        cuota{monthInstallments.length === 1 ? "" : "s"} de tarjeta
                      </>
                    )}
                    {monthCardTaxes.length > 0 && (
                      <>
                        {" "}
                        y{" "}
                        <strong className="font-mono-num">
                          {monthCardTaxes.length}
                        </strong>{" "}
                        impuesto{monthCardTaxes.length === 1 ? "" : "s"} de resumen
                      </>
                    )}{" "}
                    en este mes. No afecta tus plantillas recurrentes ni otros meses.
                  </p>
                </div>
              </div>

              {hasCardItemsToClear && (
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-rose-200/80 bg-white/80 px-2.5 py-2 text-[11px] font-medium text-[#111318] dark:border-rose-900/50 dark:bg-[#11161f]/70 dark:text-[#f3f4f6]">
                  <input
                    type="checkbox"
                    checked={includeCardItemsOnClear}
                    onChange={(e) => setIncludeCardItemsOnClear(e.target.checked)}
                  />
                  <span>
                    Incluir cuotas e impuestos de tarjeta de este mes (
                    {periodCardPlanCount} plan{periodCardPlanCount === 1 ? "" : "es"}
                    {periodCardTaxCount > 0
                      ? ` y ${periodCardTaxCount} ajuste${periodCardTaxCount === 1 ? "" : "s"} de impuestos`
                      : ""}
                    )
                  </span>
                </label>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowClearConfirm(false);
                    setIncludeCardItemsOnClear(false);
                  }}
                  className="rounded-lg border border-[#e2dfd6] bg-white px-3 py-1.5 font-semibold text-[#49505b] hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                >
                  Cancelar
                </button>
                {filteredRows.length > 0 && filteredRows.length < totalMonthItems && (
                  <button
                    type="button"
                    disabled={clearingMonth}
                    onClick={async () => {
                      setClearingMonth(true);
                      try {
                        const res = await clearTransactionsBulk({
                          transactionIds: filteredRows
                            .filter((r) => r.kind === "TRANSACTION")
                            .map((r) => r.tx.id),
                          planIds: Array.from(
                            new Set(
                              filteredRows
                                .filter((r) => r.kind === "INSTALLMENT")
                                .map((r) => r.plan.id)
                            )
                          ),
                          overrideIds: filteredRows
                            .filter((r) => r.kind === "CARD_TAX")
                            .map((r) => r.ov.id),
                        });
                        setShowClearConfirm(false);
                        setIncludeCardItemsOnClear(false);
                        showSuccessToast({
                          message: `Se borraron ${res.deletedTransactions} movimiento(s)${res.deletedPlans > 0 ? ` y ${res.deletedPlans} plan(es) de tarjeta` : ""} filtrados de ${formatPeriodLabel(selectedPeriod)}.`,
                        });
                      } finally {
                        setClearingMonth(false);
                      }
                    }}
                    className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-[#11161f] dark:text-rose-300"
                  >
                    Borrar solo {filteredRows.length} filtrados
                  </button>
                )}
                <button
                  type="button"
                  disabled={
                    clearingMonth ||
                    (monthTransactions.length === 0 && !includeCardItemsOnClear)
                  }
                  onClick={async () => {
                    setClearingMonth(true);
                    try {
                      const res = await clearTransactionsBulk({
                        transactionIds: monthTransactions.map((t) => t.id),
                        includePeriodCardItems: includeCardItemsOnClear
                          ? { period: selectedPeriod }
                          : undefined,
                      });
                      setShowClearConfirm(false);
                      setIncludeCardItemsOnClear(false);
                      const cardNote =
                        res.deletedPlans > 0
                          ? ` y ${res.deletedPlans} plan(es) de tarjeta`
                          : includeCardItemsOnClear
                            ? " e ítems de tarjeta"
                            : "";
                      showSuccessToast({
                        message: `Se limpiaron ${res.deletedTransactions} movimiento(s)${cardNote} de ${formatPeriodLabel(selectedPeriod)}.`,
                      });
                    } finally {
                      setClearingMonth(false);
                    }
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {clearingMonth
                    ? "Borrando..."
                    : `Borrar todo el mes (${monthTransactions.length + (includeCardItemsOnClear ? monthInstallments.length + monthCardTaxes.length : 0)})`}
                </button>
              </div>
            </div>
          )}
          {showRecurringManager && wsTemplates.length > 0 && (
            <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-800/60 dark:bg-indigo-950/20">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Plantillas recurrentes activas ({wsTemplates.length})
                </p>
                <span className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                  Si dejás de repetir una plantilla, no vuelve a aparecer en próximos meses (no borra lo ya guardado).
                </span>
              </div>
              <div className="space-y-1.5">
                {wsTemplates.map((tpl) => {
                  const confirmed = confirmedTemplateNames.has(
                    tpl.descripcion.trim().toLowerCase()
                  );
                  return (
                    <div
                      key={tpl.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          {tpl.descripcion}
                        </span>
                        <Badge variant={confirmed ? "success" : "warning"}>
                          {confirmed ? "Confirmado este mes" : "Pendiente"}
                        </Badge>
                        <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {formatMoney(tpl.monto, tpl.moneda)} · Día {tpl.dia_habitual}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingTemplate(tpl)}
                          aria-label={`Editar plantilla ${tpl.descripcion}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                        >
                          <Pencil className="h-3 w-3" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              title: "¿Dejar de repetir este fijo?",
                              description: `Se eliminará la plantilla «${tpl.descripcion}» (${formatMoney(tpl.monto, tpl.moneda)}). No volverá a aparecer en próximos meses y no borra los movimientos ya guardados.`,
                              confirmLabel: "Dejar de repetir",
                              onConfirm: () => deleteRecurringTemplate(tpl.id),
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300"
                        >
                          <Trash2 className="h-3 w-3" /> Dejar de repetir
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="space-y-2 sm:grid sm:grid-cols-2 sm:gap-2.5 sm:space-y-0 lg:grid-cols-3">
            <div className="flex items-center gap-2 sm:col-span-2 sm:block lg:col-span-1">
              <div className="relative flex-1">
                <Search className="absolute top-2.5 left-3 h-4 w-4 text-[#747b88] dark:text-[#6b7280]" />
                <input
                  type="text"
                  placeholder="Buscar descripción..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2 pr-3 pl-9 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
                />
              </div>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:hidden ${
                  mobileFiltersOpen || activeFilterCount > 0
                    ? "border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
                    : "border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filtros
                {activeFilterCount > 0 && (
                  <span className="font-mono-num rounded-full bg-indigo-600 px-1.5 py-0.2 text-[10px] text-white dark:bg-indigo-400 dark:text-[#0a0d12]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            <div
              className={`${
                mobileFiltersOpen ? "grid" : "hidden"
              } grid-cols-2 gap-2 sm:contents`}
            >
              <select
                value={effectiveTipoFilter}
                aria-label="Filtrar por tipo de movimiento o tarjeta"
                onChange={(e) =>
                  setTipoFilter(e.target.value as MovementTipoFilter)
                }
                className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] lg:order-2 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <option value="ALL">Todos los tipos</option>
                <optgroup label="Por tipo">
                  <option value="CUOTAS">Solo Cuotas</option>
                  <option value="INGRESO">Solo Ingresos</option>
                  <option value="EGRESO">Solo Gastos (Egresos)</option>
                  <option value="AHORRO">Solo Ahorro / Inversión</option>
                </optgroup>
                {wsCards.length > 0 && (
                  <optgroup label="Por tarjeta">
                    <option value="TARJETAS_ALL">Todas las tarjetas</option>
                    {wsCards.map((card) => (
                      <option
                        key={card.id}
                        value={makeCardTipoFilter(card.id)}
                      >
                        {card.nombre}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>

              <select
                value={currencyFilter}
                aria-label="Filtrar por moneda"
                onChange={(e) =>
                  setCurrencyFilter(e.target.value as "ALL" | "ARS" | "USD")
                }
                className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] lg:order-5 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <option value="ALL">Todas las monedas</option>
                <option value="ARS">Pesos (ARS)</option>
                <option value="USD">Dólares (USD)</option>
              </select>

              <select
                value={categoryFilter}
                aria-label="Filtrar por categoría"
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="col-span-2 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] sm:col-span-1 lg:order-3 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                <option value="ALL">Todas las categorías</option>
                <option value="GENERAL">General / Sin categoría</option>
                {state.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>

              <div className="col-span-2 flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 sm:col-span-1 lg:order-4 dark:border-[#2a3446] dark:bg-[#171d29]">
                <Filter className="h-3.5 w-3.5 shrink-0 text-[#747b88] dark:text-[#9ca3af]" />
                <select
                  value={quadrant}
                  aria-label="Filtrar por cuadrante"
                  onChange={(e) => setQuadrant(e.target.value as QuadrantFilter)}
                  className="w-full bg-transparent py-2 text-xs font-semibold text-[#111318] focus:outline-none dark:text-[#f3f4f6]"
                >
                  <option value="ALL" className="dark:bg-[#11161f]">
                    Todos los cuadrantes 2×2
                  </option>
                  <option value="FIJO_NECESARIO" className="dark:bg-[#11161f]">
                    Fijo Necesario
                  </option>
                  <option value="VAR_NECESARIO" className="dark:bg-[#11161f]">
                    Variable Necesario
                  </option>
                  <option value="FIJO_EVITABLE" className="dark:bg-[#11161f]">
                    Fijo Evitable
                  </option>
                  <option value="VAR_EVITABLE" className="dark:bg-[#11161f]">
                    Variable Evitable
                  </option>
                </select>
              </div>

              <div className="col-span-2 flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 sm:col-span-2 lg:col-span-1 lg:order-6 dark:border-[#2a3446] dark:bg-[#171d29]">
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-[#747b88] dark:text-[#9ca3af]" />
                <select
                  value={sortBy}
                  aria-label="Ordenar movimientos"
                  onChange={(e) => setSortBy(e.target.value as MovementSortOption)}
                  className="w-full bg-transparent py-2 text-xs font-semibold text-[#111318] focus:outline-none dark:text-[#f3f4f6]"
                >
                  <option value="DATE_DESC" className="dark:bg-[#11161f]">
                    Ordenar: Más recientes
                  </option>
                  <option value="DATE_ASC" className="dark:bg-[#11161f]">
                    Ordenar: Más antiguos
                  </option>
                  <option value="AMOUNT_DESC" className="dark:bg-[#11161f]">
                    Ordenar: Mayor monto
                  </option>
                  <option value="AMOUNT_ASC" className="dark:bg-[#11161f]">
                    Ordenar: Menor monto
                  </option>
                  <option value="INSTALLMENTS_FIRST" className="dark:bg-[#11161f]">
                    Ordenar: Cuotas primero
                  </option>
                </select>
              </div>
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#e2dfd6] py-10 text-center text-sm text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
              No hay movimientos que coincidan con los filtros en este período.
            </div>
          ) : (
            <div className="divide-y divide-[#e2dfd6] rounded-xl border border-[#e2dfd6] bg-[#faf9f6]/60 dark:divide-[#1f2735] dark:border-[#1f2735] dark:bg-[#0d1118]/60">
              {filteredRows.map((row) => {
                if (row.kind === "INSTALLMENT") {
                  const { inst, plan, cardName } = row;
                  const cat = plan.category_id ? catMap.get(plan.category_id) : null;
                  const payer = memberMap.get(plan.paid_by_user_id);
                  const dual = formatDualMoney(
                    inst.monto_cuota,
                    plan.moneda,
                    inst.fx_rate_snapshot ?? currentFxRate
                  );
                  return (
                    <div
                      key={row.id}
                      className="flex flex-col gap-1.5 px-3.5 py-3 transition hover:bg-white sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 dark:hover:bg-[#171d29]/80"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2 sm:justify-start">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <span className="line-clamp-2 text-sm font-semibold leading-snug text-[#111318] sm:truncate dark:text-[#f3f4f6]">
                              {plan.descripcion}
                            </span>
                            <div className="hidden sm:inline-flex sm:items-center sm:gap-2">
                              <Badge variant="indigo">
                                {plan.cantidad_cuotas > 1
                                  ? `Cuota ${inst.numero_cuota}/${plan.cantidad_cuotas}`
                                  : "Tarjeta 1 pago"}
                              </Badge>
                              <ExpenseClassificationBadge
                                esFijo={Boolean(plan.es_fijo)}
                                esNecesario={plan.es_necesario}
                              />
                            </div>
                          </div>
                          <div className="shrink-0 text-right sm:hidden">
                            <span className="font-mono-num block text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                              -{dual.primary}
                            </span>
                            <span className="font-mono-num block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                              {dual.secondary}
                            </span>
                          </div>
                        </div>

                        <p className="mt-0.5 text-[11px] text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
                          <span className="font-mono-num">
                            {formatDateDisplay(plan.fecha_compra)}
                          </span>{" "}
                          ·{" "}
                          {cat?.nombre ?? "General"} · Tarjeta {cardName}
                          {activeWorkspace.tipo === "SHARED" && payer
                            ? ` · Pagó ${payer}`
                            : ""}
                          {" · "}
                          {inst.estado === "PAGADA" ? "Pagada" : "Pendiente"}
                        </p>

                        <div className="mt-1 flex items-center justify-between gap-2 sm:hidden">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="indigo">
                              {plan.cantidad_cuotas > 1
                                ? `Cuota ${inst.numero_cuota}/${plan.cantidad_cuotas}`
                                : "1 pago"}
                            </Badge>
                            <ExpenseClassificationBadge
                              compact
                              esFijo={Boolean(plan.es_fijo)}
                              esNecesario={plan.es_necesario}
                            />
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingPlan(plan)}
                              aria-label={`Editar ${plan.descripcion}`}
                              className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                              title="Editar compra en tarjeta"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  title: "¿Eliminar compra en tarjeta?",
                                  description:
                                    plan.cantidad_cuotas > 1
                                      ? `Se eliminará «${plan.descripcion}» (${formatMoney(plan.monto_total, plan.moneda)}) junto con sus ${plan.cantidad_cuotas} cuotas asociadas.`
                                      : `Se eliminará «${plan.descripcion}» (${formatMoney(plan.monto_total, plan.moneda)}) del resumen de ${cardName}.`,
                                  onConfirm: () => deleteInstallmentPlan(plan.id),
                                })
                              }
                              aria-label={`Eliminar ${plan.descripcion}`}
                              className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                              title="Eliminar compra/plan de tarjeta (todas sus cuotas)"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="hidden items-center gap-2 sm:flex">
                        <div className="mr-1 text-right">
                          <span className="font-mono-num block text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                            -{dual.primary}
                          </span>
                          <span className="font-mono-num block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {dual.secondary}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingPlan(plan)}
                          aria-label={`Editar ${plan.descripcion}`}
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                          title="Editar compra en tarjeta"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              title: "¿Eliminar compra en tarjeta?",
                              description:
                                plan.cantidad_cuotas > 1
                                  ? `Se eliminará «${plan.descripcion}» (${formatMoney(plan.monto_total, plan.moneda)}) junto con sus ${plan.cantidad_cuotas} cuotas asociadas.`
                                  : `Se eliminará «${plan.descripcion}» (${formatMoney(plan.monto_total, plan.moneda)}) del resumen de ${cardName}.`,
                              onConfirm: () => deleteInstallmentPlan(plan.id),
                            })
                          }
                          aria-label={`Eliminar ${plan.descripcion}`}
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          title="Eliminar compra/plan de tarjeta (todas sus cuotas)"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                }

                if (row.kind === "CARD_TAX") {
                  const { ov, cardName } = row;
                  const dual = formatDualMoney(
                    ov.impuestos_resumen_ars,
                    "ARS",
                    currentFxRate
                  );
                  return (
                    <div
                      key={row.id}
                      className="flex flex-col gap-1.5 px-3.5 py-3 transition hover:bg-white sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 dark:hover:bg-[#171d29]/80"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2 sm:justify-start">
                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                            <span className="line-clamp-2 text-sm font-semibold leading-snug text-[#111318] sm:truncate dark:text-[#f3f4f6]">
                              Impuestos y cargos resumen ({cardName})
                            </span>
                            <div className="hidden sm:inline-flex">
                              <Badge variant="info">Fijo · Necesario</Badge>
                            </div>
                          </div>
                          <div className="shrink-0 text-right sm:hidden">
                            <span className="font-mono-num block text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                              -{dual.primary}
                            </span>
                            <span className="font-mono-num block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                              {dual.secondary}
                            </span>
                          </div>
                        </div>

                        <p className="mt-0.5 text-[11px] text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
                          <span className="font-mono-num">
                            {formatDateDisplay(row.sortDate)}
                          </span>{" "}
                          · Resumen tarjeta {cardName}
                        </p>

                        <div className="mt-1 flex items-center justify-between gap-2 sm:hidden">
                          <Badge variant="info">Fijo · Necesario</Badge>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCardTax({ override: ov, cardName })
                              }
                              aria-label={`Editar impuestos de ${cardName}`}
                              className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                              title="Editar impuestos del resumen"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingDelete({
                                  title: "¿Eliminar impuestos del resumen?",
                                  description: `Se eliminarán los impuestos y cargos del resumen de ${cardName} (${formatMoney(ov.impuestos_resumen_ars, "ARS")}).`,
                                  onConfirm: async () => {
                                    await clearTransactionsBulk({
                                      transactionIds: [],
                                      overrideIds: [ov.id],
                                    });
                                  },
                                })
                              }
                              aria-label={`Eliminar impuestos de ${cardName}`}
                              className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                              title="Eliminar ajuste de impuestos del resumen"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="hidden items-center gap-2 sm:flex">
                        <div className="mr-1 text-right">
                          <span className="font-mono-num block text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                            -{dual.primary}
                          </span>
                          <span className="font-mono-num block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {dual.secondary}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditingCardTax({ override: ov, cardName })
                          }
                          aria-label={`Editar impuestos de ${cardName}`}
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                          title="Editar impuestos del resumen"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              title: "¿Eliminar impuestos del resumen?",
                              description: `Se eliminarán los impuestos y cargos del resumen de ${cardName} (${formatMoney(ov.impuestos_resumen_ars, "ARS")}).`,
                              onConfirm: async () => {
                                await clearTransactionsBulk({
                                  transactionIds: [],
                                  overrideIds: [ov.id],
                                });
                              },
                            })
                          }
                          aria-label={`Eliminar impuestos de ${cardName}`}
                          className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          title="Eliminar ajuste de impuestos del resumen"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                }

                const tx = row.tx;
                const cat = tx.category_id ? catMap.get(tx.category_id) : null;
                const payer = memberMap.get(tx.paid_by_user_id);
                const dual = formatDualMoney(
                  tx.monto,
                  tx.moneda,
                  tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : currentFxRate
                );
                const effPeriod = getEffectiveTransactionPeriod(tx);
                const differsFromCalendar = effPeriod !== tx.fecha.slice(0, 7);

                const renderTxBadges = (compactMobile: boolean) => (
                  <>
                    {tx.tipo === "EGRESO" ? (
                      <ExpenseClassificationBadge
                        compact={compactMobile}
                        esFijo={tx.es_fijo}
                        esNecesario={tx.es_necesario}
                      />
                    ) : (
                      <Badge
                        variant={tx.tipo === "INGRESO" ? "success" : "indigo"}
                      >
                        {tx.tipo === "INGRESO" ? "Ingreso" : "Ahorro/Inv."}
                      </Badge>
                    )}
                    {differsFromCalendar && (
                      <Badge variant="default">
                        <CalendarClock className="h-3 w-3" /> Imputa {formatPeriodLabel(effPeriod)}
                      </Badge>
                    )}
                    {tx.estado === "PENDIENTE" && (
                      <Badge variant="warning">Pendiente</Badge>
                    )}
                    {tx.estado_reintegro === "PENDIENTE" && (
                      <Badge variant="indigo">
                        Reintegro{" "}
                        {tx.modo_reintegro === "DESDE_POZO" ? "Pozo" : "Pareja"}
                      </Badge>
                    )}
                  </>
                );

                return (
                  <div
                    key={tx.id}
                    className="flex flex-col gap-1.5 px-3.5 py-3 transition hover:bg-white sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 dark:hover:bg-[#171d29]/80"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2 sm:justify-start">
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                          <span className="line-clamp-2 text-sm font-semibold leading-snug text-[#111318] sm:truncate dark:text-[#f3f4f6]">
                            {tx.descripcion}
                          </span>
                          <div className="hidden sm:inline-flex sm:flex-wrap sm:items-center sm:gap-2">
                            {renderTxBadges(false)}
                          </div>
                        </div>

                        <div className="shrink-0 text-right sm:hidden">
                          <span
                            className={`font-mono-num block text-sm font-bold ${
                              tx.tipo === "INGRESO"
                                ? "text-emerald-700 dark:text-emerald-400"
                                : tx.tipo === "AHORRO"
                                  ? "text-indigo-700 dark:text-indigo-400"
                                  : "text-[#111318] dark:text-[#f3f4f6]"
                            }`}
                          >
                            {tx.tipo === "INGRESO" ? "+" : tx.tipo === "AHORRO" ? "★ " : "-"}
                            {dual.primary}
                          </span>
                          <span className="font-mono-num block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                            {dual.secondary}
                          </span>
                        </div>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#747b88] sm:text-xs dark:text-[#9ca3af]">
                        <span>
                          <span className="font-mono-num">
                            {formatDateDisplay(tx.fecha)}
                          </span>{" "}
                          ·{" "}
                          {cat?.nombre ?? "General"} · {tx.metodo_pago}
                          {activeWorkspace.tipo === "SHARED" && payer
                            ? ` · Pagó ${payer}`
                            : ""}
                        </span>
                        {editingFxTxId === tx.id ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50/70 px-1.5 py-0.5 dark:border-emerald-800 dark:bg-emerald-950/40">
                            <span className="font-mono-num text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                              TC $
                            </span>
                            <input
                              type="number"
                              min="1"
                              step="0.01"
                              value={editingFxValue}
                              onChange={(e) => setEditingFxValue(e.target.value)}
                              aria-label={`Editar tipo de cambio de ${tx.descripcion}`}
                              className="font-mono-num w-20 rounded border border-[#e2dfd6] bg-white px-1.5 py-0.5 text-right text-[11px] font-bold text-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                const parsed = Number(editingFxValue);
                                if (Number.isFinite(parsed) && parsed > 0) {
                                  await updateTransactionFxRate(tx.id, parsed);
                                }
                                setEditingFxTxId(null);
                              }}
                              className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                              title="Guardar tipo de cambio"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingFxTxId(null)}
                              className="rounded p-0.5 text-[#747b88] hover:bg-black/5 dark:text-[#9ca3af] dark:hover:bg-white/10"
                              title="Cancelar edición"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ) : (
                          <>
                            {tx.moneda === "USD" ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFxTxId(tx.id);
                                  setEditingFxValue(
                                    String(
                                      tx.fx_rate_snapshot > 0
                                        ? tx.fx_rate_snapshot
                                        : currentFxRate
                                    )
                                  );
                                }}
                                className="font-mono-num inline-flex items-center gap-1 rounded-md border border-[#e2dfd6] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#49505b] hover:bg-[#f5f4f0] sm:border-transparent sm:bg-transparent sm:px-1 sm:text-xs sm:font-normal sm:text-inherit dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1b2230] sm:dark:border-transparent sm:dark:bg-transparent"
                                title="Editar cotización aplicada a este movimiento"
                              >
                                <span className="hidden sm:inline">· </span>TC ${tx.fx_rate_snapshot.toLocaleString("es-AR")}
                                <Pencil className="h-2.5 w-2.5 opacity-70" />
                              </button>
                            ) : (
                              <span className="font-mono-num hidden sm:inline">
                                · FX ${tx.fx_rate_snapshot}
                              </span>
                            )}
                            {tx.moneda === "USD" &&
                              currentFxRate > 0 &&
                              Math.abs(tx.fx_rate_snapshot - currentFxRate) > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateTransactionFxRate(tx.id, currentFxRate)
                                  }
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                                  title="Aplicar cotización actual del dólar"
                                >
                                  <RefreshCw className="h-2.5 w-2.5" />
                                  Actualizar a ${currentFxRate.toLocaleString("es-AR")}
                                </button>
                              )}
                          </>
                        )}
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2 sm:hidden">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderTxBadges(true)}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingTx(tx)}
                            aria-label={`Editar ${tx.descripcion}`}
                            className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                            title="Editar movimiento"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPendingDelete({
                                title: "¿Eliminar movimiento?",
                                description: `Se eliminará «${tx.descripcion}» (${formatMoney(tx.monto, tx.moneda)}). Esta acción no se puede deshacer.`,
                                onConfirm: () => deleteTransaction(tx.id),
                              })
                            }
                            aria-label={`Eliminar ${tx.descripcion}`}
                            className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                            title="Eliminar movimiento"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="hidden items-center gap-2 sm:flex">
                      <div className="mr-1 text-right">
                        <span
                          className={`font-mono-num block text-sm font-bold ${
                            tx.tipo === "INGRESO"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : tx.tipo === "AHORRO"
                                ? "text-indigo-700 dark:text-indigo-400"
                                : "text-[#111318] dark:text-[#f3f4f6]"
                          }`}
                        >
                          {tx.tipo === "INGRESO" ? "+" : tx.tipo === "AHORRO" ? "★ " : "-"}
                          {dual.primary}
                        </span>
                        <span className="font-mono-num block text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                          {dual.secondary}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setEditingTx(tx)}
                        aria-label={`Editar ${tx.descripcion}`}
                        className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                        title="Editar movimiento"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPendingDelete({
                            title: "¿Eliminar movimiento?",
                            description: `Se eliminará «${tx.descripcion}» (${formatMoney(tx.monto, tx.moneda)}). Esta acción no se puede deshacer.`,
                            onConfirm: () => deleteTransaction(tx.id),
                          })
                        }
                        aria-label={`Eliminar ${tx.descripcion}`}
                        className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                        title="Eliminar movimiento"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <EditTransactionModal
        transaction={editingTx}
        onClose={() => setEditingTx(null)}
      />
      <EditInstallmentPlanModal
        plan={editingPlan}
        onClose={() => setEditingPlan(null)}
      />
      <EditRecurringTemplateModal
        template={editingTemplate}
        onClose={() => setEditingTemplate(null)}
      />
      <EditCardTaxModal
        target={editingCardTax}
        onClose={() => setEditingCardTax(null)}
      />
      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={pendingDelete?.title ?? "¿Eliminar?"}
        description={pendingDelete?.description ?? ""}
        confirmLabel={pendingDelete?.confirmLabel}
        loading={deletingItem}
        onConfirm={async () => {
          if (!pendingDelete) return;
          setDeletingItem(true);
          try {
            await pendingDelete.onConfirm();
            setPendingDelete(null);
          } finally {
            setDeletingItem(false);
          }
        }}
      />
    </div>
  );
}
