"use client";

import React, { useState } from "react";
import { Bot, FileText, Send, Sparkles, Terminal } from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { downloadTextFile } from "@/lib/finance/browser-download";
import { calculateUnifiedBudget } from "@/lib/finance/budget";
import { generateFinancialRadiographyMarkdown } from "@/lib/finance/export-markdown";
import { parseTelegramMessageText } from "@/lib/telegram/parser";
import { formatMoney, getTodayIso } from "@/lib/utils";

interface SimMessage {
  id: string;
  sender: "USER" | "BOT";
  text: string;
  txId?: string;
  esNecesario?: boolean;
}

export function TelegramAiView() {
  const {
    state,
    activeWorkspace,
    setActiveWorkspaceId,
    addTransaction,
    createSharedContribution,
    reconcileCashWallet,
    toggleTransactionNecesario,
    deleteTransaction,
    selectedPeriod,
    currentFxRate,
    budgetSummary,
    futureCommitments,
    cashWallet,
    householdFund,
    reimbursements,
  } = useFinance();

  const handleExportMarkdown = () => {
    const md = generateFinancialRadiographyMarkdown({
      workspace: activeWorkspace,
      summary: budgetSummary,
      futureCommitments,
      cashWallet,
      householdFund:
        activeWorkspace.tipo === "SHARED" ? householdFund : undefined,
      reimbursements:
        activeWorkspace.tipo === "SHARED" ? reimbursements : undefined,
      goals: state.savingsGoals.filter((g) => g.workspace_id === activeWorkspace.id),
    });
    downloadTextFile(
      `radiografia-financiera-${selectedPeriod}.md`,
      md,
      "text/markdown"
    );
  };

  const [chatChannel, setChatChannel] = useState<"PRIVATE" | "GROUP">("PRIVATE");
  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState<SimMessage[]>([
    {
      id: "init-1",
      sender: "BOT",
      text: "Hola, soy tu Bot de Finanzas. Probá mandar: `15000 carniceria`, `8500 cafe variable evitable`, `usd 200 ahorro`, `+ 2500000 sueldo`, `/aporte 100000` o `/arqueo 35000`.",
    },
  ]);

  const targetWorkspace =
    state.workspaces.find((w) =>
      chatChannel === "PRIVATE" ? w.tipo === "PERSONAL" : w.tipo === "SHARED"
    ) ?? activeWorkspace;

  const handleSimulateSend = async (customText?: string) => {
    const raw = (customText ?? inputText).trim();
    if (!raw) return;
    if (!customText) setInputText("");

    const userMsg: SimMessage = {
      id: `u-${Date.now()}`,
      sender: "USER",
      text: raw,
    };

    const intent = parseTelegramMessageText({
      text: raw,
      workspaceId: targetWorkspace.id,
      rules: state.keywordRules,
    });

    if (targetWorkspace.id !== activeWorkspace.id) {
      setActiveWorkspaceId(targetWorkspace.id);
    }

    if (intent.kind === "COMMAND_HELP") {
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: `b-${Date.now()}`,
          sender: "BOT",
          text: "Comandos disponibles: `15000 carniceria`, `usd 200 ahorro`, `+ 2500000 sueldo`, `/aporte 150000`, `/arqueo 12500`.",
        },
      ]);
      return;
    }

    if (intent.kind === "UNKNOWN") {
      setMessages((prev) => [
        ...prev,
        userMsg,
        { id: `b-${Date.now()}`, sender: "BOT", text: intent.reason },
      ]);
      return;
    }

    if (intent.kind === "COMMAND_APORTE") {
      await createSharedContribution({
        monto: intent.monto,
        moneda: intent.moneda,
        descripcion: intent.descripcion,
      });
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: `b-${Date.now()}`,
          sender: "BOT",
          text: `Aporte al Fondo Común registrado por ${formatMoney(intent.monto, intent.moneda)}. Descontado de tu espacio Personal y acreditado en Casa.`,
        },
      ]);
      return;
    }

    if (intent.kind === "COMMAND_ARQUEO") {
      const res = await reconcileCashWallet(intent.montoReal, targetWorkspace.id);
      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: `b-${Date.now()}`,
          sender: "BOT",
          text: res.adjusted
            ? `Arqueo aplicado en ${targetWorkspace.nombre}. Ajuste registrado: ${formatMoney(Math.abs(res.differenceArs), "ARS")}.`
            : `Tu billetera de efectivo ya está cuadrada en ${formatMoney(intent.montoReal, "ARS")}.`,
        },
      ]);
      return;
    }

    if (intent.kind === "TRANSACTION") {
      const created = await addTransaction({
        workspaceId: targetWorkspace.id,
        tipo: intent.tipo,
        descripcion: intent.descripcion,
        monto: intent.monto,
        moneda: intent.moneda,
        es_fijo: intent.es_fijo,
        es_necesario: intent.es_necesario,
        category_id: intent.category_id,
        metodo_pago: intent.metodo_pago,
        fecha: getTodayIso(),
      });

      const updatedTransactions = created
        ? [created, ...state.transactions]
        : state.transactions;
      const freshBudget = calculateUnifiedBudget({
        workspace: targetWorkspace,
        transactions: updatedTransactions,
        plans: state.installmentPlans,
        installments: state.installments,
        cards: state.creditCards,
        period: selectedPeriod,
        displayCurrency: targetWorkspace.moneda_principal,
        currentFxRate,
      });

      const label =
        intent.tipo === "INGRESO"
          ? "Ingreso"
          : intent.tipo === "AHORRO"
            ? "Ahorro/Inversión"
            : `${intent.es_fijo ? "Fijo" : "Variable"} · ${intent.es_necesario ? "Necesario" : "Evitable"}`;

      setMessages((prev) => [
        ...prev,
        userMsg,
        {
          id: `b-${Date.now()}`,
          sender: "BOT",
          text: `Cargado en ${targetWorkspace.nombre}: ${intent.descripcion} (${formatMoney(intent.monto, intent.moneda)}) · ${label}. Saldo disponible del mes: ${formatMoney(freshBudget.saldoDisponibleParaGastar, targetWorkspace.moneda_principal)}.`,
          txId: created?.id,
          esNecesario: intent.es_necesario,
        },
      ]);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* SIMULADOR EN VIVO */}
      <Card className="lg:col-span-7">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[#e2dfd6] pb-3 dark:border-[#1f2735]">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-sky-600 p-2 text-white dark:bg-sky-500">
              <Bot className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Simulador en vivo del Bot de Telegram
              </h2>
              <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
                Probá el enrutamiento automático y los botones directos contra tus datos
              </p>
            </div>
          </div>

          <div className="flex rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-1 text-xs font-semibold dark:border-[#1f2735] dark:bg-[#0d1118]">
            <button
              type="button"
              onClick={() => setChatChannel("PRIVATE")}
              className={`rounded-lg px-2.5 py-1 transition ${
                chatChannel === "PRIVATE"
                  ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                  : "text-[#747b88] dark:text-[#9ca3af]"
              }`}
            >
              Chat Privado (Personal)
            </button>
            <button
              type="button"
              onClick={() => setChatChannel("GROUP")}
              className={`rounded-lg px-2.5 py-1 transition ${
                chatChannel === "GROUP"
                  ? "bg-white text-indigo-700 shadow-2xs dark:bg-[#171d29] dark:text-indigo-300"
                  : "text-[#747b88] dark:text-[#9ca3af]"
              }`}
            >
              Grupo Pareja (Casa)
            </button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 pt-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              "15000 carniceria",
              "8500 cafe variable evitable",
              "usd 200 ahorro",
              "/aporte 150000",
              "/arqueo 30000",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => handleSimulateSend(sample)}
                className="font-mono-num rounded-full border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1 text-[11px] font-semibold text-[#49505b] hover:bg-[#eceae3] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1f2735]"
              >
                {sample}
              </button>
            ))}
          </div>

          <div className="h-80 space-y-3 overflow-y-auto rounded-2xl border border-[#1f2735] bg-[#0a0d12] p-4">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${
                  m.sender === "USER" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    m.sender === "USER"
                      ? "bg-sky-600 text-white"
                      : "border border-[#1f2735] bg-[#11161f] text-slate-100"
                  }`}
                >
                  {m.text}
                </div>
                {m.sender === "BOT" && m.txId && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        toggleTransactionNecesario(m.txId!);
                        setMessages((prev) =>
                          prev.map((msg) =>
                            msg.id === m.id
                              ? { ...msg, esNecesario: !msg.esNecesario }
                              : msg
                          )
                        );
                      }}
                      className="rounded-lg border border-[#2a3446] bg-[#171d29] px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-[#1f2735]"
                    >
                      Cambiar a {m.esNecesario ? "Evitable" : "Necesario"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteTransaction(m.txId!);
                        setMessages((prev) =>
                          prev.map((msg) =>
                            msg.id === m.id
                              ? {
                                  ...msg,
                                  text: "Movimiento deshecho y eliminado.",
                                  txId: undefined,
                                }
                              : msg
                          )
                        );
                      }}
                      className="rounded-lg border border-[#2a3446] bg-[#171d29] px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-[#1f2735]"
                    >
                      Deshacer
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSimulateSend();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              placeholder={`Enviar al bot (${chatChannel === "PRIVATE" ? "Personal" : "Grupo Casa"})...`}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              className="flex-1 rounded-xl border border-[#e2dfd6] bg-white px-3.5 py-2.5 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-[#111318] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
            >
              <Send className="h-4 w-4" /> Enviar
            </button>
          </form>
        </CardContent>
      </Card>

      {/* GUÍA IA MULTIMODAL + ANTIGRAVITY */}
      <Card className="lg:col-span-5">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              IA multimodal ($0/mes) y análisis en Antigravity
            </h3>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-[#49505b] dark:text-[#d1d5db]">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-800/70 dark:bg-indigo-950/30">
            <div className="mb-1 flex items-center justify-between gap-2">
              <strong className="text-indigo-950 dark:text-indigo-200">
                1. Gemini 2.5 Flash en Telegram
              </strong>
              <Badge variant="indigo">Free Tier $0</Badge>
            </div>
            <p className="leading-relaxed">
              Agregando <code className="font-mono">GEMINI_API_KEY</code> de Google AI Studio en tus variables de entorno, el endpoint{" "}
              <code className="font-mono">/api/telegram/webhook</code> procesa automáticamente{" "}
              <strong>notas de voz (.ogg)</strong>, <strong>fotos de tickets</strong> y{" "}
              <strong>capturas o PDFs de Mercado Pago / bancos</strong>.
            </p>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/30">
            <div className="mb-1 flex items-center justify-between gap-2">
              <strong className="text-emerald-950 dark:text-emerald-200">
                2. Exportar Radiografía IA (.md)
              </strong>
              <Badge variant="success">Sin API externa</Badge>
            </div>
            <p className="leading-relaxed">
              Descargá un resumen limpio con tu matriz 2×2, cuotas futuras, metas de ahorro y pozo común para analizar con Antigravity u otra IA.
            </p>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
            >
              <FileText className="h-3.5 w-3.5" />
              Descargar Radiografía IA (.md)
            </button>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[#111318] dark:text-[#f3f4f6]">
              <Terminal className="h-3.5 w-3.5" /> Conectar el Bot en producción
            </div>
            <ol className="list-decimal space-y-1 pl-4 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              <li>
                Creá un bot con <code className="font-mono">@BotFather</code> en Telegram y copiá el token.
              </li>
              <li>
                Registrá el webhook apuntando a{" "}
                <code className="font-mono">https://tu-app.vercel.app/api/telegram/webhook</code>.
              </li>
              <li>Guardá tu Chat ID en Ajustes → Perfil.</li>
              <li>
                En tu grupo compartido de pareja, enviá{" "}
                <code className="font-mono font-bold">
                  /vincular {state.workspaces.find((w) => w.tipo === "SHARED")?.invite_code ?? "CASA2026"}
                </code>
                .
              </li>
            </ol>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
