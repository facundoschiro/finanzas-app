"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  Banknote,
  ChevronDown,
  ChevronUp,
  CreditCard as CardIcon,
  PiggyBank,
  PlusCircle,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { DateInput, Modal } from "@/components/ui/primitives";
import { useFinance, type QuickTxPreset } from "@/context/finance-context";
import { applyKeywordRules, calculateUnifiedBudget } from "@/lib/finance/budget";
import { suggestFirstStatementPeriod } from "@/lib/finance/installments";
import { calculateProportionalDistribution } from "@/lib/finance/savings";
import {
  addMonthsToPeriod,
  formatDualMoney,
  formatMoney,
  formatPeriodLong,
  getTodayIso,
} from "@/lib/utils";
import type {
  Currency,
  FundOrigin,
  PaymentMethod,
  ReimbursementMode,
  TransactionType,
} from "@/types/finance";

const fieldClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2.5 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

const PAYMENT_OPTIONS_BY_TYPE: Record<
  TransactionType,
  Array<{ value: PaymentMethod; label: string }>
> = {
  EGRESO: [
    { value: "TRANSFERENCIA", label: "Transferencia" },
    { value: "MERCADO_PAGO", label: "Mercado Pago" },
    { value: "DEBITO", label: "Débito" },
    { value: "EFECTIVO", label: "Efectivo (Billetera)" },
    { value: "CREDITO", label: "Tarjeta de Crédito" },
  ],
  INGRESO: [
    { value: "TRANSFERENCIA", label: "Transferencia / Banco" },
    { value: "MERCADO_PAGO", label: "Mercado Pago" },
    { value: "EFECTIVO", label: "Efectivo" },
  ],
  AHORRO: [
    { value: "TRANSFERENCIA", label: "Transferencia / Banco" },
    { value: "MERCADO_PAGO", label: "Mercado Pago" },
    { value: "EFECTIVO", label: "Efectivo" },
    { value: "OTRO", label: "Broker / Inversión" },
  ],
};

const PLACEHOLDER_BY_TYPE: Record<TransactionType, string> = {
  EGRESO: "Ej: Supermercado, Alquiler, Cena, Farmacia...",
  INGRESO: "Ej: Sueldo, Freelance, Venta, Reintegro...",
  AHORRO: "Ej: Compra USD MEP, Plazo fijo, Fondo jubilación...",
};

