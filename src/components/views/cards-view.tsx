"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard as CardIcon,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { EditInstallmentPlanModal } from "@/components/modals/edit-modals";
import { ReconcileLaunchButton } from "@/components/modals/statement-reconciler-modal";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  ConfirmDeleteModal,
  DateInput,
  ExpenseClassificationBadge,
} from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import {
  compareInstallmentsVsCash,
  estimateDaysToFirstDueDate,
  summarizeCardStatementPeriod,
  type CardStatementItem,
} from "@/lib/finance/installments";
import { makeCardTipoFilter } from "@/lib/finance/movement-sorting";
import {
  addMonthsToPeriod,
  formatDateDisplay,
  formatMoney,
  formatPeriodLong,
  getTodayIso,
} from "@/lib/utils";
import type { Currency, InstallmentPlan } from "@/types/finance";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

export function CardsView() {
  const {
    state,
    activeWorkspace,
    selectedPeriod,
    setSelectedPeriod,
    currentFxRate,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    upsertCardStatementOverride,
    openQuickTxModal,
    markStatementPaid,
    deleteInstallmentPlan,
    navigateToTransactionsWithFilter,
  } = useFinance();

  const [editingPlan, setEditingPlan] = useState<InstallmentPlan | null>(null);
  const [expandedStatementSections, setExpandedStatementSections] = useState<
    Record<string, boolean>
  >({});
  const toggleStatementSection = (key: string) => {
    setExpandedStatementSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const wsCards = useMemo(
    () => state.creditCards.filter((c) => c.workspace_id === activeWorkspace.id),
    [state.creditCards, activeWorkspace.id]
  );

  const wsPlans = useMemo(
    () =>
      state.installmentPlans.filter((p) => p.workspace_id === activeWorkspace.id),
    [state.installmentPlans, activeWorkspace.id]
  );

  // Form nueva tarjeta + edición inline
  const [showCardForm, setShowCardForm] = useState(false);
  const [cardName, setCardName] = useState("");
  const [cierreDay, setCierreDay] = useState("20");
  const [vtoDay, setVtoDay] = useState("4");

  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editCardName, setEditCardName] = useState("");
  const [editCierreDay, setEditCierreDay] = useState("20");
  const [editVtoDay, setEditVtoDay] = useState("4");

  // Ajustes reales de cierre/vto e impuestos del resumen del mes
  const [openOverrideCardId, setOpenOverrideCardId] = useState<string | null>(null);
  const [ovCierreReal, setOvCierreReal] = useState("");
  const [ovVtoReal, setOvVtoReal] = useState("");
  const [ovImpuestos, setOvImpuestos] = useState("0");

  // Calculadora Cuotas vs Contado 2.0 (Inflación + TNA Mercado Pago)
  const [calcContado, setCalcContado] = useState("300000");
  const [calcTotalCuotas, setCalcTotalCuotas] = useState("350000");
  const [calcCuotas, setCalcCuotas] = useState("6");
  const [calcInflacion, setCalcInflacion] = useState("2.0");
  const [calcTna, setCalcTna] = useState("19.5");
  const [calcDiasFirst, setCalcDiasFirst] = useState(() => {
    const card = wsCards[0];
    return String(
      estimateDaysToFirstDueDate(
        getTodayIso(),
        card?.dia_cierre_habitual ?? 20,
        card?.dia_vencimiento_habitual ?? 4
      )
    );
  });
  const [showWalletBreakdown, setShowWalletBreakdown] = useState(true);

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardName.trim()) return;
    await addCreditCard({
      nombre: cardName.trim(),
      dia_cierre_habitual: Math.min(31, Math.max(1, Number(cierreDay) || 20)),
      dia_vencimiento_habitual: Math.min(31, Math.max(1, Number(vtoDay) || 5)),
    });
    setCardName("");
    setShowCardForm(false);
  };

  const handleStartEditCard = (card: (typeof wsCards)[0]) => {
    setEditingCardId(card.id);
    setEditCardName(card.nombre);
    setEditCierreDay(String(card.dia_cierre_habitual));
    setEditVtoDay(String(card.dia_vencimiento_habitual));
  };

  const handleSaveEditCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCardId || !editCardName.trim()) return;
    await updateCreditCard(editingCardId, {
      nombre: editCardName.trim(),
      dia_cierre_habitual: Math.min(31, Math.max(1, Number(editCierreDay) || 20)),
      dia_vencimiento_habitual: Math.min(31, Math.max(1, Number(editVtoDay) || 5)),
    });
    setEditingCardId(null);
  };

  const handleOpenStatementOverride = (
    cardId: string,
    override?: (typeof state.cardStatementOverrides)[0]
  ) => {
    if (openOverrideCardId === cardId) {
      setOpenOverrideCardId(null);
      return;
    }
    setOpenOverrideCardId(cardId);
    setOvCierreReal(override?.fecha_cierre_real ?? "");
    setOvVtoReal(override?.fecha_vencimiento_real ?? "");
    setOvImpuestos(String(override?.impuestos_resumen_ars ?? 0));
  };

  const handleSaveStatementOverride = async (cardId: string) => {
    await upsertCardStatementOverride({
      card_id: cardId,
      periodo: selectedPeriod,
      fecha_cierre_real: ovCierreReal || null,
      fecha_vencimiento_real: ovVtoReal || null,
      impuestos_resumen_ars: Math.max(0, Number(ovImpuestos) || 0),
    });
    setOpenOverrideCardId(null);
  };

  const comparison = useMemo(
    () =>
      compareInstallmentsVsCash({
        precioContado: Number(calcContado) || 0,
        montoTotalCuotas: Number(calcTotalCuotas) || 0,
        cantidadCuotas: Number(calcCuotas) || 1,
        inflacionMensualPct: Number(calcInflacion) || 0,
        tnaBilleteraPct: Number(calcTna) || 0,
        diasHastaPrimeraCuota: Number(calcDiasFirst) || 30,
      }),
    [calcContado, calcTotalCuotas, calcCuotas, calcInflacion, calcTna, calcDiasFirst]
  );

  const nextPeriod = useMemo(
    () => addMonthsToPeriod(selectedPeriod, 1),
    [selectedPeriod]
  );

  const statementsByCard = useMemo(() => {
    const planMap = new Map(wsPlans.map((p) => [p.id, p]));
    return wsCards.map((card) => {
      const cardInstallments = state.installments.filter((inst) => {
        if (inst.periodo_resumen !== selectedPeriod) return false;
        const plan = planMap.get(inst.plan_id);
        return plan?.card_id === card.id;
      });
      const nextPeriodCount = state.installments.filter((inst) => {
        if (inst.periodo_resumen !== nextPeriod) return false;
        const plan = planMap.get(inst.plan_id);
        return plan?.card_id === card.id;
      }).length;

      const override = state.cardStatementOverrides.find(
        (o) =>
          o.workspace_id === activeWorkspace.id &&
          o.card_id === card.id &&
          o.periodo === selectedPeriod
      );

      const summary = summarizeCardStatementPeriod({
        items: cardInstallments.map((inst) => ({
          inst,
          plan: planMap.get(inst.plan_id)!,
        })),
        impuestosArs: override?.impuestos_resumen_ars ?? 0,
      });

      return {
        card,
        override,
        nextPeriodCount,
        ...summary,
      };
    });
  }, [
    wsCards,
    wsPlans,
    state.installments,
    state.cardStatementOverrides,
    activeWorkspace.id,
    selectedPeriod,
    nextPeriod,
  ]);

  const formatCurrencySubtotal = (ars: number, usd: number) => {
    if (usd > 0 && ars > 0) {
      return `${formatMoney(ars, "ARS")} + ${formatMoney(usd, "USD")}`;
    }
    if (usd > 0) {
      return formatMoney(usd, "USD");
    }
    return formatMoney(ars, "ARS");
  };

  const renderStatementItemRow = (
    { inst, plan }: CardStatementItem,
    cardNombre: string
  ) => (
    <div
      key={inst.id}
      className="flex flex-col gap-1.5 rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-2 dark:border-[#2a3446] dark:bg-[#11161f]"
    >
      <div className="flex items-start justify-between gap-2 sm:items-center">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
            {plan.descripcion}
          </span>
          <span className="font-mono-num text-[11px] text-[#747b88] dark:text-[#9ca3af]">
            {plan.cantidad_cuotas > 1
              ? `(${inst.numero_cuota}/${plan.cantidad_cuotas})`
              : formatDateDisplay(plan.fecha_compra)}
          </span>
          <div className="hidden sm:inline-flex">
            <ExpenseClassificationBadge
              compact
              esFijo={Boolean(plan.es_fijo)}
              esNecesario={plan.es_necesario}
            />
          </div>
        </div>
        <span className="font-mono-num shrink-0 font-bold text-[#111318] sm:hidden dark:text-[#f3f4f6]">
          {formatMoney(inst.monto_cuota, plan.moneda)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 sm:justify-end">
        <div className="sm:hidden">
          <ExpenseClassificationBadge
            compact
            esFijo={Boolean(plan.es_fijo)}
            esNecesario={plan.es_necesario}
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="font-mono-num hidden font-bold text-[#111318] sm:inline dark:text-[#f3f4f6]">
            {formatMoney(inst.monto_cuota, plan.moneda)}
          </span>
          <Badge variant={inst.estado === "PAGADA" ? "success" : "warning"}>
            {inst.estado}
          </Badge>
          <button
            type="button"
            onClick={() => setEditingPlan(plan)}
            aria-label={`Editar ${plan.descripcion}`}
            className="rounded-lg p-1 text-[#747b88] transition hover:bg-[#eceae3] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
            title="Editar compra en tarjeta"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              setPendingDelete({
                title: "¿Eliminar compra en tarjeta?",
                description:
                  plan.cantidad_cuotas > 1
                    ? `Se eliminará «${plan.descripcion}» (${formatMoney(plan.monto_total, plan.moneda)}) junto con sus ${plan.cantidad_cuotas} cuotas asociadas.`
                    : `Se eliminará «${plan.descripcion}» (${formatMoney(plan.monto_total, plan.moneda)}) del resumen de ${cardNombre}.`,
                onConfirm: () => deleteInstallmentPlan(plan.id),
              })
            }
            aria-label={`Eliminar ${plan.descripcion}`}
            className="rounded-lg p-1 text-[#747b88] transition hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
            title="Eliminar compra/plan de tarjeta"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* MIS TARJETAS DE CRÉDITO */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Tarjetas de crédito
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openQuickTxModal({
                  tipo: "EGRESO",
                  metodoPago: "CREDITO",
                  cardId: wsCards[0]?.id,
                })
              }
              disabled={wsCards.length === 0}
              className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <Plus className="h-3.5 w-3.5" /> Cargar compra
            </button>
            <button
              type="button"
              onClick={() => setShowCardForm(!showCardForm)}
              className="flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#111318] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:hover:bg-[#1f2735]"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva tarjeta
            </button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {showCardForm && (
            <form
              onSubmit={handleCreateCard}
              className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
            >
              <input
                type="text"
                required
                placeholder="Ej: Visa Santander"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                className={inputClass}
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Día de cierre
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={cierreDay}
                    onChange={(e) => setCierreDay(e.target.value)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                    Día vencimiento
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={vtoDay}
                    onChange={(e) => setVtoDay(e.target.value)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-[#111318] py-2 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-[#0a0d12]"
              >
                Guardar tarjeta
              </button>
            </form>
          )}

          {wsCards.length === 0 ? (
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Todavía no cargaste tarjetas en este espacio.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {wsCards.map((c) => (
                <div key={c.id} className="space-y-2">
                  {editingCardId === c.id ? (
                    <form
                      onSubmit={handleSaveEditCard}
                      className="space-y-2 rounded-xl border border-indigo-300 bg-indigo-50/40 p-3 dark:border-indigo-800 dark:bg-indigo-950/30"
                    >
                      <input
                        type="text"
                        required
                        value={editCardName}
                        onChange={(e) => setEditCardName(e.target.value)}
                        className={inputClass}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                            Cierre habitual
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="31"
                            value={editCierreDay}
                            onChange={(e) => setEditCierreDay(e.target.value)}
                            className={`${inputClass} font-mono-num`}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                            Vencimiento habitual
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="31"
                            value={editVtoDay}
                            onChange={(e) => setEditVtoDay(e.target.value)}
                            className={`${inputClass} font-mono-num`}
                          />
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          className="flex-1 rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white"
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCardId(null)}
                          className="rounded-lg border border-[#e2dfd6] bg-white px-3 py-1.5 text-xs font-semibold text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center justify-between rounded-xl border border-[#1f2735]/20 bg-[#111318] p-3.5 text-white dark:border-[#2a3446] dark:bg-[#171d29]">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-emerald-400">
                          <CardIcon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold">{c.nombre}</p>
                          <p className="font-mono-num text-[11px] text-slate-300">
                            Cierre día {c.dia_cierre_habitual} / Vto día{" "}
                            {c.dia_vencimiento_habitual}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            openQuickTxModal({
                              tipo: "EGRESO",
                              metodoPago: "CREDITO",
                              cardId: c.id,
                            })
                          }
                          className="rounded-lg bg-indigo-500/20 px-2 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/40"
                          title="Cargar compra en esta tarjeta"
                        >
                          + Compra
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartEditCard(c)}
                          aria-label={`Editar ${c.nombre}`}
                          className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
                          title="Editar tarjeta"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDelete({
                              title: "¿Eliminar tarjeta?",
                              description: `Se eliminará la tarjeta «${c.nombre}» junto con sus compras y cuotas asociadas. Esta acción no se puede deshacer.`,
                              onConfirm: () => deleteCreditCard(c.id),
                            })
                          }
                          aria-label={`Eliminar ${c.nombre}`}
                          className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300"
                          title="Eliminar tarjeta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* RESÚMENES DEL PERÍODO + IMPUESTOS + BOTÓN CONCILIADOR */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Resúmenes del período — {formatPeriodLong(selectedPeriod)}
          </h3>
          <ReconcileLaunchButton
            source="CREDIT_CARD"
            label="Conciliar / Subir PDF o Excel"
          />
        </CardHeader>

        <CardContent className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
          {statementsByCard.map(
            ({
              card,
              override,
              items,
              cuotas,
              onePay,
              nextPeriodCount,
              consumosArs,
              impuestosArs,
              totalArs,
              totalUsd,
              hasPending,
            }) => {
              const cuotasKey = `${card.id}:cuotas`;
              const onePayKey = `${card.id}:onepay`;
              const cuotasOpen = Boolean(expandedStatementSections[cuotasKey]);
              const onePayOpen = Boolean(expandedStatementSections[onePayKey]);

              return (
                <div
                  key={card.id}
                  className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-4 dark:border-[#1f2735] dark:bg-[#171d29]"
                >
                  <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {card.nombre}
                      </h4>
                      <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                        Total resumen:{" "}
                        {totalUsd > 0 && totalArs === 0 ? (
                          <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                            {formatMoney(totalUsd, "USD")}
                          </strong>
                        ) : (
                          <>
                            <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                              {formatMoney(totalArs, "ARS")}
                            </strong>
                            {totalUsd > 0 && (
                              <>
                                {" + "}
                                <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                                  {formatMoney(totalUsd, "USD")}
                                </strong>
                              </>
                            )}
                          </>
                        )}
                        {impuestosArs > 0 && (
                          <span className="font-mono-num block text-[11px] sm:inline">
                            {" "}
                            (Consumos {formatMoney(consumosArs, "ARS")} + Impuestos{" "}
                            {formatMoney(impuestosArs, "ARS")})
                          </span>
                        )}
                      </p>
                      {(override?.fecha_cierre_real ||
                        override?.fecha_vencimiento_real) && (
                        <p className="font-mono-num mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-400">
                          {override.fecha_cierre_real &&
                            `Cierre: ${formatDateDisplay(override.fecha_cierre_real)} `}
                          {override.fecha_vencimiento_real &&
                            `· Vto: ${formatDateDisplay(override.fecha_vencimiento_real)}`}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenStatementOverride(card.id, override)
                        }
                        className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                      >
                        Impuestos / Fechas
                      </button>
                      {items.length > 0 &&
                        (hasPending ? (
                          <button
                            type="button"
                            onClick={() =>
                              markStatementPaid(card.id, selectedPeriod)
                            }
                            className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Marcar pagado
                          </button>
                        ) : (
                          <Badge variant="success">Resumen pagado</Badge>
                        ))}
                    </div>
                  </div>

                  {openOverrideCardId === card.id && (
                    <div className="mb-3 space-y-2 rounded-xl border border-indigo-200 bg-white p-3 dark:border-indigo-800/70 dark:bg-[#11161f]">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                            Cierre real
                          </label>
                          <DateInput
                            value={ovCierreReal}
                            onChange={setOvCierreReal}
                            ariaLabel="Cierre real"
                            className={`${inputClass} font-mono-num`}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                            Vencimiento real
                          </label>
                          <DateInput
                            value={ovVtoReal}
                            onChange={setOvVtoReal}
                            ariaLabel="Vencimiento real"
                            className={`${inputClass} font-mono-num`}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                            Impuestos / Sellos ($)
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={ovImpuestos}
                            onChange={(e) => setOvImpuestos(e.target.value)}
                            className={`${inputClass} font-mono-num font-bold`}
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveStatementOverride(card.id)}
                          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Guardar ajuste resumen
                        </button>
                      </div>
                    </div>
                  )}

                  {items.length === 0 && impuestosArs === 0 ? (
                    <div className="space-y-1.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
                      <p>
                        Sin consumos ni impuestos imputados a{" "}
                        {formatPeriodLong(selectedPeriod)}.
                      </p>
                      {nextPeriodCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedPeriod(nextPeriod)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-300"
                        >
                          Tenés {nextPeriodCount} consumo(s) en{" "}
                          {formatPeriodLong(nextPeriod)} (cierra el{" "}
                          {card.dia_cierre_habitual} · vto el{" "}
                          {card.dia_vencimiento_habitual}) → Ver
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {cuotas.items.length > 0 && (
                        <div className="overflow-hidden rounded-xl border border-[#e2dfd6] bg-white/70 dark:border-[#2a3446] dark:bg-[#11161f]/60">
                          <button
                            type="button"
                            aria-expanded={cuotasOpen}
                            onClick={() => toggleStatementSection(cuotasKey)}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-white dark:hover:bg-[#11161f]"
                          >
                            <span className="flex items-center gap-1.5 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                              {cuotasOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-[#747b88] dark:text-[#9ca3af]" />
                              )}
                              Cuotas
                              <span className="font-mono-num rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                {cuotas.items.length}
                              </span>
                            </span>
                            <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {formatCurrencySubtotal(
                                cuotas.totalArs,
                                cuotas.totalUsd
                              )}
                            </span>
                          </button>
                          {cuotasOpen && (
                            <div className="max-h-80 space-y-1.5 overflow-y-auto border-t border-[#e2dfd6] p-2 dark:border-[#2a3446]">
                              {cuotas.items.map((item) =>
                                renderStatementItemRow(item, card.nombre)
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {onePay.items.length > 0 && (
                        <div className="overflow-hidden rounded-xl border border-[#e2dfd6] bg-white/70 dark:border-[#2a3446] dark:bg-[#11161f]/60">
                          <button
                            type="button"
                            aria-expanded={onePayOpen}
                            onClick={() => toggleStatementSection(onePayKey)}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-white dark:hover:bg-[#11161f]"
                          >
                            <span className="flex items-center gap-1.5 font-semibold text-[#111318] dark:text-[#f3f4f6]">
                              {onePayOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-[#747b88] dark:text-[#9ca3af]" />
                              )}
                              Consumos en 1 pago
                              <span className="font-mono-num rounded-full bg-[#eceae3] px-1.5 py-0.5 text-[10px] font-bold text-[#49505b] dark:bg-[#1f2735] dark:text-[#d1d5db]">
                                {onePay.items.length}
                              </span>
                            </span>
                            <span className="font-mono-num text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                              {formatCurrencySubtotal(
                                onePay.totalArs,
                                onePay.totalUsd
                              )}
                            </span>
                          </button>
                          {onePayOpen && (
                            <div className="max-h-80 space-y-1.5 overflow-y-auto border-t border-[#e2dfd6] p-2 dark:border-[#2a3446]">
                              {onePay.items.map((item) =>
                                renderStatementItemRow(item, card.nombre)
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {impuestosArs > 0 && (
                        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-800/70 dark:bg-amber-950/30">
                          <span className="font-semibold text-amber-950 dark:text-amber-200">
                            Impuestos, sellos y cargos del resumen
                          </span>
                          <span className="font-mono-num font-bold text-amber-900 dark:text-amber-300">
                            {formatMoney(impuestosArs, "ARS")}
                          </span>
                        </div>
                      )}

                      <div className="flex justify-end pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            navigateToTransactionsWithFilter({
                              tipo: makeCardTipoFilter(card.id),
                            })
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                        >
                          Ver en Movimientos
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            }
          )}
        </CardContent>
      </Card>

      {/* CALCULADORA ¿CUOTAS O CONTADO? 2.0 */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Calculadora 2.0: Cuotas vs. Contado (con Billetera Remunerada)
            </h3>
          </div>
          {wsCards[0] && (
            <button
              type="button"
              onClick={() => {
                const card = wsCards[0];
                const d = estimateDaysToFirstDueDate(
                  getTodayIso(),
                  card.dia_cierre_habitual,
                  card.dia_vencimiento_habitual
                );
                setCalcDiasFirst(String(d));
              }}
              className="rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
            >
              Calcular días según mi tarjeta
            </button>
          )}
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-6">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Precio contado ($)
                </label>
                <input
                  type="number"
                  value={calcContado}
                  onChange={(e) => setCalcContado(e.target.value)}
                  className={`${inputClass} font-mono-num text-sm font-bold`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Total en cuotas ($)
                </label>
                <input
                  type="number"
                  value={calcTotalCuotas}
                  onChange={(e) => setCalcTotalCuotas(e.target.value)}
                  className={`${inputClass} font-mono-num text-sm font-bold`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Cuotas
                </label>
                <input
                  type="number"
                  min="1"
                  max="36"
                  value={calcCuotas}
                  onChange={(e) => setCalcCuotas(e.target.value)}
                  className={`${inputClass} font-mono-num text-sm font-bold`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  TNA Billetera (% anual)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={calcTna}
                  onChange={(e) => setCalcTna(e.target.value)}
                  className={`${inputClass} font-mono-num text-sm font-bold`}
                />
                <span className="font-mono-num mt-0.5 block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Tasa diaria: {comparison.tasaDiariaPct}% / día
                </span>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Días a 1° cuota
                </label>
                <input
                  type="number"
                  min="1"
                  max="90"
                  value={calcDiasFirst}
                  onChange={(e) => setCalcDiasFirst(e.target.value)}
                  className={`${inputClass} font-mono-num text-sm font-bold`}
                />
                <span className="mt-0.5 block text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  Cuotas 2..N: 30 días
                </span>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Inflación est. (%/mes)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={calcInflacion}
                  onChange={(e) => setCalcInflacion(e.target.value)}
                  className={`${inputClass} font-mono-num text-sm font-bold`}
                />
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border border-[#e2dfd6] bg-[#faf9f6] p-4 lg:col-span-6 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#747b88] dark:text-[#9ca3af]">
                  Resultado con tu plata rindiendo al {comparison.tnaBilleteraPct}% TNA
                </span>
                <Badge
                  variant={
                    comparison.recomendacion === "CUOTAS"
                      ? "success"
                      : comparison.recomendacion === "CONTADO"
                        ? "info"
                        : "default"
                  }
                >
                  {comparison.recomendacion === "CUOTAS"
                    ? "Conviene cuotas"
                    : comparison.recomendacion === "CONTADO"
                      ? "Conviene contado"
                      : "Prácticamente igual"}
                </Badge>
              </div>

              <div className="my-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <span className="text-[#747b88] dark:text-[#9ca3af]">Valor cuota</span>
                  <p className="font-mono-num text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatMoney(comparison.valorCuota, "ARS")}
                  </p>
                </div>
                <div>
                  <span className="text-[#747b88] dark:text-[#9ca3af]">Interés ganado</span>
                  <p className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-400">
                    +{formatMoney(comparison.interesesTotalesGanados, "ARS")}
                  </p>
                </div>
                <div>
                  <span className="text-[#747b88] dark:text-[#9ca3af]">Saldo final MP</span>
                  <p
                    className={`font-mono-num text-sm font-bold ${
                      comparison.saldoFinalBilletera >= 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {comparison.saldoFinalBilletera >= 0 ? "+" : ""}
                    {formatMoney(comparison.saldoFinalBilletera, "ARS")}
                  </p>
                </div>
                <div>
                  <span className="text-[#747b88] dark:text-[#9ca3af]">VP inflación</span>
                  <p className="font-mono-num text-sm font-bold text-indigo-700 dark:text-indigo-400">
                    {formatMoney(comparison.valorPresenteCuotas, "ARS")}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#49505b] dark:text-[#d1d5db]">
                <span>
                  {comparison.saldoFinalBilletera >= 0 ? (
                    <>
                      Dejando el dinero del contado en tu billetera, pagás todas las cuotas y te sobran{" "}
                      <strong className="font-mono-num text-emerald-700 dark:text-emerald-400">
                        {formatMoney(comparison.saldoFinalBilletera, "ARS")}
                      </strong>
                      .
                    </>
                  ) : (
                    <>
                      Con el rendimiento de la billetera igual te faltan{" "}
                      <strong className="font-mono-num text-rose-600 dark:text-rose-400">
                        {formatMoney(Math.abs(comparison.saldoFinalBilletera), "ARS")}
                      </strong>{" "}
                      al final para cubrir el recargo nominal ({comparison.recargoNominalPct}%).
                    </>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowWalletBreakdown(!showWalletBreakdown)}
                  className="text-xs font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                >
                  {showWalletBreakdown ? "Ocultar tabla" : "Ver tabla mes a mes"}
                </button>
              </div>
            </div>
          </div>

          {showWalletBreakdown && (
            <div className="overflow-x-auto rounded-xl border border-[#e2dfd6] dark:border-[#1f2735]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e2dfd6] bg-[#faf9f6] text-[#747b88] dark:border-[#1f2735] dark:bg-[#171d29] dark:text-[#9ca3af]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Cuota</th>
                    <th className="px-3 py-2 font-semibold">Días</th>
                    <th className="px-3 py-2 text-right font-semibold">Saldo inicial</th>
                    <th className="px-3 py-2 text-right font-semibold">Interés ganado</th>
                    <th className="px-3 py-2 text-right font-semibold">Pago cuota</th>
                    <th className="px-3 py-2 text-right font-semibold">Saldo final</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2dfd6] bg-white dark:divide-[#1f2735] dark:bg-[#11161f]">
                  {comparison.cuotasDetalle.map((row) => (
                    <tr key={row.cuota}>
                      <td className="font-mono-num px-3 py-2 font-semibold">
                        #{row.cuota}
                      </td>
                      <td className="font-mono-num px-3 py-2 text-[#747b88] dark:text-[#9ca3af]">
                        {row.diasRendimiento} d
                      </td>
                      <td className="font-mono-num px-3 py-2 text-right">
                        {formatMoney(row.saldoInicial, "ARS")}
                      </td>
                      <td className="font-mono-num px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">
                        +{formatMoney(row.interesesGanados, "ARS")}
                      </td>
                      <td className="font-mono-num px-3 py-2 text-right text-rose-600 dark:text-rose-400">
                        -{formatMoney(row.nominal, "ARS")}
                      </td>
                      <td
                        className={`font-mono-num px-3 py-2 text-right font-bold ${
                          row.saldoFinal >= 0
                            ? "text-[#111318] dark:text-[#f3f4f6]"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatMoney(row.saldoFinal, "ARS")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <EditInstallmentPlanModal
        plan={editingPlan}
        onClose={() => setEditingPlan(null)}
      />
      <ConfirmDeleteModal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={pendingDelete?.title ?? "¿Eliminar?"}
        description={pendingDelete?.description ?? ""}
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
