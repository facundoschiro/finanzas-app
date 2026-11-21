"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Clock,
  Filter,
  Repeat,
  Search,
  Trash2,
} from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { ReconcileLaunchButton } from "@/components/modals/statement-reconciler-modal";
import { useFinance, type QuadrantFilter } from "@/context/finance-context";
import {
  formatDualMoney,
  formatMoney,
  formatPeriodLabel,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type { RecurringTemplate, TransactionType } from "@/types/finance";

function RecurringTemplateRow({
  template,
  currentFxRate,
  workspaceSavePct = 0,
  onConfirm,
  onDelete,
}: {
  template: RecurringTemplate;
  currentFxRate: number;
  workspaceSavePct?: number;
  onConfirm: (monto: number, updateBase: boolean, autoSave: boolean) => void;
  onDelete: () => void;
}) {
  const [amountInput, setAmountInput] = useState(String(template.monto));
  const [updateBase, setUpdateBase] = useState(true);
  const [autoSave, setAutoSave] = useState(false);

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
          onClick={onDelete}
          className="rounded-lg p-1.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
          title="Eliminar plantilla recurrente"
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
    transactionsQuadrantFilter,
    setTransactionsQuadrantFilter,
    toggleTransactionNecesario,
    deleteTransaction,
    confirmPendingTransaction,
    confirmRecurringTemplateForPeriod,
    deleteRecurringTemplate,
  } = useFinance();

  const [search, setSearch] = useState("");
  const [tipoFilter, setTipoFilter] = useState<"ALL" | TransactionType>("ALL");
  const quadrant = transactionsQuadrantFilter;
  const setQuadrant = setTransactionsQuadrantFilter;
  const [currencyFilter, setCurrencyFilter] = useState<"ALL" | "ARS" | "USD">("ALL");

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

  // Plantillas fijas del workspace que todavía no fueron confirmadas este mes
  const pendingTemplates = useMemo(() => {
    const confirmedNames = new Set(
      monthTransactions.map((t) => t.descripcion.trim().toLowerCase())
    );
    return state.recurringTemplates.filter(
      (tpl) =>
        tpl.workspace_id === activeWorkspace.id &&
        tpl.activo &&
        !confirmedNames.has(tpl.descripcion.trim().toLowerCase())
    );
  }, [state.recurringTemplates, activeWorkspace.id, monthTransactions]);

  const pendingRecurring = monthTransactions.filter(
    (t) => t.estado === "PENDIENTE"
  );

  const filtered = useMemo(() => {
    return monthTransactions.filter((t) => {
      if (
        search.trim() &&
        !t.descripcion.toLowerCase().includes(search.trim().toLowerCase())
      ) {
        return false;
      }
      if (tipoFilter !== "ALL" && t.tipo !== tipoFilter) return false;
      if (currencyFilter !== "ALL" && t.moneda !== currencyFilter) return false;

      if (quadrant !== "ALL") {
        if (t.tipo !== "EGRESO") return false;
        if (quadrant === "FIJO_NECESARIO" && !(t.es_fijo && t.es_necesario))
          return false;
        if (quadrant === "FIJO_EVITABLE" && !(t.es_fijo && !t.es_necesario))
          return false;
        if (quadrant === "VAR_NECESARIO" && !(!t.es_fijo && t.es_necesario))
          return false;
        if (quadrant === "VAR_EVITABLE" && !(!t.es_fijo && !t.es_necesario))
          return false;
      }
      return true;
    });
  }, [monthTransactions, search, tipoFilter, quadrant, currencyFilter]);

  return (
    <div className="space-y-5">
      {/* PLANTILLAS RECURRENTES PENDIENTES DEL PERÍODO (Sueldo en USD + Gastos Fijos) */}
      {pendingTemplates.length > 0 && (
        <Card className="border-indigo-200 bg-indigo-50/40 dark:border-indigo-800/70 dark:bg-indigo-950/20">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                Plantillas recurrentes pendientes para {formatPeriodLabel(selectedPeriod)} ({pendingTemplates.length})
              </h3>
            </div>
            <p className="text-xs text-[#49505b] dark:text-[#9ca3af]">
              Confirmalas con un clic o ajustá el monto si cambió por inflación (se muestra su equivalente en la otra moneda en vivo).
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
                onDelete={() => deleteRecurringTemplate(tpl.id)}
              />
            ))}
          </CardContent>
        </Card>
      )}

      {/* PENDIENTES DE CONFIRMAR (Pre-cargados el día 1) */}
      {pendingRecurring.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-800/70 dark:bg-amber-950/25">
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              <h3 className="text-sm font-bold text-amber-950 dark:text-amber-200">
                Gastos fijos pendientes de confirmar ({pendingRecurring.length})
              </h3>
            </div>
            <p className="text-xs text-amber-800 dark:text-amber-300/90">
              Confirmalos cuando se debiten de tu cuenta.
            </p>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingRecurring.map((tx) => (
              <div
                key={tx.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5 dark:border-amber-900/60 dark:bg-[#11161f]"
              >
                <div>
                  <p className="text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                    {tx.descripcion}
                  </p>
                  <p className="font-mono-num text-xs text-[#747b88] dark:text-[#9ca3af]">
                    {tx.fecha} · {tx.metodo_pago}
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(tx.monto, tx.moneda)}
                  </span>
                  <button
                    type="button"
                    onClick={() => confirmPendingTransaction(tx.id)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar
                  </button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* LIBRO DIARIO DE MOVIMIENTOS */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
                Movimientos del período ({filtered.length})
              </h2>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Espacio: {activeWorkspace.nombre} / {selectedPeriod}
              </p>
            </div>
            <ReconcileLaunchButton
              source="MERCADO_PAGO"
              label="Importar PDF / Resumen MP"
            />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-[#747b88] dark:text-[#6b7280]" />
              <input
                type="text"
                placeholder="Buscar descripción..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2 pr-3 pl-9 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
              />
            </div>

            <select
              value={tipoFilter}
              onChange={(e) =>
                setTipoFilter(e.target.value as "ALL" | TransactionType)
              }
              className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="ALL">Todos los tipos</option>
              <option value="INGRESO">Solo Ingresos</option>
              <option value="EGRESO">Solo Gastos (Egresos)</option>
              <option value="AHORRO">Solo Ahorro / Inversión</option>
            </select>

            <div className="flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 dark:border-[#2a3446] dark:bg-[#171d29]">
              <Filter className="h-3.5 w-3.5 text-[#747b88] dark:text-[#9ca3af]" />
              <select
                value={quadrant}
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

            <select
              value={currencyFilter}
              onChange={(e) =>
                setCurrencyFilter(e.target.value as "ALL" | "ARS" | "USD")
              }
              className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            >
              <option value="ALL">Todas las monedas</option>
              <option value="ARS">Pesos (ARS)</option>
              <option value="USD">Dólares (USD)</option>
            </select>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#e2dfd6] py-10 text-center text-sm text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
              No hay movimientos que coincidan con los filtros en este período.
            </div>
          ) : (
            <div className="divide-y divide-[#e2dfd6] rounded-xl border border-[#e2dfd6] bg-[#faf9f6]/60 dark:divide-[#1f2735] dark:border-[#1f2735] dark:bg-[#0d1118]/60">
              {filtered.map((tx) => {
                const cat = tx.category_id ? catMap.get(tx.category_id) : null;
                const payer = memberMap.get(tx.paid_by_user_id);
                const dual = formatDualMoney(
                  tx.monto,
                  tx.moneda,
                  tx.fx_rate_snapshot > 0 ? tx.fx_rate_snapshot : currentFxRate
                );
                const effPeriod = getEffectiveTransactionPeriod(tx);
                const differsFromCalendar = effPeriod !== tx.fecha.slice(0, 7);

                return (
                  <div
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-white dark:hover:bg-[#171d29]/80"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          {tx.descripcion}
                        </span>
                        <Badge
                          variant={
                            tx.tipo === "INGRESO"
                              ? "success"
                              : tx.tipo === "AHORRO"
                                ? "indigo"
                                : tx.es_necesario
                                  ? "info"
                                  : "warning"
                          }
                        >
                          {tx.tipo === "INGRESO"
                            ? "Ingreso"
                            : tx.tipo === "AHORRO"
                              ? "Ahorro/Inv."
                              : `${tx.es_fijo ? "Fijo" : "Var"} · ${tx.es_necesario ? "Necesario" : "Evitable"}`}
                        </Badge>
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
                            {tx.modo_reintegro === "DESDE_POZO"
                              ? "Pozo"
                              : "Pareja"}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
                        <span className="font-mono-num">{tx.fecha}</span> ·{" "}
                        {cat?.nombre ?? "General"} · {tx.metodo_pago}
                        {activeWorkspace.tipo === "SHARED" && payer
                          ? ` · Pagó ${payer}`
                          : ""}
                        <span className="font-mono-num">
                          {" "}
                          · FX ${tx.fx_rate_snapshot}
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right">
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

                      {tx.tipo === "EGRESO" && (
                        <button
                          type="button"
                          onClick={() => toggleTransactionNecesario(tx.id)}
                          className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1f2735]"
                        >
                          {tx.es_necesario ? "A Evitable" : "A Necesario"}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => deleteTransaction(tx.id)}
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
    </div>
  );
}
