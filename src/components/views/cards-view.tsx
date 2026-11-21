"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Calculator,
  Calendar,
  CheckCircle2,
  CreditCard as CardIcon,
  Pencil,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { ReconcileLaunchButton } from "@/components/modals/statement-reconciler-modal";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import {
  compareInstallmentsVsCash,
  estimateDaysToFirstDueDate,
  suggestFirstStatementPeriod,
} from "@/lib/finance/installments";
import { formatMoney, formatPeriodLong, getTodayIso } from "@/lib/utils";
import type { Currency } from "@/types/finance";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

export function CardsView() {
  const {
    state,
    activeWorkspace,
    selectedPeriod,
    currentFxRate,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    upsertCardStatementOverride,
    addInstallmentPlan,
    markStatementPaid,
  } = useFinance();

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

  // Form nueva compra en tarjeta
  const [selectedCardId, setSelectedCardId] = useState(wsCards[0]?.id ?? "");
  const [compraDesc, setCompraDesc] = useState("");
  const [compraMonto, setCompraMonto] = useState("");
  const [compraMoneda, setCompraMoneda] = useState<Currency>("ARS");
  const [cantidadCuotas, setCantidadCuotas] = useState("6");
  const [fechaCompra, setFechaCompra] = useState(getTodayIso());
  const [esNecesario, setEsNecesario] = useState(true);
  const [firstPeriodOverride, setFirstPeriodOverride] = useState(selectedPeriod);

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

  useEffect(() => {
    if (!wsCards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(wsCards[0]?.id ?? "");
    }
  }, [wsCards, selectedCardId]);

  useEffect(() => {
    const card = wsCards.find((c) => c.id === selectedCardId);
    const suggested = suggestFirstStatementPeriod(
      fechaCompra,
      card?.dia_cierre_habitual ?? 20
    );
    setFirstPeriodOverride(suggested);
  }, [fechaCompra, selectedCardId, wsCards]);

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

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const montoNum = Number(compraMonto);
    const cuotasNum = Math.max(1, Math.floor(Number(cantidadCuotas) || 1));
    if (!selectedCardId || !compraDesc.trim() || !Number.isFinite(montoNum) || montoNum <= 0) {
      return;
    }
    await addInstallmentPlan({
      card_id: selectedCardId,
      descripcion: compraDesc.trim(),
      monto_total: montoNum,
      moneda: compraMoneda,
      cantidad_cuotas: cuotasNum,
      fecha_compra: fechaCompra,
      es_necesario: esNecesario,
      category_id: null,
      first_period_override: firstPeriodOverride,
      origen_fondos: activeWorkspace.tipo === "SHARED" ? "BOLSILLO_PERSONAL" : null,
      modo_reintegro: activeWorkspace.tipo === "SHARED" ? "DESDE_POZO" : "NO_APLICA",
    });
    setCompraDesc("");
    setCompraMonto("");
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

  const statementsByCard = useMemo(() => {
    const planMap = new Map(wsPlans.map((p) => [p.id, p]));
    return wsCards.map((card) => {
      const cardInstallments = state.installments.filter((inst) => {
        if (inst.periodo_resumen !== selectedPeriod) return false;
        const plan = planMap.get(inst.plan_id);
        return plan?.card_id === card.id;
      });

      const override = state.cardStatementOverrides.find(
        (o) =>
          o.workspace_id === activeWorkspace.id &&
          o.card_id === card.id &&
          o.periodo === selectedPeriod
      );

      const cuotasArs = cardInstallments.reduce((acc, inst) => {
        const plan = planMap.get(inst.plan_id);
        if (!plan) return acc;
        const val =
          plan.moneda === "USD"
            ? inst.monto_cuota * (inst.fx_rate_snapshot ?? currentFxRate)
            : inst.monto_cuota;
        return acc + val;
      }, 0);

      const impuestosArs = override?.impuestos_resumen_ars ?? 0;
      const totalArs = cuotasArs + impuestosArs;
      const hasPending = cardInstallments.some((i) => i.estado === "PENDIENTE");

      return {
        card,
        override,
        items: cardInstallments.map((inst) => ({
          inst,
          plan: planMap.get(inst.plan_id)!,
        })),
        cuotasArs,
        impuestosArs,
        totalArs,
        hasPending,
      };
    });
  }, [
    wsCards,
    wsPlans,
    state.installments,
    state.cardStatementOverrides,
    activeWorkspace.id,
    selectedPeriod,
    currentFxRate,
  ]);

  return (
    <div className="space-y-6">
      {/* TARJETAS + FORM NUEVA COMPRA */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Tarjetas de crédito
              </h2>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Podés editar días habituales de cierre y vencimiento
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCardForm(!showCardForm)}
              className="flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-1.5 text-xs font-semibold text-[#111318] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:hover:bg-[#1f2735]"
            >
              <Plus className="h-3.5 w-3.5" /> Nueva tarjeta
            </button>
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
              wsCards.map((c) => (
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
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-emerald-400">
                          <CardIcon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-bold">{c.nombre}</p>
                          <p className="font-mono-num text-[11px] text-slate-300">
                            Cierre día {c.dia_cierre_habitual} / Vto día{" "}
                            {c.dia_vencimiento_habitual}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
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
                          onClick={() => deleteCreditCard(c.id)}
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
              ))
            )}
          </CardContent>
        </Card>

        {/* FORM COMPRA EN CUOTAS */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Cargar compra con tarjeta (1 pago o cuotas)
              </h2>
            </div>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Calcula el primer resumen según la fecha de cierre y permite ajustar el mes por corrimientos de feriados.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreatePlan} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Tarjeta
                  </label>
                  <select
                    value={selectedCardId}
                    onChange={(e) => setSelectedCardId(e.target.value)}
                    className={`${inputClass} font-semibold`}
                  >
                    {wsCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre} (cierra {c.dia_cierre_habitual})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Descripción
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Heladera, Pasajes, Zapatillas..."
                    value={compraDesc}
                    onChange={(e) => setCompraDesc(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Monto total
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    placeholder="240000"
                    value={compraMonto}
                    onChange={(e) => setCompraMonto(e.target.value)}
                    className={`${inputClass} font-mono-num font-bold`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Moneda
                  </label>
                  <select
                    value={compraMoneda}
                    onChange={(e) => setCompraMoneda(e.target.value as Currency)}
                    className={`${inputClass} font-semibold`}
                  >
                    <option value="ARS">ARS $</option>
                    <option value="USD">USD u$s</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Cuotas
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="36"
                    value={cantidadCuotas}
                    onChange={(e) => setCantidadCuotas(e.target.value)}
                    className={`${inputClass} font-mono-num font-bold`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Fecha compra
                  </label>
                  <input
                    type="date"
                    value={fechaCompra}
                    onChange={(e) => setFechaCompra(e.target.value)}
                    className={`${inputClass} font-mono-num`}
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                    <Calendar className="h-3.5 w-3.5" />
                    Primer resumen (presup.)
                  </label>
                  <input
                    type="month"
                    value={firstPeriodOverride}
                    onChange={(e) => setFirstPeriodOverride(e.target.value)}
                    className="font-mono-num w-full rounded-xl border border-indigo-200 bg-indigo-50/40 px-3 py-2 text-xs font-bold text-indigo-950 dark:border-indigo-800/70 dark:bg-indigo-950/35 dark:text-indigo-200"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Prioridad
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEsNecesario(true)}
                      className={`rounded-lg py-2 text-xs font-semibold ${
                        esNecesario
                          ? "bg-sky-600 text-white"
                          : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]"
                      }`}
                    >
                      Necesario
                    </button>
                    <button
                      type="button"
                      onClick={() => setEsNecesario(false)}
                      className={`rounded-lg py-2 text-xs font-semibold ${
                        !esNecesario
                          ? "bg-amber-500 text-white dark:text-[#0a0d12]"
                          : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#9ca3af]"
                      }`}
                    >
                      Evitable
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={wsCards.length === 0}
                className="w-full rounded-xl bg-indigo-600 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
              >
                Generar {cantidadCuotas} cuota(s) desde {formatPeriodLong(firstPeriodOverride)}
              </button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* RESÚMENES DEL PERÍODO + IMPUESTOS + BOTÓN CONCILIADOR */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Resúmenes del período — {formatPeriodLong(selectedPeriod)}
            </h3>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Ajustá fecha real de cierre/vencimiento e impuestos/sellos bancarios, o conciliá un extracto completo.
            </p>
          </div>
          <ReconcileLaunchButton
            source="CREDIT_CARD"
            label="Conciliar Resumen / Subir PDF"
          />
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {statementsByCard.map(
            ({ card, override, items, cuotasArs, impuestosArs, totalArs, hasPending }) => (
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
                      <strong className="font-mono-num text-[#111318] dark:text-[#f3f4f6]">
                        {formatMoney(totalArs, "ARS")}
                      </strong>
                      {impuestosArs > 0 && (
                        <span className="font-mono-num text-[11px]">
                          {" "}
                          (Cuotas {formatMoney(cuotasArs, "ARS")} + Impuestos{" "}
                          {formatMoney(impuestosArs, "ARS")})
                        </span>
                      )}
                    </p>
                    {(override?.fecha_cierre_real || override?.fecha_vencimiento_real) && (
                      <p className="font-mono-num mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-400">
                        {override.fecha_cierre_real && `Cierre: ${override.fecha_cierre_real} `}
                        {override.fecha_vencimiento_real && `· Vto: ${override.fecha_vencimiento_real}`}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleOpenStatementOverride(card.id, override)}
                      className="rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                    >
                      Impuestos / Fechas
                    </button>
                    {items.length > 0 &&
                      (hasPending ? (
                        <button
                          type="button"
                          onClick={() => markStatementPaid(card.id, selectedPeriod)}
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
                        <input
                          type="date"
                          value={ovCierreReal}
                          onChange={(e) => setOvCierreReal(e.target.value)}
                          className={`${inputClass} font-mono-num`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#9ca3af]">
                          Vencimiento real
                        </label>
                        <input
                          type="date"
                          value={ovVtoReal}
                          onChange={(e) => setOvVtoReal(e.target.value)}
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
                  <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                    Sin cuotas ni impuestos imputados a {selectedPeriod}.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {items.map(({ inst, plan }) => (
                      <div
                        key={inst.id}
                        className="flex items-center justify-between rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]"
                      >
                        <div>
                          <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {plan.descripcion}
                          </span>{" "}
                          <span className="font-mono-num text-[#747b88] dark:text-[#9ca3af]">
                            ({inst.numero_cuota}/{plan.cantidad_cuotas})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                            {formatMoney(inst.monto_cuota, plan.moneda)}
                          </span>
                          <Badge
                            variant={inst.estado === "PAGADA" ? "success" : "warning"}
                          >
                            {inst.estado}
                          </Badge>
                        </div>
                      </div>
                    ))}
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
                  </div>
                )}
              </div>
            )
          )}
        </CardContent>
      </Card>

      {/* CALCULADORA ¿CUOTAS O CONTADO? 2.0 */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Calculadora 2.0: Cuotas vs. Contado (con Billetera Remunerada)
              </h3>
            </div>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Convierte tu TNA anual (ej. Mercado Pago) a tasa diaria y simula el saldo restante tras pagar cada cuota.
            </p>
          </div>
          {wsCards[0] && (
            <button
              type="button"
              onClick={() => {
                const card = wsCards.find((c) => c.id === selectedCardId) ?? wsCards[0];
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
    </div>
  );
}
