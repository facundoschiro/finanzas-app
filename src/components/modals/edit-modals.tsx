"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  CreditCard as CardIcon,
  RefreshCw,
} from "lucide-react";
import { DateInput, Modal } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { suggestFirstStatementPeriod } from "@/lib/finance/installments";
import {
  formatDualMoney,
  formatMoney,
  formatPeriodLong,
  getEffectiveTransactionPeriod,
} from "@/lib/utils";
import type {
  CardStatementOverride,
  Currency,
  FundOrigin,
  InstallmentPlan,
  PaymentMethod,
  RecurringTemplate,
  ReimbursementMode,
  Transaction,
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

function TypeSelectorTabs({
  value,
  onChange,
}: {
  value: TransactionType;
  onChange: (next: TransactionType) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-1 dark:border-[#1f2735] dark:bg-[#0d1118]">
      {(["EGRESO", "INGRESO", "AHORRO"] as TransactionType[]).map((t) => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(t)}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            value === t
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
  );
}

function SharedOriginSection({
  origenFondos,
  onChangeOrigen,
  modoReintegro,
  onChangeModo,
}: {
  origenFondos: FundOrigin;
  onChangeOrigen: (next: FundOrigin) => void;
  modoReintegro: ReimbursementMode;
  onChangeModo: (next: ReimbursementMode) => void;
}) {
  return (
    <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
      <span className="block text-xs font-bold text-indigo-950 dark:text-indigo-200">
        Origen de fondos (Espacio compartido)
      </span>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChangeOrigen("POZO_COMUN")}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            origenFondos === "POZO_COMUN"
              ? "bg-indigo-600 text-white"
              : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
          }`}
        >
          Pagado del Pozo Común
        </button>
        <button
          type="button"
          onClick={() => onChangeOrigen("BOLSILLO_PERSONAL")}
          className={`rounded-lg py-2 text-xs font-semibold transition ${
            origenFondos === "BOLSILLO_PERSONAL"
              ? "bg-indigo-600 text-white"
              : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
          }`}
        >
          Pagué yo (Bolsillo personal)
        </button>
      </div>
      {origenFondos === "BOLSILLO_PERSONAL" && (
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => onChangeModo("DESDE_POZO")}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
              modoReintegro === "DESDE_POZO"
                ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
            }`}
          >
            Reintegrar desde el Pozo (100%)
          </button>
          <button
            type="button"
            onClick={() => onChangeModo("ENTRE_MIEMBROS")}
            className={`rounded-lg py-1.5 text-[11px] font-semibold transition ${
              modoReintegro === "ENTRE_MIEMBROS"
                ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                : "border border-indigo-200 bg-white text-[#49505b] dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#d1d5db]"
            }`}
          >
            Dividir con mi pareja (%)
          </button>
        </div>
      )}
    </div>
  );
}

