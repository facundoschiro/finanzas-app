"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Columns3,
  FileSpreadsheet,
  FileUp,
  Loader2,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Badge, ExpenseClassificationPill, Modal } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import type {
  ColumnMapping,
  ParsedPdfStatementResult,
} from "@/lib/finance/pdf-statement-parser";
import { parseRowsWithColumnMapping } from "@/lib/finance/spreadsheet-statement-parser";
import {
  buildSampleStatementForPeriod,
  parseAndReconcileStatement,
  reconcileParsedPdfEntries,
  reconcileTaxLines,
  type ReconciledStatementLine,
  type ReconcileStatus,
} from "@/lib/finance/statement-reconciler";
import { formatDateDisplay, formatMoney, formatPeriodLong } from "@/lib/utils";
import type { PaymentMethod } from "@/types/finance";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

export function StatementReconcilerModal() {
  const {
    state,
    activeWorkspace,
    selectedPeriod,
    currentFxRate,
    reconcileModalOpen,
    reconcileInitialSource,
    closeReconcileModal,
    importReconciledStatementItems,
  } = useFinance();

  const wsCards = useMemo(
    () => state.creditCards.filter((c) => c.workspace_id === activeWorkspace.id),
    [state.creditCards, activeWorkspace.id]
  );

  const [sourceType, setSourceType] = useState<"CREDIT_CARD" | "MERCADO_PAGO">(
    reconcileInitialSource
  );
  const [cardId, setCardId] = useState(wsCards[0]?.id ?? "");
  const [targetPeriod, setTargetPeriod] = useState(selectedPeriod);
  const [rawText, setRawText] = useState("");
  const [showTextArea, setShowTextArea] = useState(false);

  const [parsedPdf, setParsedPdf] = useState<ParsedPdfStatementResult | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [consolidateYields, setConsolidateYields] = useState(true);
  const [consolidateTolls, setConsolidateTolls] = useState(true);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping | null>(null);
  const [showColumnMapper, setShowColumnMapper] = useState(false);

  const [lines, setLines] = useState<ReconciledStatementLine[]>([]);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showAvoided, setShowAvoided] = useState(true);

  const effectiveCardId =
    sourceType === "CREDIT_CARD" && cardId ? cardId : null;

  const existingCardOverride = useMemo(() => {
    if (!effectiveCardId) return null;
    return (
      state.cardStatementOverrides.find(
        (o) =>
          o.workspace_id === activeWorkspace.id &&
          o.card_id === effectiveCardId &&
          o.periodo === targetPeriod
      ) ?? null
    );
  }, [
    effectiveCardId,
    state.cardStatementOverrides,
    activeWorkspace.id,
    targetPeriod,
  ]);

  useEffect(() => {
    if (reconcileModalOpen) {
      setSourceType(reconcileInitialSource);
      setTargetPeriod(selectedPeriod);
      setFeedback(null);
      setErrorMsg(null);
      setImporting(false);
      importingRef.current = false;
    }
  }, [reconcileModalOpen, reconcileInitialSource, selectedPeriod]);

  useEffect(() => {
    if (!wsCards.some((c) => c.id === cardId)) {
      setCardId(wsCards[0]?.id ?? "");
    }
  }, [wsCards, cardId]);

  const rebuildFromParsedPdf = (
    parsed: ParsedPdfStatementResult,
    nextYields: boolean,
    nextTolls: boolean,
    periodToUse: string,
    effectiveCardIdOverride?: string | null
  ) => {
    const resolvedCardIdForMatch =
      effectiveCardIdOverride !== undefined
        ? effectiveCardIdOverride
        : effectiveCardId;

    const reconciled = reconcileParsedPdfEntries({
      parsed,
      workspaceId: activeWorkspace.id,
      targetPeriod: periodToUse,
      cardId: resolvedCardIdForMatch,
      existingTransactions: state.transactions,
      existingInstallments: state.installments,
      existingPlans: state.installmentPlans,
      existingCardStatementOverrides: state.cardStatementOverrides,
      categories: state.categories,
      rules: state.keywordRules,
      currentFxRate,
      consolidateYields: nextYields,
      consolidateTolls: nextTolls,
    });
    setLines(reconciled);
  };

  const reapplyTaxesForTarget = (
    nextSourceType: "CREDIT_CARD" | "MERCADO_PAGO",
    nextCardId: string,
    nextPeriod: string
  ) => {
    setLines((prev) => {
      if (prev.length === 0) return prev;
      return reconcileTaxLines({
        lines: prev,
        workspaceId: activeWorkspace.id,
        targetPeriod: nextPeriod,
        cardId:
          nextSourceType === "CREDIT_CARD" && nextCardId ? nextCardId : null,
        existingCardStatementOverrides: state.cardStatementOverrides,
        existingTransactions: state.transactions,
        currentFxRate,
      });
    });
  };

  const applyParsedPdfResult = (
    fileName: string,
    parsed: ParsedPdfStatementResult
  ) => {
    setUploadedFileName(fileName);
    setParsedPdf(parsed);
    setErrorMsg(null);
    setFeedback(null);
    setColumnMapping(parsed.spreadsheetPreview?.detectedMapping ?? null);
    setShowColumnMapper(Boolean(parsed.needsColumnMapping));

    const isBankAccount =
      parsed.format === "MP_ACCOUNT" ||
      parsed.format === "SANTANDER_ACCOUNT_EXCEL" ||
      (parsed.format === "GENERIC_SPREADSHEET" &&
        parsed.spreadsheetPreview?.detectedMapping.sourceKind === "BANK_ACCOUNT");

    const nextSource = isBankAccount ? "MERCADO_PAGO" : "CREDIT_CARD";
    setSourceType(nextSource);

    const periodToUse = targetPeriod || selectedPeriod;

    // Preseleccionar tarjeta coincidente por nombre si existe
    let resolvedCardId = cardId;
    if (
      parsed.format === "SANTANDER_VISA" ||
      parsed.format === "SANTANDER_VISA_EXCEL"
    ) {
      const matchCard = wsCards.find((c) => /visa|santander/i.test(c.nombre));
      if (matchCard) {
        resolvedCardId = matchCard.id;
        setCardId(matchCard.id);
      }
    } else if (parsed.format === "MP_CREDIT_CARD") {
      const matchCard = wsCards.find((c) => /mercado/i.test(c.nombre));
      if (matchCard) {
        resolvedCardId = matchCard.id;
        setCardId(matchCard.id);
      }
    }

    const effectiveForParsed =
      nextSource === "CREDIT_CARD" && resolvedCardId ? resolvedCardId : null;

    rebuildFromParsedPdf(
      parsed,
      consolidateYields,
      consolidateTolls,
      periodToUse,
      effectiveForParsed
    );
  };

  const handleApplyManualMapping = () => {
    if (!parsedPdf?.rawRows || !parsedPdf.spreadsheetPreview || !columnMapping) {
      return;
    }
    const remapped = parseRowsWithColumnMapping({
      rows: parsedPdf.rawRows,
      headerRowIndex: parsedPdf.spreadsheetPreview.headerRowIndex,
      mapping: columnMapping,
      sheetName: parsedPdf.spreadsheetPreview.sheetName,
      fallbackPeriod: targetPeriod,
      userFullName: state.currentUser.nombre,
      formatLabel: parsedPdf.formatLabel,
    });
    setParsedPdf(remapped);
    const nextSource =
      columnMapping.sourceKind === "BANK_ACCOUNT" ? "MERCADO_PAGO" : "CREDIT_CARD";
    setSourceType(nextSource);
    const nextEffectiveCardId =
      nextSource === "CREDIT_CARD" && cardId ? cardId : null;
    rebuildFromParsedPdf(
      remapped,
      consolidateYields,
      consolidateTolls,
      targetPeriod,
      nextEffectiveCardId
    );
    if (!remapped.needsColumnMapping) {
      setShowColumnMapper(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    if (importingRef.current) return;
    setErrorMsg(null);
    setFeedback(null);
    setLoadingPdf(true);

    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("fallbackPeriod", selectedPeriod);
      fd.append("userFullName", state.currentUser.nombre);

      const res = await fetch("/api/statements/parse", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as {
        fileName?: string;
        parsed?: ParsedPdfStatementResult;
        error?: string;
      };
      if (!res.ok || !json.parsed) {
        setErrorMsg(json.error ?? "No se pudo leer el archivo subido.");
        return;
      }
      applyParsedPdfResult(json.fileName ?? file.name, json.parsed);
    } catch {
      setErrorMsg("Error de red al analizar el archivo.");
    } finally {
      setLoadingPdf(false);
    }
  };

  const analyzeRawText = (textOverride?: string) => {
    const src = textOverride ?? rawText;
    const defaultMethod: PaymentMethod =
      sourceType === "MERCADO_PAGO" ? "MERCADO_PAGO" : "CREDITO";
    const result = parseAndReconcileStatement({
      rawText: src,
      workspaceId: activeWorkspace.id,
      targetPeriod,
      cardId: effectiveCardId,
      defaultPaymentMethod: defaultMethod,
      existingTransactions: state.transactions,
      existingInstallments: state.installments,
      existingPlans: state.installmentPlans,
      existingCardStatementOverrides: state.cardStatementOverrides,
      rules: state.keywordRules,
      currentFxRate,
    });
    setParsedPdf(null);
    setLines(result);
    setFeedback(null);
  };

  const updateLine = (id: string, patch: Partial<ReconciledStatementLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const matchedLines = lines.filter((l) => l.status === "MATCHED");
  const newLines = lines.filter((l) => l.status === "NEW");
  const taxLines = lines.filter((l) => l.status === "TAX_FEE");
  const selectedTaxLines = taxLines.filter((t) => t.includeTaxInCardOverride);
  const allTaxesAlreadyImputed =
    taxLines.length > 0 &&
    taxLines.every((t) => t.taxAlreadyImputed) &&
    selectedTaxLines.length === 0;
  const avoidedLines = lines.filter(
    (l) => l.status === "SELF_TRANSFER" || l.status === "CARD_PAYMENT"
  );
  const ignoredLines = lines.filter((l) => l.status === "IGNORED");

  const handleConfirm = async () => {
    if (importingRef.current) return;
    if (newLines.length === 0 && selectedTaxLines.length === 0) return;

    importingRef.current = true;
    setImporting(true);
    setErrorMsg(null);
    setFeedback(null);

    try {
      const res = await importReconciledStatementItems({
        cardId: sourceType === "CREDIT_CARD" && cardId ? cardId : undefined,
        period: targetPeriod,
        closingDate: parsedPdf?.closingDate ?? null,
        dueDate: parsedPdf?.dueDate ?? null,
        newLines,
        taxLines,
      });

      if (!res.ok) {
        setErrorMsg(
          res.error ??
            "No se pudieron guardar los movimientos. Tus cambios siguen acá, podés reintentar."
        );
        return;
      }

      setFeedback(
        `Se importaron ${res.importedCount} movimiento(s) en ${formatPeriodLong(targetPeriod)}` +
          (res.taxAddedArs > 0
            ? ` y se imputaron ${formatMoney(res.taxAddedArs, "ARS")} netos de impuestos/sellos.`
            : ".")
      );
      setLines([]);
      setParsedPdf(null);
      setRawText("");
    } catch {
      setErrorMsg(
        "Error de red al guardar los movimientos. Tus cambios siguen acá, podés reintentar."
      );
    } finally {
      importingRef.current = false;
      setImporting(false);
    }
  };

  const hasYieldEntries =
    parsedPdf?.entries.some((e) => e.entryKind === "YIELD") ?? false;
  const hasTollEntries =
    parsedPdf?.entries.some((e) => e.entryKind === "TOLL") ?? false;

  return (
    <Modal
      open={reconcileModalOpen}
      onClose={() => {
        if (!importingRef.current) closeReconcileModal();
      }}
      preventClose={importing}
      title="Mesa de conciliación de resumen (PDF / Excel / CSV)"
      subtitle="Subí un resumen cerrado, últimos consumos en curso o movimientos de cuenta de cualquier banco para conciliar sin duplicados"
      maxWidthClass="sm:max-w-4xl"
    >
      <div className="space-y-4">
        {/* ZONA DE CARGA DIRECTA DE PDF / EXCEL / CSV */}
        <div className="rounded-2xl border border-dashed border-[#c9c4b8] bg-[#faf9f6] p-4 dark:border-[#2a3446] dark:bg-[#171d29]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111318] text-emerald-400 dark:bg-[#0a0d12]">
                {loadingPdf ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <FileUp className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Subí tu archivo PDF, Excel (.xlsx/.xls) o CSV
                </p>
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  Compatible con Santander (consumos, resumen y cuenta), Mercado Pago y planillas genéricas de cualquier banco.
                </p>
              </div>
            </div>

            <label
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2.5 text-xs font-semibold text-white transition dark:bg-emerald-500 dark:text-[#0a0d12] ${
                importing || loadingPdf
                  ? "cursor-not-allowed opacity-50"
                  : "cursor-pointer hover:bg-[#252a34] dark:hover:bg-emerald-400"
              }`}
            >
              <FileUp className="h-4 w-4" />
              Elegir PDF / Excel / CSV
              <input
                type="file"
                disabled={importing || loadingPdf}
                accept=".pdf,.xlsx,.xls,.xlsm,.csv,.tsv,.txt"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[#e2dfd6] pt-3 dark:border-[#2a3446]">
            <button
              type="button"
              disabled={importing}
              onClick={() => setShowTextArea(!showTextArea)}
              className="text-[11px] font-semibold text-indigo-700 hover:underline disabled:opacity-50 dark:text-indigo-400"
            >
              {showTextArea ? "Ocultar texto manual" : "Pegar texto / CSV manual"}
            </button>
          </div>
        </div>

        {/* DESTINO DEL RESUMEN (ORIGEN, TARJETA, PERÍODO QUE IMPUTA) */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Tipo de resumen
            </label>
            <select
              value={sourceType}
              disabled={importing}
              onChange={(e) => {
                const nextSource = e.target.value as "CREDIT_CARD" | "MERCADO_PAGO";
                setSourceType(nextSource);
                reapplyTaxesForTarget(nextSource, cardId, targetPeriod);
              }}
              className={inputClass}
            >
              <option value="CREDIT_CARD">Tarjeta de Crédito</option>
              <option value="MERCADO_PAGO">Cuenta Bancaria / Mercado Pago</option>
            </select>
          </div>

          {sourceType === "CREDIT_CARD" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Tarjeta destino
              </label>
              <select
                value={cardId}
                disabled={importing}
                onChange={(e) => {
                  const nextCardId = e.target.value;
                  setCardId(nextCardId);
                  reapplyTaxesForTarget(sourceType, nextCardId, targetPeriod);
                }}
                className={inputClass}
              >
                <option value="">Cargar como movimientos sueltos</option>
                {wsCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Período presupuestario destino
            </label>
            <input
              type="month"
              value={targetPeriod}
              disabled={importing}
              onChange={(e) => {
                const nextP = e.target.value;
                setTargetPeriod(nextP);
                if (parsedPdf) {
                  rebuildFromParsedPdf(
                    parsedPdf,
                    consolidateYields,
                    consolidateTolls,
                    nextP
                  );
                } else {
                  reapplyTaxesForTarget(sourceType, cardId, nextP);
                }
              }}
              className={`${inputClass} font-mono-num`}
            />
            {parsedPdf?.statementPeriod &&
              parsedPdf.statementPeriod !== targetPeriod && (
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => {
                    const suggested = parsedPdf.statementPeriod!;
                    setTargetPeriod(suggested);
                    rebuildFromParsedPdf(
                      parsedPdf,
                      consolidateYields,
                      consolidateTolls,
                      suggested
                    );
                  }}
                  className="mt-1 text-left text-[11px] font-semibold text-indigo-700 hover:underline disabled:opacity-50 dark:text-indigo-400"
                >
                  {parsedPdf.dueDate
                    ? `El vencimiento cae en ${formatPeriodLong(parsedPdf.statementPeriod)} → Cambiar a ese mes`
                    : `El archivo sugiere ${formatPeriodLong(parsedPdf.statementPeriod)} → Cambiar`}
                </button>
              )}
          </div>
        </div>

        {/* CUADRO MANUAL OPCIONAL */}
        {showTextArea && (
          <div className="space-y-2 rounded-xl border border-[#e2dfd6] p-3 dark:border-[#1f2735]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Pegar extracto en texto o CSV
              </span>
              <button
                type="button"
                onClick={() => {
                  const sample = buildSampleStatementForPeriod(targetPeriod);
                  setRawText(sample);
                  analyzeRawText(sample);
                }}
                className="text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
              >
                Usar ejemplo CSV
              </button>
            </div>
            <textarea
              rows={3}
              disabled={importing}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder={`05/11/2026;Farmacity;$32.400`}
              className={`${inputClass} font-mono-num`}
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={importing || !rawText.trim()}
                onClick={() => analyzeRawText()}
                className="rounded-xl bg-[#111318] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12]"
              >
                Analizar texto manual
              </button>
            </div>
          </div>
        )}

        {/* METADATA DETECTADA DEL ARCHIVO + MAPEADOR + CHECKBOXES DE CONSOLIDACIÓN */}
        {parsedPdf && (
          <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 text-xs dark:border-indigo-800/70 dark:bg-indigo-950/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <strong className="text-[#111318] dark:text-[#f3f4f6]">
                  {parsedPdf.formatLabel}
                </strong>
                {uploadedFileName && (
                  <Badge variant="default">{uploadedFileName}</Badge>
                )}
                {parsedPdf.isPartialStatement && (
                  <Badge variant="warning">Consumos en curso (sin cierre)</Badge>
                )}
              </div>
              <div className="font-mono-num flex flex-wrap items-center gap-2 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                {parsedPdf.closingDate && <span>Cierre: {parsedPdf.closingDate}</span>}
                {parsedPdf.dueDate && <span>· Vto: {parsedPdf.dueDate}</span>}
                {parsedPdf.declaredTotalArs !== null && (
                  <span>
                    · Total ARS: {formatMoney(parsedPdf.declaredTotalArs, "ARS")}
                  </span>
                )}
                {parsedPdf.declaredTotalUsd !== null && parsedPdf.declaredTotalUsd > 0 && (
                  <span>
                    · Total USD: {formatMoney(parsedPdf.declaredTotalUsd, "USD")}
                  </span>
                )}
                {parsedPdf.rawRows && parsedPdf.spreadsheetPreview && (
                  <button
                    type="button"
                    onClick={() => setShowColumnMapper(!showColumnMapper)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 dark:border-indigo-700 dark:bg-[#11161f] dark:text-indigo-300"
                  >
                    <Columns3 className="h-3 w-3" />
                    {showColumnMapper ? "Ocultar columnas" : "Ajustar columnas"}
                  </button>
                )}
              </div>
            </div>

            {showColumnMapper && parsedPdf.spreadsheetPreview && columnMapping && (
              <div className="space-y-3 rounded-xl border border-indigo-200 bg-white p-3 dark:border-indigo-800/60 dark:bg-[#11161f]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#111318] dark:text-[#f3f4f6]">
                      Mapeo universal de columnas ({parsedPdf.spreadsheetPreview.totalDataRows} filas detectadas)
                    </p>
                    <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      Elegí qué columna corresponde a cada campo si tu banco usa nombres distintos.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-[#e2dfd6] dark:border-[#2a3446]">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-[#faf9f6] text-[#49505b] dark:bg-[#171d29] dark:text-[#d1d5db]">
                      <tr>
                        {parsedPdf.spreadsheetPreview.headers.map((h, idx) => (
                          <th key={idx} className="border-b border-[#e2dfd6] px-2 py-1.5 font-semibold dark:border-[#2a3446]">
                            <span className="mr-1 text-[#747b88]">
                              {String.fromCharCode(65 + (idx % 26))}:
                            </span>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {parsedPdf.spreadsheetPreview.sampleRows.slice(0, 3).map((row, rIdx) => (
                        <tr key={rIdx} className="border-b border-[#f0ede6] last:border-b-0 dark:border-[#1f2735]">
                          {parsedPdf.spreadsheetPreview?.headers.map((_, cIdx) => (
                            <td key={cIdx} className="max-w-[160px] truncate px-2 py-1 text-[#49505b] dark:text-[#9ca3af]">
                              {row[cIdx] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div>
                    <label className="mb-0.5 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                      Origen
                    </label>
                    <select
                      value={columnMapping.sourceKind}
                      onChange={(e) =>
                        setColumnMapping({
                          ...columnMapping,
                          sourceKind: e.target.value as "CREDIT_CARD" | "BANK_ACCOUNT",
                        })
                      }
                      className={inputClass}
                    >
                      <option value="CREDIT_CARD">Tarjeta de Crédito</option>
                      <option value="BANK_ACCOUNT">Cuenta Bancaria</option>
                    </select>
                  </div>

                  {[
                    { key: "dateCol" as const, label: "Fecha" },
                    { key: "descriptionCol" as const, label: "Descripción *" },
                    { key: "amountCol" as const, label: "Monto / Pesos" },
                    { key: "usdAmountCol" as const, label: "Monto USD" },
                    { key: "debitCol" as const, label: "Débito / Egreso" },
                    { key: "creditCol" as const, label: "Crédito / Ingreso" },
                    { key: "installmentsCol" as const, label: "Cuotas" },
                  ].map((field) => (
                    <div key={field.key}>
                      <label className="mb-0.5 block text-[11px] font-semibold text-[#49505b] dark:text-[#d1d5db]">
                        {field.label}
                      </label>
                      <select
                        value={columnMapping[field.key] ?? ""}
                        onChange={(e) =>
                          setColumnMapping({
                            ...columnMapping,
                            [field.key]:
                              e.target.value === "" ? null : Number(e.target.value),
                          })
                        }
                        className={inputClass}
                      >
                        <option value="">(Ninguna)</option>
                        {parsedPdf.spreadsheetPreview?.headers.map((h, idx) => (
                          <option key={idx} value={idx}>
                            {String.fromCharCode(65 + (idx % 26))} — {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#49505b] dark:text-[#d1d5db]">
                    <input
                      type="checkbox"
                      checked={columnMapping.invertSign}
                      onChange={(e) =>
                        setColumnMapping({
                          ...columnMapping,
                          invertSign: e.target.checked,
                        })
                      }
                    />
                    Montos positivos en el archivo son gastos (ej. resumen de tarjeta)
                  </label>
                  <button
                    type="button"
                    onClick={handleApplyManualMapping}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    Aplicar columnas y reconciliar
                  </button>
                </div>
              </div>
            )}

            {(hasYieldEntries || hasTollEntries) && (
              <div className="flex flex-wrap gap-4 border-t border-indigo-200/70 pt-2 dark:border-indigo-800/50">
                {hasYieldEntries && (
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-[#111318] dark:text-[#f3f4f6]">
                    <input
                      type="checkbox"
                      checked={consolidateYields}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setConsolidateYields(checked);
                        rebuildFromParsedPdf(
                          parsedPdf,
                          checked,
                          consolidateTolls,
                          targetPeriod
                        );
                      }}
                    />
                    Agrupar Rendimientos diarios en 1 solo ingreso mensual
                  </label>
                )}
                {hasTollEntries && (
                  <label className="flex cursor-pointer items-center gap-2 font-medium text-[#111318] dark:text-[#f3f4f6]">
                    <input
                      type="checkbox"
                      checked={consolidateTolls}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setConsolidateTolls(checked);
                        rebuildFromParsedPdf(
                          parsedPdf,
                          consolidateYields,
                          checked,
                          targetPeriod
                        );
                      }}
                    />
                    Agrupar Peajes en 1 solo gasto mensual
                  </label>
                )}
              </div>
            )}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200">
            {feedback}
          </div>
        )}

        {/* RESULTADOS EN 4 SECCIONES */}
        {lines.length > 0 && (
          <div className="space-y-3 border-t border-[#e2dfd6] pt-3 dark:border-[#1f2735]">
            {/* 1. YA REGISTRADOS */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/20">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                  Ya registrados / Coincidencias ({matchedLines.length})
                </span>
                <Badge variant="success">No se duplicarán</Badge>
              </div>
              {matchedLines.length === 0 ? (
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  No se detectaron coincidencias con movimientos cargados previamente en {targetPeriod}.
                </p>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {matchedLines.map((line) => (
                    <div
                      key={line.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs dark:border-emerald-900/50 dark:bg-[#11161f]"
                    >
                      <div>
                        <p className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                          {line.descripcion} (
                          <span className="font-mono-num">
                            {formatMoney(line.monto, line.moneda)}
                          </span>
                          )
                        </p>
                        <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                          Coincide con: &ldquo;{line.matchedDescripcion}&rdquo; (
                          {formatDateDisplay(line.matchedFecha)})
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={importing}
                        onClick={() => updateLine(line.id, { status: "NEW" })}
                        className="rounded-lg border border-[#e2dfd6] px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#faf9f6] disabled:opacity-50 dark:border-[#2a3446] dark:text-[#d1d5db]"
                      >
                        No es el mismo → Pasar a Nuevos
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. NUEVOS PARA IMPORTAR */}
            <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3 dark:border-sky-800/60 dark:bg-sky-950/20">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-sky-900 dark:text-sky-300">
                  Nuevos para importar ({newLines.length})
                </span>
                <Badge variant="info">Editables antes de guardar</Badge>
              </div>
              {newLines.length === 0 ? (
                <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                  No quedaron ítems nuevos por importar.
                </p>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto">
                  {newLines.map((line) => (
                    <div
                      key={line.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs dark:border-sky-900/50 dark:bg-[#11161f]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={line.tipo === "INGRESO" ? "success" : "default"}
                          >
                            {line.tipo === "INGRESO" ? "Ingreso" : "Gasto"}
                          </Badge>
                          {line.cuotaActual && line.cantidadCuotas && (
                            <Badge variant="indigo">
                              Cuota {line.cuotaActual}/{line.cantidadCuotas}
                            </Badge>
                          )}
                          <input
                            type="text"
                            disabled={importing}
                            value={line.descripcion}
                            onChange={(e) =>
                              updateLine(line.id, { descripcion: e.target.value })
                            }
                            className="min-w-[160px] flex-1 bg-transparent font-semibold text-[#111318] focus:outline-none disabled:opacity-70 dark:text-[#f3f4f6]"
                          />
                        </div>
                        <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88]">
                          {formatDateDisplay(line.fecha)} · {formatMoney(line.monto, line.moneda)}
                          {line.reasonHint ? ` · ${line.reasonHint}` : ""}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          disabled={importing}
                          value={line.category_id ?? ""}
                          onChange={(e) =>
                            updateLine(line.id, {
                              category_id: e.target.value || null,
                            })
                          }
                          className="rounded-lg border border-[#e2dfd6] bg-[#faf9f6] px-2 py-1 text-[11px] disabled:opacity-60 dark:border-[#2a3446] dark:bg-[#171d29]"
                        >
                          <option value="">General</option>
                          {state.categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                            </option>
                          ))}
                        </select>

                        {line.tipo === "EGRESO" && (
                          <ExpenseClassificationPill
                            compact
                            esFijo={line.es_fijo}
                            esNecesario={line.es_necesario}
                            onToggleFijo={() => {
                              if (importing) return;
                              updateLine(line.id, {
                                es_fijo: !line.es_fijo,
                              });
                            }}
                            onToggleNecesario={() => {
                              if (importing) return;
                              updateLine(line.id, {
                                es_necesario: !line.es_necesario,
                              });
                            }}
                          />
                        )}

                        <button
                          type="button"
                          disabled={importing}
                          onClick={() =>
                            updateLine(line.id, {
                              status: "IGNORED" as ReconcileStatus,
                            })
                          }
                          className="rounded-lg border border-[#e2dfd6] px-2 py-1 text-[11px] text-[#747b88] hover:text-rose-600 disabled:opacity-50 dark:border-[#2a3446]"
                        >
                          Ignorar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 3. IMPUESTOS, SELLOS Y DEVOLUCIONES */}
            {taxLines.length > 0 && (
              <div
                className={
                  allTaxesAlreadyImputed
                    ? "rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/20"
                    : "rounded-xl border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-800/60 dark:bg-amber-950/20"
                }
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={
                      allTaxesAlreadyImputed
                        ? "text-xs font-bold text-emerald-900 dark:text-emerald-300"
                        : "text-xs font-bold text-amber-950 dark:text-amber-200"
                    }
                  >
                    Impuestos, sellos y devoluciones ({taxLines.length})
                  </span>
                  {allTaxesAlreadyImputed ? (
                    <Badge variant="success">
                      {effectiveCardId && existingCardOverride
                        ? `Ya cargados (${formatMoney(existingCardOverride.impuestos_resumen_ars, "ARS")})`
                        : "Ya registrados — no se duplicarán"}
                    </Badge>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {effectiveCardId &&
                        existingCardOverride &&
                        existingCardOverride.impuestos_resumen_ars > 0 && (
                          <Badge variant="warning">
                            Ya hay{" "}
                            {formatMoney(
                              existingCardOverride.impuestos_resumen_ars,
                              "ARS"
                            )}{" "}
                            cargados
                          </Badge>
                        )}
                      <Badge variant="warning">
                        {effectiveCardId
                          ? "Se integra al resumen de la tarjeta"
                          : "Se carga como movimiento"}
                      </Badge>
                    </div>
                  )}
                </div>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {taxLines.map((line) => {
                    const isAlreadyLoaded =
                      Boolean(line.taxAlreadyImputed) &&
                      !line.includeTaxInCardOverride;
                    return (
                      <label
                        key={line.id}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-xs dark:bg-[#11161f] ${
                          isAlreadyLoaded
                            ? "border-emerald-200 opacity-75 dark:border-emerald-900/50"
                            : "border-amber-200 dark:border-amber-900/50"
                        }`}
                      >
                        <span className="flex flex-wrap items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={importing}
                            checked={line.includeTaxInCardOverride}
                            onChange={(e) =>
                              updateLine(line.id, {
                                includeTaxInCardOverride: e.target.checked,
                              })
                            }
                          />
                          <span className="font-semibold">{line.descripcion}</span>
                          {isAlreadyLoaded && (
                            <Badge variant="success">Ya cargado</Badge>
                          )}
                        </span>
                        <span
                          className={`font-mono-num shrink-0 font-bold ${
                            line.tipo === "INGRESO"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : isAlreadyLoaded
                                ? "text-emerald-800 dark:text-emerald-300"
                                : "text-amber-900 dark:text-amber-300"
                          }`}
                        >
                          {line.tipo === "INGRESO" ? "-" : ""}
                          {formatMoney(line.monto, line.moneda)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. EVITADOS AUTOMÁTICAMENTE PARA NO DUPLICAR */}
            {avoidedLines.length > 0 && (
              <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#2a3446] dark:bg-[#171d29]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#49505b] dark:text-[#d1d5db]">
                    <ShieldAlert className="h-4 w-4 text-[#747b88]" />
                    <span>
                      Evitados automáticamente para no duplicar ({avoidedLines.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAvoided(!showAvoided)}
                    className="text-[11px] font-semibold text-indigo-700 hover:underline dark:text-indigo-400"
                  >
                    {showAvoided ? "Ocultar" : "Ver detalle"}
                  </button>
                </div>
                {showAvoided && (
                  <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto">
                    {avoidedLines.map((line) => (
                      <div
                        key={line.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs dark:border-[#2a3446] dark:bg-[#11161f]"
                      >
                        <div>
                          <p className="font-semibold text-[#49505b] dark:text-[#d1d5db]">
                            {line.descripcion} (
                            <span className="font-mono-num">
                              {formatMoney(line.monto, line.moneda)}
                            </span>
                            )
                          </p>
                          <p className="text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                            {formatDateDisplay(line.fecha)} · {line.reasonHint}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={importing}
                          onClick={() => updateLine(line.id, { status: "NEW" })}
                          className="rounded-lg border border-[#e2dfd6] px-2 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#faf9f6] disabled:opacity-50 dark:border-[#2a3446] dark:text-[#d1d5db]"
                        >
                          Incluir como nuevo
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {ignoredLines.length > 0 && (
              <p className="text-[11px] text-[#747b88]">
                {ignoredLines.length} ítem(s) ignorados manualmente.
              </p>
            )}

            <button
              type="button"
              disabled={
                importing ||
                (newLines.length === 0 && selectedTaxLines.length === 0)
              }
              aria-busy={importing}
              onClick={handleConfirm}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {importing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importando {newLines.length} movimiento(s)
                  {selectedTaxLines.length > 0
                    ? ` y ${selectedTaxLines.length} impuesto(s)`
                    : ""}
                  ...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Confirmar e importar {newLines.length} movimiento(s) y{" "}
                  {selectedTaxLines.length} impuesto(s)
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function ReconcileLaunchButton({
  source = "CREDIT_CARD",
  label = "Conciliar / Subir PDF o Excel",
  className = "",
}: {
  source?: "CREDIT_CARD" | "MERCADO_PAGO";
  label?: string;
  className?: string;
}) {
  const { openReconcileModal } = useFinance();
  return (
    <button
      type="button"
      onClick={() => openReconcileModal(source)}
      className={`flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-200 ${className}`}
    >
      <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}