export function QuickTransactionModal({
  open,
  onClose,
  initialPreset,
}: {
  open: boolean;
  onClose: () => void;
  initialPreset?: QuickTxPreset | null;
}) {
  const {
    activeWorkspace,
    selectedPeriod,
    currentFxRate,
    ratesLoading,
    refreshLiveRates,
    state,
    addTransaction,
    addInstallmentPlan,
    showSuccessToast,
  } = useFinance();
  const isShared = activeWorkspace.tipo === "SHARED";

  const wsCards = useMemo(
    () => state.creditCards.filter((c) => c.workspace_id === activeWorkspace.id),
    [state.creditCards, activeWorkspace.id]
  );

  const [tipo, setTipo] = useState<TransactionType>("EGRESO");
  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState<Currency>(activeWorkspace.moneda_principal);
  const [esFijo, setEsFijo] = useState(false);
  const [esNecesario, setEsNecesario] = useState(true);
  const [categoryId, setCategoryId] = useState<string>("");
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>("TRANSFERENCIA");
  const [fecha, setFecha] = useState(getTodayIso());
  const [periodoPresupuestario, setPeriodoPresupuestario] =
    useState(selectedPeriod);
  const [customPeriodTouched, setCustomPeriodTouched] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [saveAsRecurring, setSaveAsRecurring] = useState(false);
  const [origenFondos, setOrigenFondos] = useState<FundOrigin>("BOLSILLO_PERSONAL");
  const [modoReintegro, setModoReintegro] =
    useState<ReimbursementMode>("DESDE_POZO");
  const [autoMatchedLabel, setAutoMatchedLabel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [customFxRate, setCustomFxRate] = useState<string>(() =>
    currentFxRate > 0 ? String(currentFxRate) : ""
  );
  const [fxRateTouched, setFxRateTouched] = useState(false);

  // Campos de tarjeta (cuando tipo === EGRESO && metodoPago === CREDITO)
  const [selectedCardId, setSelectedCardId] = useState(wsCards[0]?.id ?? "");
  const [cantidadCuotas, setCantidadCuotas] = useState("1");
  const [cardFirstPeriod, setCardFirstPeriod] = useState(selectedPeriod);
  const [cardPeriodTouched, setCardPeriodTouched] = useState(false);

  const activeWsGoals = useMemo(
    () =>
      state.savingsGoals.filter(
        (g) => g.workspace_id === activeWorkspace.id && !g.completada
      ),
    [state.savingsGoals, activeWorkspace.id]
  );

  const hasWeightedGoals = activeWsGoals.some(
    (g) => (g.porcentaje_asignacion ?? 0) > 0
  );

  const [allocMode, setAllocMode] = useState<
    "AUTO_PCT" | "SINGLE_GOAL" | "UNASSIGNED"
  >(hasWeightedGoals ? "AUTO_PCT" : "UNASSIGNED");
  const [allocGoalId, setAllocGoalId] = useState<string>(
    activeWsGoals[0]?.id ?? ""
  );
  const [autoSaveOnIncome, setAutoSaveOnIncome] = useState(false);
  const [incomeSaveAllocMode, setIncomeSaveAllocMode] = useState<
    "AUTO_PCT" | "UNASSIGNED"
  >(hasWeightedGoals ? "AUTO_PCT" : "UNASSIGNED");

  useEffect(() => {
    if (open) {
      const nextTipo = initialPreset?.tipo ?? "EGRESO";
      const nextMetodo = initialPreset?.metodoPago ?? "TRANSFERENCIA";
      const validCardId =
        initialPreset?.cardId && wsCards.some((c) => c.id === initialPreset.cardId)
          ? initialPreset.cardId
          : wsCards[0]?.id ?? "";

      setTipo(nextTipo);
      setMetodoPago(nextMetodo);
      setSelectedCardId(validCardId);
      setCantidadCuotas("1");
      setCardPeriodTouched(false);
      setCustomPeriodTouched(false);
      setShowMoreOptions(false);
      setPeriodoPresupuestario(selectedPeriod);
      setAllocMode(hasWeightedGoals ? "AUTO_PCT" : "UNASSIGNED");
      setAutoSaveOnIncome(false);
      setIncomeSaveAllocMode(hasWeightedGoals ? "AUTO_PCT" : "UNASSIGNED");
      setFxRateTouched(false);
      setCustomFxRate(currentFxRate > 0 ? String(currentFxRate) : "");
      setAllocGoalId((prev) =>
        activeWsGoals.some((g) => g.id === prev)
          ? prev
          : activeWsGoals[0]?.id ?? ""
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, selectedPeriod, initialPreset]);

  useEffect(() => {
    if (!fxRateTouched && currentFxRate > 0) {
      setCustomFxRate(String(currentFxRate));
    }
  }, [currentFxRate, fxRateTouched]);

  useEffect(() => {
    if (!wsCards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(wsCards[0]?.id ?? "");
    }
  }, [wsCards, selectedCardId]);

  const selectedCard = useMemo(
    () => wsCards.find((c) => c.id === selectedCardId) ?? wsCards[0],
    [wsCards, selectedCardId]
  );

  useEffect(() => {
    if (selectedCard && !cardPeriodTouched) {
      setCardFirstPeriod(
        suggestFirstStatementPeriod(
          fecha,
          selectedCard.dia_cierre_habitual,
          selectedCard.dia_vencimiento_habitual
        )
      );
    }
  }, [fecha, selectedCard, cardPeriodTouched]);

  const effectiveAllocGoalId = activeWsGoals.some((g) => g.id === allocGoalId)
    ? allocGoalId
    : activeWsGoals[0]?.id ?? "";

  const parsedCustomFx = Number(customFxRate);
  const effectiveFxRate =
    moneda === "USD" && Number.isFinite(parsedCustomFx) && parsedCustomFx > 0
      ? parsedCustomFx
      : currentFxRate;

  const isCreditCardPurchase =
    tipo === "EGRESO" && metodoPago === "CREDITO" && Boolean(selectedCard);

  const cuotasNum = Math.max(1, Math.min(36, Math.floor(Number(cantidadCuotas) || 1)));

  const effectiveTargetPeriod =
    periodoPresupuestario || fecha.slice(0, 7) || selectedPeriod;

  const targetPeriodBudget = useMemo(
    () =>
      calculateUnifiedBudget({
        workspace: activeWorkspace,
        transactions: state.transactions,
        plans: state.installmentPlans,
        installments: state.installments,
        cards: state.creditCards,
        period: effectiveTargetPeriod,
        displayCurrency: moneda,
        currentFxRate: effectiveFxRate,
        statementOverrides: state.cardStatementOverrides,
      }),
    [
      activeWorkspace,
      state.transactions,
      state.installmentPlans,
      state.installments,
      state.creditCards,
      effectiveTargetPeriod,
      moneda,
      effectiveFxRate,
      state.cardStatementOverrides,
    ]
  );

  const splitPreviewSlices = useMemo(() => {
    const val = Number(monto);
    if (tipo !== "AHORRO" || allocMode !== "AUTO_PCT" || !Number.isFinite(val) || val <= 0) {
      return [];
    }
    return calculateProportionalDistribution({
      amount: val,
      currency: moneda,
      goals: activeWsGoals,
      fxRate: effectiveFxRate,
    });
  }, [tipo, allocMode, monto, moneda, activeWsGoals, effectiveFxRate]);

  const visibleCategories = state.categories.filter(
    (c) => c.workspace_id === null || c.workspace_id === activeWorkspace.id
  );

  // Autocompletado inteligente por keyword_rules mientras el usuario escribe
  useEffect(() => {
    if (!descripcion.trim() || categoryId) {
      setAutoMatchedLabel(null);
      return;
    }
    const match = applyKeywordRules(
      descripcion,
      state.keywordRules,
      activeWorkspace.id
    );
    if (match) {
      setEsFijo(match.es_fijo);
      setEsNecesario(match.es_necesario);
      const cat = state.categories.find((c) => c.id === match.category_id);
      setAutoMatchedLabel(cat ? `Regla automática: ${cat.nombre}` : "Regla aplicada");
    } else {
      setAutoMatchedLabel(null);
    }
  }, [descripcion, categoryId, state.keywordRules, state.categories, activeWorkspace.id]);

  const handleChangeTipo = (nextTipo: TransactionType) => {
    setTipo(nextTipo);
    const allowed = PAYMENT_OPTIONS_BY_TYPE[nextTipo];
    if (!allowed.some((opt) => opt.value === metodoPago)) {
      setMetodoPago(allowed[0].value);
    }
    if (nextTipo === "AHORRO") {
      setAllocMode(hasWeightedGoals ? "AUTO_PCT" : "UNASSIGNED");
    }
  };

  const handleChangeFecha = (nextFecha: string) => {
    setFecha(nextFecha);
    if (!customPeriodTouched && nextFecha.length >= 7) {
      setPeriodoPresupuestario(nextFecha.slice(0, 7));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericMonto = Number(monto);
    if (!descripcion.trim() || !Number.isFinite(numericMonto) || numericMonto <= 0) {
      return;
    }
    setSaving(true);
    try {
      if (isCreditCardPurchase && selectedCard) {
        const targetFirst =
          cardFirstPeriod ||
          suggestFirstStatementPeriod(
            fecha,
            selectedCard.dia_cierre_habitual,
            selectedCard.dia_vencimiento_habitual
          );
        await addInstallmentPlan({
          card_id: selectedCard.id,
          descripcion: descripcion.trim(),
          monto_total: numericMonto,
          moneda,
          cantidad_cuotas: cuotasNum,
          fecha_compra: fecha,
          es_fijo: cuotasNum === 1 ? esFijo : false,
          es_necesario: esNecesario,
          category_id: categoryId || null,
          first_period_override: targetFirst,
          origen_fondos: isShared ? origenFondos : null,
          modo_reintegro:
            isShared && origenFondos === "BOLSILLO_PERSONAL"
              ? modoReintegro
              : "NO_APLICA",
        });

        const perQuota =
          moneda === "USD"
            ? Number((numericMonto / cuotasNum).toFixed(2))
            : Math.round(numericMonto / cuotasNum);

        showSuccessToast({
          message: `Guardado en ${selectedCard.nombre}: ${cuotasNum} cuota${cuotasNum > 1 ? "s" : ""} de ${formatMoney(perQuota, moneda)} desde ${formatPeriodLong(targetFirst)}.`,
          actionLabel:
            targetFirst !== selectedPeriod
              ? `Ver ${formatPeriodLong(targetFirst)}`
              : "Ver en Tarjetas",
          actionPeriod: targetFirst !== selectedPeriod ? targetFirst : undefined,
          actionTab: "cards",
        });
      } else {
        await addTransaction({
          tipo,
          descripcion: descripcion.trim(),
          monto: numericMonto,
          moneda,
          fx_rate_snapshot: moneda === "USD" ? effectiveFxRate : undefined,
          es_fijo: tipo === "EGRESO" ? saveAsRecurring || esFijo : true,
          es_necesario: tipo === "EGRESO" ? esNecesario : true,
          category_id: categoryId || null,
          metodo_pago: metodoPago,
          fecha,
          periodo_presupuestario: periodoPresupuestario || fecha.slice(0, 7),
          saveAsRecurring,
          origen_fondos: isShared ? origenFondos : null,
          modo_reintegro:
            isShared && tipo === "EGRESO" && origenFondos === "BOLSILLO_PERSONAL"
              ? modoReintegro
              : "NO_APLICA",
          savingsAllocation:
            tipo === "AHORRO"
              ? {
                  mode: allocMode,
                  goalId: allocMode === "SINGLE_GOAL" ? effectiveAllocGoalId : undefined,
                }
              : undefined,
          autoSaveFromIncome:
            tipo === "INGRESO" && autoSaveOnIncome && activeWorkspace.pct_ahorro > 0
              ? {
                  enabled: true,
                  pct: activeWorkspace.pct_ahorro,
                  allocationMode: incomeSaveAllocMode,
                }
              : undefined,
        });

        const labelTipo =
          tipo === "INGRESO" ? "Ingreso" : tipo === "AHORRO" ? "Ahorro" : "Gasto";
        showSuccessToast({
          message: `${labelTipo} "${descripcion.trim()}" (${formatMoney(numericMonto, moneda)}) guardado en ${formatPeriodLong(effectiveTargetPeriod)}.`,
        });
      }

      setDescripcion("");
      setMonto("");
      setCategoryId("");
      setSaveAsRecurring(false);
      setAutoSaveOnIncome(false);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const numericMontoPreview = Number(monto);
  const validAmountPreview =
    Number.isFinite(numericMontoPreview) && numericMontoPreview > 0
      ? numericMontoPreview
      : 0;
  const dualPreview =
    validAmountPreview > 0
      ? formatDualMoney(validAmountPreview, moneda, effectiveFxRate)
      : null;

  const perQuotaPreview =
    validAmountPreview > 0
      ? moneda === "USD"
        ? Number((validAmountPreview / cuotasNum).toFixed(2))
        : Math.round(validAmountPreview / cuotasNum)
      : 0;

  const autoSaveIncomeAmount =
    tipo === "INGRESO" && activeWorkspace.pct_ahorro > 0 && validAmountPreview > 0
      ? moneda === "USD"
        ? Number(((validAmountPreview * activeWorkspace.pct_ahorro) / 100).toFixed(2))
        : Math.round((validAmountPreview * activeWorkspace.pct_ahorro) / 100)
      : 0;

  const incomeAutoSaveSlices = useMemo(() => {
    if (
      tipo !== "INGRESO" ||
      !autoSaveOnIncome ||
      incomeSaveAllocMode !== "AUTO_PCT" ||
      autoSaveIncomeAmount <= 0
    ) {
      return [];
    }
    return calculateProportionalDistribution({
      amount: autoSaveIncomeAmount,
      currency: moneda,
      goals: activeWsGoals,
      fxRate: effectiveFxRate,
    });
  }, [
    tipo,
    autoSaveOnIncome,
    incomeSaveAllocMode,
    autoSaveIncomeAmount,
    moneda,
    activeWsGoals,
    effectiveFxRate,
  ]);

  const projectedAhorroTotal =
    targetPeriodBudget.ahorroEjecutado + validAmountPreview;
  const projectedMarginAfterSavings =
    targetPeriodBudget.ingresosTotales -
    Math.max(targetPeriodBudget.ahorroObjetivo, projectedAhorroTotal) -
    targetPeriodBudget.egresosTotales;
  const savingsExceedsFreeCash =
    tipo === "AHORRO" &&
    validAmountPreview > 0 &&
    validAmountPreview > targetPeriodBudget.saldoSinReservaAhorro + 0.01;
  const savingsExcessAmount = savingsExceedsFreeCash
    ? validAmountPreview - Math.max(0, targetPeriodBudget.saldoSinReservaAhorro)
    : 0;
  const savingsExceedsTargetOnly =
    tipo === "AHORRO" &&
    validAmountPreview > 0 &&
    !savingsExceedsFreeCash &&
    projectedAhorroTotal > targetPeriodBudget.ahorroObjetivo + 0.01;

  const fechaDay = Number(fecha.split("-")[2]) || 1;
  const nextMonthFromFecha = addMonthsToPeriod(fecha.slice(0, 7) || selectedPeriod, 1);
  const showLateMonthIncomeHint =
    tipo === "INGRESO" &&
    fechaDay >= 25 &&
    periodoPresupuestario !== nextMonthFromFecha;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Registrar movimiento"
      subtitle={`Espacio activo: ${activeWorkspace.nombre}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-1 dark:border-[#1f2735] dark:bg-[#0d1118]">
          {(["EGRESO", "INGRESO", "AHORRO"] as TransactionType[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handleChangeTipo(t)}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                tipo === t
                  ? t === "INGRESO"
                    ? "bg-emerald-600 text-white"
                    : t === "AHORRO"
                      ? "bg-indigo-600 text-white"
                      : "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                  : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              }`}
            >
              {t === "EGRESO" ? "Gasto" : t === "INGRESO" ? "Ingreso" : "Ahorro / Inv."}
            </button>
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Descripción
          </label>
          <input
            type="text"
            required
            placeholder={PLACEHOLDER_BY_TYPE[tipo]}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className={fieldClass}
          />
          {autoMatchedLabel && (
            <p className="mt-1 flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" /> {autoMatchedLabel}
            </p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              {isCreditCardPurchase && cuotasNum > 1 ? "Monto total de la compra" : "Monto"}
            </label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              placeholder="15000"
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className={`${fieldClass} font-mono-num font-bold`}
            />
            {dualPreview && (
              <p className="font-mono-num mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                Equivale a {dualPreview.secondary} (TC ${effectiveFxRate.toLocaleString("es-AR")})
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Moneda
            </label>
            <select
              value={moneda}
              onChange={(e) => setMoneda(e.target.value as Currency)}
              className={`${fieldClass} font-semibold`}
            >
              <option value="ARS">ARS $</option>
              <option value="USD">USD u$s</option>
            </select>
          </div>
        </div>

        {moneda === "USD" && !isCreditCardPurchase && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/25">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                Tipo de cambio ({activeWorkspace.tipo_dolar_referencia}):
              </span>
              <button
                type="button"
                onClick={async () => {
                  setFxRateTouched(false);
                  await refreshLiveRates(false);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300/80 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-[#171d29] dark:text-emerald-300 dark:hover:bg-emerald-950"
                title="Traer cotización en vivo desde DolarApi"
              >
                <RefreshCw
                  className={`h-3 w-3 ${ratesLoading ? "animate-spin" : ""}`}
                />
                Hoy
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-xs font-bold text-[#747b88] dark:text-[#9ca3af]">
                $
              </span>
              <input
                type="number"
                min="1"
                step="0.01"
                value={customFxRate}
                onChange={(e) => {
                  setFxRateTouched(true);
                  setCustomFxRate(e.target.value);
                }}
                aria-label="Tipo de cambio USD a ARS"
                className="font-mono-num w-24 rounded-lg border border-emerald-300 bg-white px-2 py-1 text-right text-xs font-bold text-[#111318] focus:border-emerald-600 focus:outline-none dark:border-emerald-800 dark:bg-[#11161f] dark:text-[#f3f4f6]"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Categoría
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={fieldClass}
            >
              <option value="">Auto (reglas) / General</option>
              {visibleCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              {tipo === "INGRESO"
                ? "Dónde ingresó"
                : tipo === "AHORRO"
                  ? "Dónde lo guardás"
                  : "Medio de pago"}
            </label>
            <select
              value={metodoPago}
              onChange={(e) => setMetodoPago(e.target.value as PaymentMethod)}
              className={fieldClass}
            >
              {PAYMENT_OPTIONS_BY_TYPE[tipo].map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* DETALLES DE COMPRA CON TARJETA (1 PAGO O CUOTAS) */}
        {tipo === "EGRESO" && metodoPago === "CREDITO" && (
          <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-200">
              <CardIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Detalles de compra con tarjeta
            </div>

            {wsCards.length === 0 ? (
              <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                No tenés tarjetas creadas en este espacio. Podés guardarlo igual como gasto suelto o crear tu tarjeta en la pestaña <strong>Tarjetas</strong>.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Tarjeta
                    </label>
                    <select
                      value={selectedCardId}
                      onChange={(e) => {
                        setSelectedCardId(e.target.value);
                        setCardPeriodTouched(false);
                      }}
                      className={fieldClass}
                    >
                      {wsCards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre} (cierra {c.dia_cierre_habitual} · vto {c.dia_vencimiento_habitual})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Cuotas
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 3, 6, 12].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setCantidadCuotas(String(n))}
                          className={`rounded-lg px-2 py-2 text-xs font-semibold transition ${
                            cuotasNum === n
                              ? "bg-indigo-600 text-white"
                              : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                      <input
                        type="number"
                        min="1"
                        max="36"
                        value={cantidadCuotas}
                        onChange={(e) => setCantidadCuotas(e.target.value)}
                        aria-label="Cantidad de cuotas"
                        className="font-mono-num w-14 rounded-lg border border-[#e2dfd6] bg-white px-2 py-2 text-center text-xs font-bold text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200/80 bg-white/80 px-2.5 py-2 text-[11px] dark:border-indigo-800/60 dark:bg-[#11161f]/80">
                  <div>
                    <span className="text-[#49505b] dark:text-[#d1d5db]">
                      Cierra el {selectedCard?.dia_cierre_habitual ?? 20} · vence el{" "}
                      {selectedCard?.dia_vencimiento_habitual ?? 5} → entra en{" "}
                      <strong className="text-indigo-700 dark:text-indigo-300">
                        {formatPeriodLong(cardFirstPeriod)}
                      </strong>
                    </span>
                    {validAmountPreview > 0 && (
                      <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                        {cuotasNum === 1
                          ? `1 pago de ${formatMoney(perQuotaPreview, moneda)}`
                          : `${cuotasNum} cuotas de ${formatMoney(perQuotaPreview, moneda)}`}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                      1° resumen:
                    </span>
                    <input
                      type="month"
                      value={cardFirstPeriod}
                      onChange={(e) => {
                        setCardFirstPeriod(e.target.value);
                        setCardPeriodTouched(true);
                      }}
                      className="font-mono-num rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-bold text-indigo-950 dark:border-indigo-800 dark:bg-[#171d29] dark:text-indigo-200"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {tipo === "EGRESO" && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 sm:grid-cols-2 dark:border-[#1f2735] dark:bg-[#171d29]/60">
            {(!isCreditCardPurchase || cuotasNum === 1) && (
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-[#747b88] dark:text-[#9ca3af]">
                  ¿Es fijo o variable?
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEsFijo(true)}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      esFijo
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                    }`}
                  >
                    Fijo
                  </button>
                  <button
                    type="button"
                    onClick={() => setEsFijo(false)}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      !esFijo
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                    }`}
                  >
                    Variable
                  </button>
                </div>
              </div>
            )}
            <div className={isCreditCardPurchase && cuotasNum > 1 ? "sm:col-span-2" : ""}>
              <span className="mb-1.5 block text-xs font-semibold text-[#747b88] dark:text-[#9ca3af]">
                ¿Necesario o evitable?
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setEsNecesario(true)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    esNecesario
                      ? "bg-sky-600 text-white"
                      : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                  }`}
                >
                  Necesario
                </button>
                <button
                  type="button"
                  onClick={() => setEsNecesario(false)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    !esNecesario
                      ? "bg-amber-500 text-white dark:text-[#0a0d12]"
                      : "border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#9ca3af]"
                  }`}
                >
                  Evitable
                </button>
              </div>
            </div>
          </div>
        )}

        {/* FECHA ÚNICA + MÁS OPCIONES */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="min-w-[160px] flex-1">
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Fecha
              </label>
              <DateInput
                value={fecha}
                onChange={handleChangeFecha}
                required
                ariaLabel="Fecha"
                className={`${fieldClass} font-mono-num`}
              />
            </div>
            {!isCreditCardPurchase && (
              <button
                type="button"
                onClick={() => setShowMoreOptions(!showMoreOptions)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3 py-2.5 text-xs font-semibold text-[#49505b] transition hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
              >
                {showMoreOptions ? (
                  <>
                    <ChevronUp className="h-3.5 w-3.5" /> Menos opciones
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3.5 w-3.5" /> Más opciones
                  </>
                )}
              </button>
            )}
          </div>

          {!isCreditCardPurchase && periodoPresupuestario !== fecha.slice(0, 7) && (
            <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
              Se imputará al presupuesto de{" "}
              <strong>{formatPeriodLong(periodoPresupuestario)}</strong>.
            </p>
          )}

          {showLateMonthIncomeHint && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/30 dark:text-emerald-200">
              <span>
                ¿Este ingreso de fin de mes es para vivir{" "}
                <strong>{formatPeriodLong(nextMonthFromFecha)}</strong>?
              </span>
              <button
                type="button"
                onClick={() => {
                  setPeriodoPresupuestario(nextMonthFromFecha);
                  setCustomPeriodTouched(true);
                }}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
              >
                Imputar a {formatPeriodLong(nextMonthFromFecha)}
              </button>
            </div>
          )}

          {showMoreOptions && !isCreditCardPurchase && (
            <div className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Imputar al presupuesto de otro mes (opcional)
                </label>
                <input
                  type="month"
                  value={periodoPresupuestario}
                  onChange={(e) => {
                    setPeriodoPresupuestario(e.target.value);
                    setCustomPeriodTouched(true);
                  }}
                  className={`${fieldClass} font-mono-num`}
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={saveAsRecurring}
                  onChange={(e) => setSaveAsRecurring(e.target.checked)}
                />
                <span className="font-medium text-[#111318] dark:text-[#f3f4f6]">
                  Repetir todos los meses (guardar en Plantillas Fijas)
                </span>
              </label>
            </div>
          )}
        </div>

        {isShared && tipo === "EGRESO" && (
          <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
            <span className="block text-xs font-bold text-indigo-950 dark:text-indigo-200">
              Origen de fondos (Espacio compartido)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOrigenFondos("POZO_COMUN")}
                className={`rounded-lg py-2 text-xs font-semibold ${
                  origenFondos === "POZO_COMUN"
                    ? "bg-indigo-600 text-white"
                    : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
                }`}
              >
                Pagado del Pozo Común
              </button>
              <button
                type="button"
                onClick={() => setOrigenFondos("BOLSILLO_PERSONAL")}
                className={`rounded-lg py-2 text-xs font-semibold ${
                  origenFondos === "BOLSILLO_PERSONAL"
                    ? "bg-indigo-600 text-white"
                    : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
                }`}
              >
                Con mi bolsillo personal
              </button>
            </div>
            {origenFondos === "BOLSILLO_PERSONAL" && (
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">
                  Cómo se reintegra
                </label>
                <select
                  value={modoReintegro}
                  onChange={(e) =>
                    setModoReintegro(e.target.value as ReimbursementMode)
                  }
                  className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-xs font-medium dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#f3f4f6]"
                >
                  <option value="DESDE_POZO">
                    Que el Pozo Común me devuelva el 100%
                  </option>
                  <option value="ENTRE_MIEMBROS">
                    Compensar entre pareja según % de aporte
                  </option>
                </select>
              </div>
            )}
          </div>
        )}

        {tipo === "AHORRO" && (
          <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-200">
              <PiggyBank className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Destino del ahorro (Objetivos)
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "AUTO_PCT", label: "Repartir según mis %" },
                  { id: "SINGLE_GOAL", label: "Objetivo puntual" },
                  { id: "UNASSIGNED", label: "Ahorro libre" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAllocMode(opt.id)}
                  className={`rounded-lg px-2 py-2 text-[11px] font-semibold transition ${
                    allocMode === opt.id
                      ? "bg-indigo-600 text-white"
                      : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {allocMode === "AUTO_PCT" && (
              <div className="rounded-lg border border-indigo-200/80 bg-white/80 p-2.5 text-[11px] dark:border-indigo-800/60 dark:bg-[#11161f]/80">
                {!hasWeightedGoals ? (
                  <p className="text-[#747b88] dark:text-[#9ca3af]">
                    Todavía no asignaste porcentajes a tus objetivos en la pestaña Ahorros. Este monto quedará como ahorro libre.
                  </p>
                ) : splitPreviewSlices.length === 0 ? (
                  <p className="text-[#747b88] dark:text-[#9ca3af]">
                    Ingresá un monto para ver cuánto va a cada cajita según tus porcentajes.
                  </p>
                ) : (
                  <div className="space-y-1">
                    <p className="font-semibold text-indigo-900 dark:text-indigo-200">
                      Vista previa del reparto automático:
                    </p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {splitPreviewSlices.map((s) => (
                        <span
                          key={s.goalId}
                          className="font-mono-num font-semibold text-[#111318] dark:text-[#f3f4f6]"
                        >
                          {s.goalName} ({s.porcentaje}%): +
                          {formatMoney(s.deltaInGoalCurrency, s.goalCurrency)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {allocMode === "SINGLE_GOAL" && (
              <div>
                {activeWsGoals.length === 0 ? (
                  <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                    No hay objetivos activos en este espacio. Crealos en la pestaña Ahorros.
                  </p>
                ) : (
                  <select
                    value={effectiveAllocGoalId}
                    onChange={(e) => setAllocGoalId(e.target.value)}
                    className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-2 text-xs font-medium dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#f3f4f6]"
                  >
                    {activeWsGoals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.nombre} ({g.moneda} · actual{" "}
                        {formatMoney(g.monto_asignado, g.moneda)})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {allocMode === "UNASSIGNED" && (
              <p className="text-[11px] text-indigo-800 dark:text-indigo-300">
                Se suma a tu patrimonio ahorrado como saldo libre para asignar más adelante.
              </p>
            )}

            {savingsExceedsFreeCash && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50/90 p-2.5 text-[11px] text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>
                  Atención: este ahorro supera tu saldo libre del mes (
                  <strong className="font-mono-num">
                    {formatMoney(targetPeriodBudget.saldoSinReservaAhorro, moneda)}
                  </strong>
                  ) en{" "}
                  <strong className="font-mono-num">
                    {formatMoney(savingsExcessAmount, moneda)}
                  </strong>
                  . Tu margen disponible quedará en{" "}
                  <strong className="font-mono-num">
                    {formatMoney(projectedMarginAfterSavings, moneda)}
                  </strong>
                  . Confirmalo solo si proviene de ahorros previos o falta cargar un ingreso.
                </span>
              </div>
            )}

            {savingsExceedsTargetOnly && (
              <p className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-2 text-[11px] font-medium text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                Esto suma ahorro extra por encima de tu meta y reducirá tu margen disponible a{" "}
                <strong className="font-mono-num">
                  {formatMoney(projectedMarginAfterSavings, moneda)}
                </strong>
                .
              </p>
            )}
          </div>
        )}

        {tipo === "INGRESO" && activeWorkspace.pct_ahorro > 0 && (
          <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-800/70 dark:bg-emerald-950/25">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={autoSaveOnIncome}
                onChange={(e) => setAutoSaveOnIncome(e.target.checked)}
                className="mt-0.5"
              />
              <span className="font-semibold text-emerald-950 dark:text-emerald-100">
                Separar automáticamente mi {activeWorkspace.pct_ahorro}%
                {autoSaveIncomeAmount > 0
                  ? ` (${formatMoney(autoSaveIncomeAmount, moneda)})`
                  : ""}{" "}
                como movimiento de Ahorro
              </span>
            </label>

            {autoSaveOnIncome && (
              <div className="space-y-2 pl-6">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIncomeSaveAllocMode("AUTO_PCT")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      incomeSaveAllocMode === "AUTO_PCT"
                        ? "bg-emerald-600 text-white"
                        : "border border-emerald-200 bg-white text-[#49505b] dark:border-emerald-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
                    }`}
                  >
                    Repartir según mis %
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncomeSaveAllocMode("UNASSIGNED")}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      incomeSaveAllocMode === "UNASSIGNED"
                        ? "bg-emerald-600 text-white"
                        : "border border-emerald-200 bg-white text-[#49505b] dark:border-emerald-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
                    }`}
                  >
                    Ahorro libre
                  </button>
                </div>

                {incomeSaveAllocMode === "AUTO_PCT" &&
                  incomeAutoSaveSlices.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-emerald-900 dark:text-emerald-200">
                      {incomeAutoSaveSlices.map((s) => (
                        <span key={s.goalId} className="font-mono-num font-semibold">
                          {s.goalName}: +
                          {formatMoney(s.deltaInGoalCurrency, s.goalCurrency)}
                        </span>
                      ))}
                    </div>
                  )}
              </div>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-3 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          <PlusCircle className="h-4 w-4" />
          {saving
            ? "Guardando..."
            : isCreditCardPurchase
              ? "Guardar compra en tarjeta"
              : tipo === "INGRESO"
                ? "Guardar ingreso"
                : tipo === "AHORRO"
                  ? "Guardar ahorro"
                  : "Guardar gasto"}
        </button>
      </form>
    </Modal>
  );
}

export function SharedContributionModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { createSharedContribution, state } = useFinance();
  const [monto, setMonto] = useState("450000");
  const [moneda, setMoneda] = useState<Currency>("ARS");
  const [descripcion, setDescripcion] = useState("Aporte mensual al Fondo Casa");
  const [saving, setSaving] = useState(false);

  const hasBoth =
    state.workspaces.some((w) => w.tipo === "PERSONAL") &&
    state.workspaces.some((w) => w.tipo === "SHARED");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(monto);
    if (!Number.isFinite(numeric) || numeric <= 0) return;
    setSaving(true);
    try {
      await createSharedContribution({
        monto: numeric,
        moneda,
        descripcion: descripcion.trim() || undefined,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Aportar al Fondo Común"
      subtitle="Operación vinculada entre tu espacio Personal y la Casa"
    >
      {!hasBoth ? (
        <p className="text-sm text-[#49505b] dark:text-[#9ca3af]">
          Necesitás pertenecer a un espacio Personal y uno Compartido para realizar aportes vinculados.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-200">
            En un solo paso se registra un <strong>Egreso</strong> en tu espacio Personal y un{" "}
            <strong>Ingreso</strong> en el Fondo Común / Casa sin duplicar gastos.
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Monto del aporte
              </label>
              <input
                type="number"
                required
                min="1"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                className={`${fieldClass} font-mono-num font-bold`}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Moneda
              </label>
              <select
                value={moneda}
                onChange={(e) => setMoneda(e.target.value as Currency)}
                className={`${fieldClass} font-semibold`}
              >
                <option value="ARS">ARS $</option>
                <option value="USD">USD u$s</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Descripción
            </label>
            <input
              type="text"
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              className={fieldClass}
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            <ArrowRightLeft className="h-4 w-4" />
            {saving ? "Transfiriendo..." : "Confirmar aporte al fondo"}
          </button>
        </form>
      )}
    </Modal>
  );
}

export function CashArqueoModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { cashWallet, reconcileCashWallet, activeWorkspace } = useFinance();
  const [physicalCash, setPhysicalCash] = useState(
    String(Math.max(0, cashWallet.saldoTeoricoArs))
  );
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPhysicalCash(String(Math.max(0, cashWallet.saldoTeoricoArs)));
      setResultMsg(null);
    }
  }, [open, cashWallet.saldoTeoricoArs]);

  const numericPhysical = Number(physicalCash);
  const diff = Number.isFinite(numericPhysical)
    ? Math.round(numericPhysical - cashWallet.saldoTeoricoArs)
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(numericPhysical) || numericPhysical < 0) return;
    const res = await reconcileCashWallet(numericPhysical);
    if (!res.adjusted) {
      setResultMsg("Tu billetera ya coincide exactamente con el saldo teórico.");
    } else {
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Arqueo rápido de efectivo"
      subtitle={`Billetera física en ${activeWorkspace.nombre}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
          <div className="flex items-center justify-between text-xs text-[#49505b] dark:text-[#9ca3af]">
            <span>Saldo teórico en sistema:</span>
            <span className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(cashWallet.saldoTeoricoArs, "ARS")}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
            Contá los billetes que tenés hoy en la billetera. Si gastaste efectivo chico y no lo anotaste, la app genera un único ajuste por la diferencia.
          </p>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Efectivo físico en mano ahora (ARS)
          </label>
          <input
            type="number"
            min="0"
            required
            value={physicalCash}
            onChange={(e) => setPhysicalCash(e.target.value)}
            className={`${fieldClass} font-mono-num text-base font-bold`}
          />
        </div>

        {diff !== 0 && (
          <div
            className={`rounded-xl border p-3 text-xs font-medium ${
              diff < 0
                ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200"
                : "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/35 dark:text-emerald-200"
            }`}
          >
            {diff < 0 ? (
              <>
                Se creará un gasto automático de{" "}
                <strong className="font-mono-num">
                  {formatMoney(Math.abs(diff), "ARS")}
                </strong>{" "}
                (<em>Gastos menores en efectivo / Variable Evitable</em>).
              </>
            ) : (
              <>
                Se creará un ingreso de ajuste positivo de{" "}
                <strong className="font-mono-num">{formatMoney(diff, "ARS")}</strong>.
              </>
            )}
          </div>
        )}

        {resultMsg && (
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {resultMsg}
          </p>
        )}

        <button
          type="submit"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-3 text-sm font-semibold text-white transition hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          <Banknote className="h-4 w-4" />
          Cuadrar billetera de efectivo
        </button>
      </form>
    </Modal>
  );
}