export function EditTransactionModal({
  transaction,
  onClose,
}: {
  transaction: Transaction | null;
  onClose: () => void;
}) {
  const {
    state,
    activeWorkspace,
    currentFxRate,
    ratesLoading,
    refreshLiveRates,
    updateTransaction,
    showSuccessToast,
  } = useFinance();

  const isShared = activeWorkspace.tipo === "SHARED";
  const visibleCategories = useMemo(
    () =>
      state.categories.filter(
        (c) => c.workspace_id === null || c.workspace_id === activeWorkspace.id
      ),
    [state.categories, activeWorkspace.id]
  );

  const [tipo, setTipo] = useState<TransactionType>("EGRESO");
  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState<Currency>("ARS");
  const [fxRateInput, setFxRateInput] = useState("");
  const [fecha, setFecha] = useState("");
  const [periodoPresupuestario, setPeriodoPresupuestario] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>("TRANSFERENCIA");
  const [esFijo, setEsFijo] = useState(false);
  const [esNecesario, setEsNecesario] = useState(true);
  const [origenFondos, setOrigenFondos] = useState<FundOrigin>("BOLSILLO_PERSONAL");
  const [modoReintegro, setModoReintegro] = useState<ReimbursementMode>("DESDE_POZO");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!transaction) return;
    setTipo(transaction.tipo);
    setDescripcion(transaction.descripcion);
    setMonto(String(transaction.monto));
    setMoneda(transaction.moneda);
    setFxRateInput(
      String(
        transaction.fx_rate_snapshot > 0
          ? transaction.fx_rate_snapshot
          : currentFxRate > 0
            ? currentFxRate
            : ""
      )
    );
    setFecha(transaction.fecha);
    setPeriodoPresupuestario(getEffectiveTransactionPeriod(transaction));
    setCategoryId(transaction.category_id ?? "");
    setMetodoPago(transaction.metodo_pago);
    setEsFijo(transaction.es_fijo);
    setEsNecesario(transaction.es_necesario);
    setOrigenFondos(transaction.origen_fondos ?? "BOLSILLO_PERSONAL");
    setModoReintegro(
      transaction.modo_reintegro === "NO_APLICA"
        ? "DESDE_POZO"
        : transaction.modo_reintegro
    );
    setErrorMsg(null);
    setSaving(false);
  }, [transaction, currentFxRate]);

  const handleChangeTipo = (nextTipo: TransactionType) => {
    setTipo(nextTipo);
    const allowed = PAYMENT_OPTIONS_BY_TYPE[nextTipo];
    if (!allowed.some((opt) => opt.value === metodoPago)) {
      setMetodoPago(allowed[0].value);
    }
  };

  const parsedFx = Number(fxRateInput);
  const effectiveFxRate =
    moneda === "USD" && Number.isFinite(parsedFx) && parsedFx > 0
      ? parsedFx
      : currentFxRate;
  const numericPreview = Number(monto);
  const dualPreview =
    Number.isFinite(numericPreview) && numericPreview > 0
      ? formatDualMoney(numericPreview, moneda, effectiveFxRate)
      : null;

  const paymentOptions = PAYMENT_OPTIONS_BY_TYPE[tipo];
  const hasCurrentMethod = paymentOptions.some((opt) => opt.value === metodoPago);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transaction) return;
    const numericMonto = Number(monto);
    if (!descripcion.trim() || !Number.isFinite(numericMonto) || numericMonto <= 0) {
      setErrorMsg("Ingresá una descripción y un monto válido mayor a 0.");
      return;
    }
    if (!fecha) {
      setErrorMsg("Ingresá una fecha válida (dd/mm/aaaa).");
      return;
    }

    const fxSnapshot =
      Number.isFinite(parsedFx) && parsedFx > 0 ? parsedFx : currentFxRate;

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await updateTransaction(transaction.id, {
        tipo,
        descripcion: descripcion.trim(),
        monto: numericMonto,
        moneda,
        fx_rate_snapshot: fxSnapshot > 0 ? fxSnapshot : undefined,
        es_fijo: tipo === "EGRESO" ? esFijo : true,
        es_necesario: tipo === "EGRESO" ? esNecesario : true,
        category_id: categoryId || null,
        metodo_pago: metodoPago,
        fecha,
        periodo_presupuestario: periodoPresupuestario || fecha.slice(0, 7),
        origen_fondos: isShared ? origenFondos : null,
        modo_reintegro:
          isShared && tipo === "EGRESO" && origenFondos === "BOLSILLO_PERSONAL"
            ? modoReintegro
            : "NO_APLICA",
      });

      if (!res.ok) {
        setErrorMsg(res.error ?? "No se pudo guardar los cambios.");
        return;
      }

      showSuccessToast({ message: "Movimiento actualizado." });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(transaction)}
      onClose={onClose}
      title="Editar movimiento"
      subtitle={`Espacio activo: ${activeWorkspace.nombre}`}
      maxWidthClass="sm:max-w-lg"
      preventClose={saving}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <TypeSelectorTabs value={tipo} onChange={handleChangeTipo} />

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Descripción
          </label>
          <input
            type="text"
            required
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className={fieldClass}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Monto
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className={`${fieldClass} font-mono-num font-bold`}
            />
            {dualPreview && (
              <p className="font-mono-num mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                Equivale a {dualPreview.secondary} (TC $
                {effectiveFxRate.toLocaleString("es-AR")})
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
              <option value="USD">USD U$S</option>
            </select>
          </div>
        </div>

        {moneda === "USD" && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs dark:border-emerald-900/60 dark:bg-emerald-950/25">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                Tipo de cambio ({activeWorkspace.tipo_dolar_referencia}):
              </span>
              <button
                type="button"
                onClick={async () => {
                  await refreshLiveRates(false);
                  if (currentFxRate > 0) setFxRateInput(String(currentFxRate));
                }}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300/80 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-[#171d29] dark:text-emerald-300 dark:hover:bg-emerald-950"
                title="Aplicar cotización actual desde DolarApi"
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
                value={fxRateInput}
                onChange={(e) => setFxRateInput(e.target.value)}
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
              <option value="">General / Otros</option>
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
              {paymentOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              {!hasCurrentMethod && (
                <option value={metodoPago}>{metodoPago}</option>
              )}
            </select>
          </div>
        </div>

        {tipo === "EGRESO" && (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 sm:grid-cols-2 dark:border-[#1f2735] dark:bg-[#171d29]/60">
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

            <div>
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Fecha
            </label>
            <DateInput
              value={fecha}
              onChange={(nextIso) => {
                setFecha(nextIso);
                if (
                  nextIso &&
                  transaction &&
                  periodoPresupuestario === transaction.fecha.slice(0, 7)
                ) {
                  setPeriodoPresupuestario(nextIso.slice(0, 7));
                }
              }}
              required
              ariaLabel="Fecha del movimiento"
              className={`${fieldClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Período presupuestario
            </label>
            <input
              type="month"
              value={periodoPresupuestario}
              onChange={(e) => {
                if (e.target.value) setPeriodoPresupuestario(e.target.value);
              }}
              className={`${fieldClass} font-mono-num`}
            />
          </div>
        </div>

        {isShared && tipo === "EGRESO" && (
          <SharedOriginSection
            origenFondos={origenFondos}
            onChangeOrigen={setOrigenFondos}
            modoReintegro={modoReintegro}
            onChangeModo={setModoReintegro}
          />
        )}

        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-3 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          <CheckCircle2 className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar cambios"}
        </button>
      </form>
    </Modal>
  );
}

export function EditInstallmentPlanModal({
  plan,
  onClose,
}: {
  plan: InstallmentPlan | null;
  onClose: () => void;
}) {
  const {
    state,
    activeWorkspace,
    currentFxRate,
    updateInstallmentPlan,
    showSuccessToast,
  } = useFinance();

  const isShared = activeWorkspace.tipo === "SHARED";
  const wsCards = useMemo(
    () => state.creditCards.filter((c) => c.workspace_id === activeWorkspace.id),
    [state.creditCards, activeWorkspace.id]
  );
  const visibleCategories = useMemo(
    () =>
      state.categories.filter(
        (c) => c.workspace_id === null || c.workspace_id === activeWorkspace.id
      ),
    [state.categories, activeWorkspace.id]
  );

  const [descripcion, setDescripcion] = useState("");
  const [cardId, setCardId] = useState("");
  const [montoTotal, setMontoTotal] = useState("");
  const [moneda, setMoneda] = useState<Currency>("ARS");
  const [cantidadCuotas, setCantidadCuotas] = useState("1");
  const [fechaCompra, setFechaCompra] = useState("");
  const [firstPeriod, setFirstPeriod] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [esFijo, setEsFijo] = useState(false);
  const [esNecesario, setEsNecesario] = useState(true);
  const [origenFondos, setOrigenFondos] = useState<FundOrigin>("BOLSILLO_PERSONAL");
  const [modoReintegro, setModoReintegro] = useState<ReimbursementMode>("DESDE_POZO");
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!plan) return;
    const planInsts = state.installments
      .filter((i) => i.plan_id === plan.id)
      .sort((a, b) => a.numero_cuota - b.numero_cuota);
    const card = wsCards.find((c) => c.id === plan.card_id);
    const derivedFirst =
      planInsts[0]?.periodo_resumen ??
      suggestFirstStatementPeriod(
        plan.fecha_compra,
        card?.dia_cierre_habitual ?? 20,
        card?.dia_vencimiento_habitual ?? 5
      );

    setDescripcion(plan.descripcion);
    setCardId(plan.card_id);
    setMontoTotal(String(plan.monto_total));
    setMoneda(plan.moneda);
    setCantidadCuotas(String(plan.cantidad_cuotas));
    setFechaCompra(plan.fecha_compra);
    setFirstPeriod(derivedFirst);
    setCategoryId(plan.category_id ?? "");
    setEsFijo(Boolean(plan.es_fijo));
    setEsNecesario(plan.es_necesario);
    setOrigenFondos(plan.origen_fondos ?? "BOLSILLO_PERSONAL");
    setModoReintegro(
      plan.modo_reintegro === "NO_APLICA" ? "DESDE_POZO" : plan.modo_reintegro
    );
    setErrorMsg(null);
    setSaving(false);
  }, [plan, state.installments, wsCards]);

  const selectedCard = wsCards.find((c) => c.id === cardId);
  const suggestedPeriod =
    selectedCard && fechaCompra
      ? suggestFirstStatementPeriod(
          fechaCompra,
          selectedCard.dia_cierre_habitual,
          selectedCard.dia_vencimiento_habitual
        )
      : null;

  const cuotasNum = Math.max(1, Math.min(36, Math.floor(Number(cantidadCuotas) || 1)));
  const numericTotal = Number(montoTotal);
  const perQuotaPreview =
    Number.isFinite(numericTotal) && numericTotal > 0 ? numericTotal / cuotasNum : 0;
  const dualPreview =
    Number.isFinite(numericTotal) && numericTotal > 0
      ? formatDualMoney(numericTotal, moneda, currentFxRate)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    if (!descripcion.trim() || !Number.isFinite(numericTotal) || numericTotal <= 0) {
      setErrorMsg("Ingresá una descripción y un monto total válido mayor a 0.");
      return;
    }
    if (!fechaCompra || !firstPeriod) {
      setErrorMsg("Completá la fecha de compra y el primer resumen.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await updateInstallmentPlan(plan.id, {
        card_id: cardId || plan.card_id,
        descripcion: descripcion.trim(),
        monto_total: numericTotal,
        moneda,
        cantidad_cuotas: cuotasNum,
        fecha_compra: fechaCompra,
        first_period: firstPeriod,
        es_fijo: esFijo,
        es_necesario: esNecesario,
        category_id: categoryId || null,
        origen_fondos: isShared ? origenFondos : null,
        modo_reintegro:
          isShared && origenFondos === "BOLSILLO_PERSONAL"
            ? modoReintegro
            : "NO_APLICA",
      });

      if (!res.ok) {
        setErrorMsg(res.error ?? "No se pudo actualizar la compra en tarjeta.");
        return;
      }

      showSuccessToast({ message: "Compra en tarjeta actualizada." });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(plan)}
      onClose={onClose}
      title="Editar compra en tarjeta"
      subtitle={`Espacio activo: ${activeWorkspace.nombre}`}
      maxWidthClass="sm:max-w-lg"
      preventClose={saving}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Descripción
          </label>
          <input
            type="text"
            required
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className={fieldClass}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              {cuotasNum > 1 ? "Monto total de la compra" : "Monto"}
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={montoTotal}
              onChange={(e) => setMontoTotal(e.target.value)}
              className={`${fieldClass} font-mono-num font-bold`}
            />
            {dualPreview && (
              <p className="font-mono-num mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                Equivale a {dualPreview.secondary} (TC $
                {currentFxRate.toLocaleString("es-AR")})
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
              <option value="USD">USD U$S</option>
            </select>
          </div>
        </div>

        {/* DETALLES DE COMPRA CON TARJETA (MISMO CONTENEDOR INDIGO QUE CREAR) */}
        <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
          <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-950 dark:text-indigo-200">
            <CardIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Detalles de compra con tarjeta
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Tarjeta
              </label>
              <select
                value={cardId}
                onChange={(e) => setCardId(e.target.value)}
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
                  {formatPeriodLong(firstPeriod)}
                </strong>
              </span>
              {perQuotaPreview > 0 && (
                <p className="font-mono-num font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {cuotasNum === 1
                    ? `1 pago de ${formatMoney(perQuotaPreview, moneda)}`
                    : `${cuotasNum} cuotas de ${formatMoney(perQuotaPreview, moneda)}`}
                </p>
              )}
              {suggestedPeriod && suggestedPeriod !== firstPeriod && (
                <button
                  type="button"
                  onClick={() => setFirstPeriod(suggestedPeriod)}
                  className="mt-0.5 text-[10px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                >
                  Sugerido según tarjeta: usar {formatPeriodLong(suggestedPeriod)}
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                1° resumen:
              </span>
              <input
                type="month"
                value={firstPeriod}
                onChange={(e) => {
                  if (e.target.value) setFirstPeriod(e.target.value);
                }}
                className="font-mono-num rounded-lg border border-indigo-200 bg-white px-2 py-1 text-[11px] font-bold text-indigo-950 dark:border-indigo-800 dark:bg-[#171d29] dark:text-indigo-200"
              />
            </div>
          </div>
        </div>

        {/* CLASIFICACIÓN 2x2 (MISMO CONTENEDOR GRIS CÁLIDO QUE CREAR) */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 sm:grid-cols-2 dark:border-[#1f2735] dark:bg-[#171d29]/60">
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

          <div>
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Fecha de compra
            </label>
            <DateInput
              value={fechaCompra}
              onChange={setFechaCompra}
              required
              ariaLabel="Fecha de compra"
              className={`${fieldClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Categoría
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={fieldClass}
            >
              <option value="">General / Otros</option>
              {visibleCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
        </div>

        {isShared && (
          <SharedOriginSection
            origenFondos={origenFondos}
            onChangeOrigen={setOrigenFondos}
            modoReintegro={modoReintegro}
            onChangeModo={setModoReintegro}
          />
        )}

        {errorMsg && (
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-3 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          <CheckCircle2 className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar cambios"}
        </button>
      </form>
    </Modal>
  );
}

export function EditRecurringTemplateModal({
  template,
  onClose,
}: {
  template: RecurringTemplate | null;
  onClose: () => void;
}) {
  const {
    state,
    activeWorkspace,
    currentFxRate,
    updateRecurringTemplate,
    showSuccessToast,
  } = useFinance();

  const visibleCategories = useMemo(
    () =>
      state.categories.filter(
        (c) => c.workspace_id === null || c.workspace_id === activeWorkspace.id
      ),
    [state.categories, activeWorkspace.id]
  );

  const [tipo, setTipo] = useState<TransactionType>("EGRESO");
  const [descripcion, setDescripcion] = useState("");
  const [monto, setMonto] = useState("");
  const [moneda, setMoneda] = useState<Currency>("ARS");
  const [diaHabitual, setDiaHabitual] = useState("1");
  const [categoryId, setCategoryId] = useState("");
  const [metodoPago, setMetodoPago] = useState<PaymentMethod>("TRANSFERENCIA");
  const [esNecesario, setEsNecesario] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!template) return;
    setTipo(template.tipo);
    setDescripcion(template.descripcion);
    setMonto(String(template.monto));
    setMoneda(template.moneda);
    setDiaHabitual(String(template.dia_habitual));
    setCategoryId(template.category_id ?? "");
    setMetodoPago(template.metodo_pago);
    setEsNecesario(template.es_necesario);
    setSaving(false);
  }, [template]);

  const handleChangeTipo = (nextTipo: TransactionType) => {
    setTipo(nextTipo);
    const allowed = PAYMENT_OPTIONS_BY_TYPE[nextTipo];
    if (!allowed.some((opt) => opt.value === metodoPago)) {
      setMetodoPago(allowed[0].value);
    }
  };

  const numericPreview = Number(monto);
  const dualPreview =
    Number.isFinite(numericPreview) && numericPreview > 0
      ? formatDualMoney(numericPreview, moneda, currentFxRate)
      : null;

  const paymentOptions = PAYMENT_OPTIONS_BY_TYPE[tipo];
  const hasCurrentMethod = paymentOptions.some((opt) => opt.value === metodoPago);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!template) return;
    const numericMonto = Number(monto);
    if (!descripcion.trim() || !Number.isFinite(numericMonto) || numericMonto <= 0) {
      return;
    }

    setSaving(true);
    try {
      await updateRecurringTemplate(template.id, {
        tipo,
        descripcion: descripcion.trim(),
        monto: numericMonto,
        moneda,
        dia_habitual: Math.min(31, Math.max(1, Math.floor(Number(diaHabitual) || 1))),
        category_id: categoryId || null,
        metodo_pago: metodoPago,
        es_necesario: tipo === "EGRESO" ? esNecesario : true,
      });
      showSuccessToast({ message: "Plantilla recurrente actualizada." });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(template)}
      onClose={onClose}
      title="Editar fijo recurrente"
      subtitle={`Espacio activo: ${activeWorkspace.nombre}`}
      maxWidthClass="sm:max-w-lg"
      preventClose={saving}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <TypeSelectorTabs value={tipo} onChange={handleChangeTipo} />

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Nombre / Descripción
          </label>
          <input
            type="text"
            required
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className={fieldClass}
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Monto base
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={monto}
              onChange={(e) => setMonto(e.target.value)}
              className={`${fieldClass} font-mono-num font-bold`}
            />
            {dualPreview && (
              <p className="font-mono-num mt-1 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                Equivale a {dualPreview.secondary}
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
              <option value="USD">USD U$S</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Día habitual del mes
            </label>
            <input
              type="number"
              min="1"
              max="31"
              required
              value={diaHabitual}
              onChange={(e) => setDiaHabitual(e.target.value)}
              className={`${fieldClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              {tipo === "INGRESO"
                ? "Dónde ingresa"
                : tipo === "AHORRO"
                  ? "Dónde lo guardás"
                  : "Medio de pago"}
            </label>
            <select
              value={metodoPago}
              onChange={(e) => setMetodoPago(e.target.value as PaymentMethod)}
              className={fieldClass}
            >
              {paymentOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              {!hasCurrentMethod && (
                <option value={metodoPago}>{metodoPago}</option>
              )}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Categoría
          </label>
          <select
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={fieldClass}
          >
            <option value="">General / Otros</option>
            {visibleCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>

        {tipo === "EGRESO" && (
          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]/60">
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
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-3 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          <CheckCircle2 className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar cambios"}
        </button>
      </form>
    </Modal>
  );
}

export function EditCardTaxModal({
  target,
  onClose,
}: {
  target: { override: CardStatementOverride; cardName: string } | null;
  onClose: () => void;
}) {
  const { upsertCardStatementOverride, showSuccessToast } = useFinance();

  const [impuestos, setImpuestos] = useState("0");
  const [cierreReal, setCierreReal] = useState("");
  const [vtoReal, setVtoReal] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setImpuestos(String(target.override.impuestos_resumen_ars));
    setCierreReal(target.override.fecha_cierre_real ?? "");
    setVtoReal(target.override.fecha_vencimiento_real ?? "");
    setSaving(false);
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const numericVal = Math.max(0, Number(impuestos) || 0);
    setSaving(true);
    try {
      await upsertCardStatementOverride({
        card_id: target.override.card_id,
        periodo: target.override.periodo,
        fecha_cierre_real: cierreReal || null,
        fecha_vencimiento_real: vtoReal || null,
        impuestos_resumen_ars: numericVal,
      });
      showSuccessToast({ message: "Impuestos del resumen actualizados." });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title="Editar impuestos del resumen"
      subtitle={
        target
          ? `${target.cardName} · ${formatPeriodLong(target.override.periodo)}`
          : undefined
      }
      maxWidthClass="sm:max-w-md"
      preventClose={saving}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
            Impuestos / Sellos ($)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            required
            value={impuestos}
            onChange={(e) => setImpuestos(e.target.value)}
            className={`${fieldClass} font-mono-num font-bold`}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Cierre real
            </label>
            <DateInput
              value={cierreReal}
              onChange={setCierreReal}
              ariaLabel="Cierre real"
              className={`${fieldClass} font-mono-num`}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Vencimiento real
            </label>
            <DateInput
              value={vtoReal}
              onChange={setVtoReal}
              ariaLabel="Vencimiento real"
              className={`${fieldClass} font-mono-num`}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-3 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
        >
          <CheckCircle2 className="h-4 w-4" />
          {saving ? "Guardando..." : "Guardar cambios"}
        </button>
      </form>
    </Modal>
  );
}
