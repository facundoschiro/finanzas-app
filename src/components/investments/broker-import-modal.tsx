"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/primitives";
import {
  useInvestments,
  type CreateTransactionInput,
} from "@/context/investments-context";
import { ASSET_CLASS_META, POPULAR_ASSETS_CATALOG } from "@/lib/investments/catalog";
import { cn, formatMoney } from "@/lib/utils";
import type {
  BrokerId,
  BrokerImportParseResult,
  ParsedBrokerRow,
} from "@/types/investments";

interface EditableImportRow extends ParsedBrokerRow {
  selected: boolean;
}

const BROKER_OPTIONS: { value: BrokerId | "AUTO"; label: string }[] = [
  { value: "AUTO", label: "Detectar automáticamente" },
  { value: "IOL", label: "InvertirOnline (IOL)" },
  { value: "BALANZ", label: "Balanz" },
  { value: "PPI", label: "Portfolio Personal (PPI)" },
  { value: "BULL_MARKET", label: "Bull Market Brokers" },
  { value: "COCOS", label: "Cocos Capital" },
  { value: "BINANCE", label: "Binance Spot" },
  { value: "GENERICO", label: "Planilla genérica" },
];

export function BrokerImportModal() {
  const {
    mode,
    brokerImportModalOpen,
    closeBrokerImportModal,
    bulkCreateTransactions,
    assets,
    transactions,
    latestRatesMap,
    showToast,
  } = useInvestments();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [brokerHint, setBrokerHint] = useState<BrokerId | "AUTO">("AUTO");
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseMeta, setParseMeta] = useState<Omit<
    BrokerImportParseResult,
    "rows"
  > | null>(null);
  const [rows, setRows] = useState<EditableImportRow[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const existingByTicker = useMemo(
    () => new Map(assets.map((a) => [a.ticker.toUpperCase(), a])),
    [assets]
  );
  const catalogByTicker = useMemo(
    () => new Map(POPULAR_ASSETS_CATALOG.map((c) => [c.ticker.toUpperCase(), c])),
    []
  );

  const resetModal = () => {
    setFileName(null);
    setParseMeta(null);
    setRows([]);
    setErrorMsg(null);
    setParsing(false);
    setSubmitting(false);
  };

  const handleClose = () => {
    if (submitting) return;
    resetModal();
    closeBrokerImportModal();
  };

  if (!brokerImportModalOpen) return null;

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setErrorMsg(null);
    setParsing(true);
    setFileName(file.name);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("brokerHint", brokerHint);
      if (mode === "demo") {
        formData.append("existingAssetsJson", JSON.stringify(assets));
        formData.append("existingTransactionsJson", JSON.stringify(transactions));
      }

      const res = await fetch("/api/investments/parse-broker-file", {
        method: "POST",
        body: formData,
      });

      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        result?: BrokerImportParseResult;
      };

      if (!res.ok || !json.ok || !json.result) {
        setErrorMsg(json.error ?? "No se pudo leer el archivo del broker.");
        setRows([]);
        setParseMeta(null);
        return;
      }

      setParseMeta({
        brokerDetectado: json.result.brokerDetectado,
        parserUsado: json.result.parserUsado,
        totalFilasLeidas: json.result.totalFilasLeidas,
        warnings: json.result.warnings,
      });
      setRows(
        json.result.rows.map((r) => ({
          ...r,
          selected: !r.isDuplicate,
        }))
      );
      if (json.result.rows.length === 0) {
        setErrorMsg(
          "No detectamos operaciones válidas en este archivo. Probá seleccionando otro formato o verificá las columnas Fecha/Especie/Cantidad/Precio."
        );
      }
    } catch {
      setErrorMsg("Error de red procesando el archivo del broker.");
    } finally {
      setParsing(false);
    }
  };

  const updateRowField = <K extends keyof EditableImportRow>(
    rowId: string,
    key: K,
    value: EditableImportRow[K]
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.rowId === rowId ? { ...r, [key]: value } : r))
    );
  };

  const selectedRows = rows.filter((r) => r.selected);
  const duplicatesCount = rows.filter((r) => r.isDuplicate).length;

  const handleConfirmImport = async () => {
    if (selectedRows.length === 0) {
      showToast("Seleccioná al menos una operación para importar.", "error");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const payload: CreateTransactionInput[] = selectedRows.map((row) => {
        const cleanTicker = row.normalizedTicker.trim().toUpperCase();
        const existing = existingByTicker.get(cleanTicker);
        const seed = catalogByTicker.get(cleanTicker);
        const meta = ASSET_CLASS_META[row.assetClass];
        const fallbackFx =
          row.fx_rate_snapshot && row.fx_rate_snapshot > 0
            ? row.fx_rate_snapshot
            : latestRatesMap.CCL || 1200;

        return {
          ...(existing
            ? { asset_id: existing.id }
            : {
                new_asset: {
                  ticker: cleanTicker,
                  ticker_usd: seed?.ticker_usd ?? `${cleanTicker}D`,
                  ticker_usa: seed?.ticker_usa ?? null,
                  fci_slug: seed?.fci_slug ?? null,
                  nombre: seed?.nombre ?? row.nombreSugerido,
                  asset_class: seed?.asset_class ?? row.assetClass,
                  valuation_profile:
                    seed?.valuation_profile ?? meta.defaultValuationProfile,
                  moneda_cotizacion:
                    seed?.moneda_cotizacion ?? meta.defaultCurrency,
                  ratio_cedear: seed?.ratio_cedear ?? row.ratio_cedear,
                  quote_unit_divisor:
                    seed?.quote_unit_divisor ?? row.quote_unit_divisor,
                  sector: seed?.sector ?? null,
                  en_watchlist: false,
                },
              }),
          tipo: row.tipo,
          fecha: row.fecha,
          cantidad: Math.max(0, Number(row.cantidad) || 0),
          precio_unitario: Math.max(0, Number(row.precio_unitario) || 0),
          moneda: row.moneda,
          comision: Math.max(0, Number(row.comision) || 0),
          impuestos: Math.max(0, Number(row.impuestos) || 0),
          fx_rate_snapshot: fallbackFx,
          fx_rate_tipo: row.fx_rate_tipo,
          broker: row.broker === "GENERICO" ? "Importado" : row.broker,
          notas: row.notas,
        };
      });

      const ok = await bulkCreateTransactions(payload);
      if (ok) {
        resetModal();
        closeBrokerImportModal();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs">
      <div className="flex max-h-[92dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#e2dfd6] bg-white shadow-2xl dark:border-[#1f2735] dark:bg-[#11161f]">
        <div className="flex items-center justify-between border-b border-[#e2dfd6] px-5 py-3.5 dark:border-[#1f2735]">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              <FileSpreadsheet className="h-4.5 w-4.5 text-indigo-600 dark:text-indigo-400" />
              Importar operaciones desde Broker
            </h2>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              IOL, Balanz, PPI, Bull Market, Cocos, Binance o planillas CSV/XLSX y boletos PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-[#747b88] hover:bg-[#f4f2ec] dark:hover:bg-[#1a2230]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* CONTROLES DE CARGA */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Broker de origen
              </label>
              <select
                value={brokerHint}
                onChange={(e) =>
                  setBrokerHint(e.target.value as BrokerId | "AUTO")
                }
                className="w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-medium text-[#111318] outline-none focus:border-indigo-500 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              >
                {BROKER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Archivo del broker (.xlsx, .xls, .csv o boleto .pdf)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.pdf"
                  onChange={(e) =>
                    void handleFileChange(e.target.files?.[0] ?? null)
                  }
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={parsing}
                  className="inline-flex items-center gap-2 rounded-xl border border-dashed border-indigo-400 bg-indigo-50/70 px-4 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-200"
                >
                  {parsing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {parsing
                    ? "Procesando y buscando FX histórico..."
                    : fileName
                      ? `Cambiar archivo (${fileName})`
                      : "Elegir archivo del broker"}
                </button>

                {parseMeta && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <Badge variant="indigo">{parseMeta.brokerDetectado}</Badge>
                    {parseMeta.parserUsado === "GEMINI_PDF" && (
                      <Badge variant="info" className="gap-1">
                        <Sparkles className="h-3 w-3" /> IA PDF
                      </Badge>
                    )}
                    <span className="text-[#747b88] dark:text-[#9ca3af]">
                      {rows.length} detectadas
                      {duplicatesCount > 0 && ` · ${duplicatesCount} duplicadas`}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TABLA PREVIEW */}
          {rows.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#e2dfd6] dark:border-[#1f2735]">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="bg-[#faf9f6] text-[11px] font-semibold text-[#5e6573] dark:bg-[#171d29] dark:text-[#9ca3af]">
                  <tr>
                    <th className="px-3 py-2">
                      <input
                        type="checkbox"
                        checked={
                          rows.length > 0 && selectedRows.length === rows.length
                        }
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((r) => ({ ...r, selected: e.target.checked }))
                          )
                        }
                      />
                    </th>
                    <th className="px-2 py-2">Fecha</th>
                    <th className="px-2 py-2">Tipo</th>
                    <th className="px-2 py-2">Ticker</th>
                    <th className="px-2 py-2 text-right">Cantidad</th>
                    <th className="px-2 py-2 text-right">Precio Unit.</th>
                    <th className="px-2 py-2">Moneda</th>
                    <th className="px-2 py-2 text-right">Gastos</th>
                    <th className="px-2 py-2 text-right">FX Hist.</th>
                    <th className="px-2 py-2">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2dfd6] dark:divide-[#1f2735]">
                  {rows.map((r) => (
                    <tr
                      key={r.rowId}
                      className={cn(
                        r.isDuplicate
                          ? "bg-amber-50/40 opacity-75 dark:bg-amber-950/20"
                          : !r.selected
                            ? "opacity-50"
                            : "bg-white dark:bg-[#11161f]"
                      )}
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={r.selected}
                          onChange={(e) =>
                            updateRowField(r.rowId, "selected", e.target.checked)
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="date"
                          value={r.fecha}
                          onChange={(e) =>
                            updateRowField(r.rowId, "fecha", e.target.value)
                          }
                          className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 font-mono-num text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={r.tipo}
                          onChange={(e) =>
                            updateRowField(
                              r.rowId,
                              "tipo",
                              e.target.value as ParsedBrokerRow["tipo"]
                            )
                          }
                          className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-[11px] font-semibold dark:border-[#2a3446] dark:bg-[#171d29]"
                        >
                          <option value="COMPRA">COMPRA</option>
                          <option value="VENTA">VENTA</option>
                          <option value="DIVIDENDO">DIVIDENDO</option>
                          <option value="SPLIT">SPLIT</option>
                        </select>
                      </td>
                      <td className="px-2 py-2">
                        <input
                          type="text"
                          value={r.normalizedTicker}
                          onChange={(e) =>
                            updateRowField(
                              r.rowId,
                              "normalizedTicker",
                              e.target.value.toUpperCase()
                            )
                          }
                          className="w-20 rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 font-mono-num text-[11px] font-bold dark:border-[#2a3446] dark:bg-[#171d29]"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="any"
                          value={r.cantidad}
                          onChange={(e) =>
                            updateRowField(
                              r.rowId,
                              "cantidad",
                              Number(e.target.value) || 0
                            )
                          }
                          className="w-20 rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-right font-mono-num text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="any"
                          value={r.precio_unitario}
                          onChange={(e) =>
                            updateRowField(
                              r.rowId,
                              "precio_unitario",
                              Number(e.target.value) || 0
                            )
                          }
                          className="w-24 rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-right font-mono-num text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={r.moneda}
                          onChange={(e) =>
                            updateRowField(
                              r.rowId,
                              "moneda",
                              e.target.value as "ARS" | "USD"
                            )
                          }
                          className="rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]"
                        >
                          <option value="ARS">ARS</option>
                          <option value="USD">USD</option>
                        </select>
                      </td>
                      <td className="px-2 py-2 text-right font-mono-num text-[11px] text-[#5e6573] dark:text-[#9ca3af]">
                        {formatMoney(r.comision + r.impuestos, r.moneda)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          step="any"
                          value={r.fx_rate_snapshot ?? latestRatesMap.CCL}
                          onChange={(e) =>
                            updateRowField(
                              r.rowId,
                              "fx_rate_snapshot",
                              Number(e.target.value) || 1
                            )
                          }
                          className="w-20 rounded-lg border border-[#e2dfd6] bg-white px-2 py-1 text-right font-mono-num text-[11px] dark:border-[#2a3446] dark:bg-[#171d29]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        {r.isDuplicate ? (
                          <Badge variant="warning" className="text-[10px]">
                            Duplicado
                          </Badge>
                        ) : existingByTicker.has(r.normalizedTicker.toUpperCase()) ? (
                          <Badge variant="success" className="text-[10px]">
                            Activo existente
                          </Badge>
                        ) : (
                          <Badge variant="info" className="text-[10px]">
                            Nuevo ({r.assetClass})
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e2dfd6] bg-[#faf9f6] px-5 py-3 dark:border-[#1f2735] dark:bg-[#171d29]">
          <span className="text-xs text-[#5e6573] dark:text-[#9ca3af]">
            {selectedRows.length} operaciones listas para importar
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="rounded-xl border border-[#e2dfd6] bg-white px-4 py-2 text-xs font-semibold text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db]"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={submitting || selectedRows.length === 0}
              onClick={() => void handleConfirmImport()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Importar ({selectedRows.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
