"use client";

import React, { useState } from "react";
import {
  ArrowRightLeft,
  Banknote,
  BarChart3,
  Bot,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Home,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Moon,
  PiggyBank,
  Plus,
  RefreshCw,
  Settings,
  Sun,
  User,
  X,
} from "lucide-react";
import { KpiAndChartsSection } from "@/components/dashboard/kpi-and-charts";
import { SharedCouplePanel } from "@/components/dashboard/shared-couple-panel";
import { ModuleSwitcher } from "@/components/layout/module-switcher";
import {
  CashArqueoModal,
  QuickTransactionModal,
  SharedContributionModal,
} from "@/components/modals/quick-modals";
import { StatementReconcilerModal } from "@/components/modals/statement-reconciler-modal";
import { CardsView } from "@/components/views/cards-view";
import { HistoryView } from "@/components/views/history-view";
import { SavingsView } from "@/components/views/savings-view";
import { SettingsView } from "@/components/views/settings-view";
import { TelegramAiView } from "@/components/views/telegram-ai-view";
import { TransactionsView } from "@/components/views/transactions-view";
import { useFinance, type NavTab } from "@/context/finance-context";
import { addMonthsToPeriod, formatMoney, formatPeriodLabel } from "@/lib/utils";

export function AppShell() {
  const {
    state,
    activeWorkspace,
    setActiveWorkspaceId,
    selectedPeriod,
    setSelectedPeriod,
    displayCurrency,
    setDisplayCurrency,
    theme,
    toggleTheme,
    activeNavTab,
    setActiveNavTab,
    latestRatesMap,
    ratesLoading,
    refreshLiveRates,
    cashWallet,
    lastAlertMessage,
    clearAlertMessage,
    quickTxModalOpen,
    quickTxPreset,
    openQuickTxModal,
    closeQuickTxModal,
    lastSuccessToast,
    clearSuccessToast,
    signOutAccount,
  } = useFinance();

  const tab = activeNavTab;
  const setTab = setActiveNavTab;
  const [aporteModalOpen, setAporteModalOpen] = useState(false);
  const [arqueoModalOpen, setArqueoModalOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "dashboard", label: "Inicio", icon: LayoutDashboard },
    { id: "transactions", label: "Movimientos", icon: ListOrdered },
    { id: "savings", label: "Ahorros", icon: PiggyBank },
    { id: "cards", label: "Tarjetas", icon: CreditCard },
    { id: "history", label: "Análisis", icon: BarChart3 },
    { id: "telegram", label: "Bot & IA", icon: Bot },
    { id: "settings", label: "Ajustes", icon: Settings },
  ];

  const secondaryMobileNav = navItems.slice(4);
  const mobileBarLeft = [navItems[0], navItems[1]]; // Inicio, Movimientos
  const mobileBarRight = [navItems[3]]; // Tarjetas
  const isMoreTabActive =
    tab === "savings" || secondaryMobileNav.some((item) => item.id === tab);
  const hasSharedWorkspace = state.workspaces.some((w) => w.tipo === "SHARED");

  const partnerNames = state.members
    .filter((m) => m.workspace_id === activeWorkspace.id)
    .map((m) => m.profile?.nombre)
    .filter(Boolean)
    .join(" & ");

  return (
    <div className="min-h-screen bg-[#f5f4f0] pb-[calc(5.25rem+env(safe-area-inset-bottom))] text-[#111318] lg:flex lg:pb-0 dark:bg-[#0a0d12] dark:text-[#f3f4f6]">
      {/* SIDEBAR DESKTOP */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#e2dfd6] lg:bg-white dark:lg:border-[#1f2735] dark:lg:bg-[#11161f]">
        <div className="shrink-0 border-b border-[#e2dfd6] px-5 py-4 dark:border-[#1f2735]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1f2735]/10 bg-[#111318] text-xs font-bold tracking-tight text-emerald-400 dark:border-emerald-500/20 dark:bg-[#171d29]">
              BF
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                Bitácora Financiera
              </h1>
              <p className="flex items-center gap-1.5 truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    state.mode === "demo" ? "bg-sky-500" : "bg-emerald-500"
                  }`}
                />
                {activeWorkspace.tipo === "SHARED" && partnerNames
                  ? partnerNames
                  : state.mode === "demo"
                    ? "Guardado en este navegador"
                    : "Conectado a Supabase"}
              </p>
            </div>
          </div>
          <ModuleSwitcher variant="sidebar" />
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                    : "text-[#49505b] hover:bg-[#f5f4f0] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* BILLETERA EFECTIVO & DÓLAR EN SIDEBAR */}
        <div className="shrink-0 space-y-2.5 border-t border-[#e2dfd6] p-4 dark:border-[#1f2735]">
          <div className="rounded-xl border border-[#e2dfd6] bg-[#f5f4f0]/75 p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="flex items-center justify-between text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
              <span>Efectivo en billetera</span>
              <button
                type="button"
                onClick={() => setArqueoModalOpen(true)}
                className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                Arqueo
              </button>
            </div>
            <p className="font-mono-num mt-1 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              {formatMoney(cashWallet.saldoTeoricoArs, "ARS")}
            </p>
          </div>

          <div className="rounded-xl border border-[#e2dfd6] bg-[#f5f4f0]/75 p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="flex items-center justify-between text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
              <span>Dólar {activeWorkspace.tipo_dolar_referencia}</span>
              <button
                type="button"
                onClick={() => refreshLiveRates(true)}
                className="text-emerald-700 transition hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-300"
                title="Actualizar cotización desde DolarApi"
                aria-label="Actualizar cotización dólar"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${ratesLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
            <p className="font-mono-num mt-1 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              ${latestRatesMap[activeWorkspace.tipo_dolar_referencia].toLocaleString("es-AR")}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              Blue ${latestRatesMap.BLUE.toLocaleString("es-AR")} / Of. $
              {latestRatesMap.OFICIAL.toLocaleString("es-AR")}
            </p>
          </div>

          {state.mode === "supabase" && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0]/75 px-3 py-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {state.currentUser.nombre}
                </p>
                <p className="truncate text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  {state.currentUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => signOutAccount()}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
                className="shrink-0 rounded-lg border border-[#e2dfd6] bg-white p-1.5 text-[#49505b] transition hover:bg-rose-50 hover:text-rose-600 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#d1d5db] dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* CONTENIDO PRINCIPAL */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* HEADER CON SELECTOR DE WORKSPACE Y ACCIONES */}
        <header className="sticky top-0 z-30 border-b border-[#e2dfd6] bg-[#f5f4f0]/95 px-3.5 py-2.5 backdrop-blur-md lg:px-6 lg:py-3 dark:border-[#1f2735] dark:bg-[#0a0d12]/95">
          {/* HEADER DESKTOP (INTACTO) */}
          <div className="hidden lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-2.5">
            {/* Selector de Workspace + período + moneda */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-xl border border-[#e2dfd6] bg-[#eceae3]/75 p-0.5 dark:border-[#1f2735] dark:bg-[#11161f]">
                {state.workspaces.map((ws) => {
                  const isActive = ws.id === activeWorkspace.id;
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => setActiveWorkspaceId(ws.id)}
                      className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        isActive
                          ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                          : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                      }`}
                    >
                      {ws.tipo === "SHARED" ? (
                        <Home
                          className={`h-3.5 w-3.5 ${
                            isActive ? "text-indigo-600 dark:text-indigo-400" : ""
                          }`}
                        />
                      ) : (
                        <User
                          className={`h-3.5 w-3.5 ${
                            isActive ? "text-emerald-600 dark:text-emerald-400" : ""
                          }`}
                        />
                      )}
                      {ws.nombre}
                    </button>
                  );
                })}
                {state.mode === "supabase" && !hasSharedWorkspace && (
                  <button
                    type="button"
                    onClick={() => setTab("settings")}
                    className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-white/80 dark:text-indigo-300 dark:hover:bg-[#171d29]"
                    title="Crear o unirse a un Fondo Común"
                  >
                    <Plus className="h-3.5 w-3.5" /> Fondo Común
                  </button>
                )}
              </div>

              <div className="inline-flex items-center overflow-hidden rounded-xl border border-[#e2dfd6] bg-white dark:border-[#1f2735] dark:bg-[#11161f]">
                <button
                  type="button"
                  onClick={() => setSelectedPeriod(addMonthsToPeriod(selectedPeriod, -1))}
                  aria-label="Mes anterior"
                  title="Mes anterior"
                  className="px-2 py-1.5 text-[#49505b] transition hover:bg-[#f5f4f0] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <input
                  type="month"
                  aria-label="Período mensual"
                  value={selectedPeriod}
                  onChange={(e) => {
                    if (e.target.value) setSelectedPeriod(e.target.value);
                  }}
                  className="font-mono-num border-x border-[#e2dfd6] bg-transparent px-2 py-1.5 text-xs font-semibold text-[#111318] focus:outline-none dark:border-[#1f2735] dark:text-[#f3f4f6]"
                />
                <button
                  type="button"
                  onClick={() => setSelectedPeriod(addMonthsToPeriod(selectedPeriod, 1))}
                  aria-label="Mes siguiente"
                  title="Mes siguiente"
                  className="px-2 py-1.5 text-[#49505b] transition hover:bg-[#f5f4f0] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex rounded-xl border border-[#e2dfd6] bg-white p-0.5 text-xs font-semibold dark:border-[#1f2735] dark:bg-[#11161f]">
                {(["ARS", "USD"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDisplayCurrency(c)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      displayCurrency === c
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Acciones rápidas + Switch Modo Oscuro único */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => openQuickTxModal()}
                className="flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
              >
                <Plus className="h-4 w-4" /> Movimiento
              </button>

              {hasSharedWorkspace && (
                <button
                  type="button"
                  onClick={() => setAporteModalOpen(true)}
                  className="flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-950"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Aportar Fondo</span>
                </button>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                title={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                className="flex items-center justify-center rounded-xl border border-[#e2dfd6] bg-white p-2 text-[#49505b] transition hover:bg-[#eceae3]/60 hover:text-[#111318] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#d1d5db] dark:hover:bg-[#171d29]"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-600" />
                )}
              </button>
            </div>
          </div>

          {/* HEADER MOBILE COMPACTO */}
          <div className="flex flex-col gap-2 lg:hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[#e2dfd6]/60 pb-1.5 dark:border-[#1f2735]">
              <div className="flex min-w-0 items-center gap-2">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#111318] text-[10px] font-bold text-emerald-400 dark:bg-[#171d29]">
                  BF
                </div>
                <span className="truncate text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                  Bitácora
                </span>
              </div>
              <ModuleSwitcher variant="compact" />
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <div className="inline-flex min-w-0 items-center rounded-xl border border-[#e2dfd6] bg-[#eceae3]/75 p-0.5 dark:border-[#1f2735] dark:bg-[#11161f]">
                {state.workspaces.map((ws) => {
                  const isActive = ws.id === activeWorkspace.id;
                  const shortName = ws.tipo === "SHARED" ? "Fondo Común" : "Personal";
                  return (
                    <button
                      key={ws.id}
                      type="button"
                      onClick={() => setActiveWorkspaceId(ws.id)}
                      className={`flex min-w-0 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        isActive
                          ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                          : "text-[#49505b] dark:text-[#9ca3af]"
                      }`}
                    >
                      {ws.tipo === "SHARED" ? (
                        <Home
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? "text-indigo-600 dark:text-indigo-400" : ""
                          }`}
                        />
                      ) : (
                        <User
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isActive ? "text-emerald-600 dark:text-emerald-400" : ""
                          }`}
                        />
                      )}
                      <span className="truncate">{shortName}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex shrink-0 rounded-xl border border-[#e2dfd6] bg-white p-0.5 text-[11px] font-semibold dark:border-[#1f2735] dark:bg-[#11161f]">
                {(["ARS", "USD"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setDisplayCurrency(c)}
                    className={`rounded-lg px-2 py-1 transition ${
                      displayCurrency === c
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#747b88] dark:text-[#9ca3af]"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#d1d5db]"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-600" />
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex shrink-0 items-center rounded-xl border border-[#e2dfd6] bg-white dark:border-[#1f2735] dark:bg-[#11161f]">
                <button
                  type="button"
                  onClick={() => setSelectedPeriod(addMonthsToPeriod(selectedPeriod, -1))}
                  aria-label="Mes anterior"
                  className="px-2 py-1.5 text-[#49505b] active:bg-[#f5f4f0] dark:text-[#9ca3af] dark:active:bg-[#171d29]"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <div className="relative px-1.5 py-1">
                  <span className="font-mono-num block text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
                    {formatPeriodLabel(selectedPeriod)}
                  </span>
                  <input
                    type="month"
                    aria-label="Elegir período mensual"
                    value={selectedPeriod}
                    onChange={(e) => {
                      if (e.target.value) setSelectedPeriod(e.target.value);
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPeriod(addMonthsToPeriod(selectedPeriod, 1))}
                  aria-label="Mes siguiente"
                  className="px-2 py-1.5 text-[#49505b] active:bg-[#f5f4f0] dark:text-[#9ca3af] dark:active:bg-[#171d29]"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex min-w-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setArqueoModalOpen(true)}
                  className="inline-flex min-w-0 items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111318] active:bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                  title="Arqueo de billetera en efectivo"
                >
                  <Banknote className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="font-mono-num truncate">
                    {formatMoney(cashWallet.saldoTeoricoArs, "ARS")}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => refreshLiveRates(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#111318] active:bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                  title="Actualizar cotización"
                >
                  <span className="text-[#747b88] dark:text-[#9ca3af]">
                    {activeWorkspace.tipo_dolar_referencia}
                  </span>
                  <span className="font-mono-num font-bold">
                    ${latestRatesMap[activeWorkspace.tipo_dolar_referencia].toLocaleString("es-AR")}
                  </span>
                  <RefreshCw
                    className={`h-3 w-3 text-emerald-600 dark:text-emerald-400 ${
                      ratesLoading ? "animate-spin" : ""
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* TOAST DE CONFIRMACIÓN */}
        {lastSuccessToast && (
          <div className="mx-3.5 mt-3 flex items-start justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-950 lg:mx-6 lg:items-center lg:px-4 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200">
            <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 items-start gap-2 sm:items-center">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 sm:mt-0 dark:text-emerald-400" />
                <span>{lastSuccessToast.message}</span>
              </span>
              {lastSuccessToast.actionLabel && (
                <button
                  type="button"
                  onClick={() => {
                    if (lastSuccessToast.onAction) {
                      lastSuccessToast.onAction();
                      return;
                    }
                    if (lastSuccessToast.actionPeriod) {
                      setSelectedPeriod(lastSuccessToast.actionPeriod);
                    }
                    if (lastSuccessToast.actionTab) {
                      setTab(lastSuccessToast.actionTab);
                    }
                    clearSuccessToast();
                  }}
                  className="shrink-0 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-[#0a0d12]"
                >
                  {lastSuccessToast.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={clearSuccessToast}
              className="shrink-0 rounded-lg p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900/60"
              aria-label="Cerrar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* BANNER ALERTA 80% TIEMPO REAL */}
        {lastAlertMessage && (
          <div className="mx-4 mt-4 flex items-center justify-between gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 lg:mx-6 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200">
            <span>{lastAlertMessage}</span>
            <button
              type="button"
              onClick={clearAlertMessage}
              className="rounded-lg p-1 hover:bg-rose-100 dark:hover:bg-rose-900/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* VIEW ROUTER */}
        <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-3.5 lg:space-y-6 lg:p-6">
          {tab === "dashboard" && (
            <>
              <KpiAndChartsSection />
              <SharedCouplePanel />
            </>
          )}
          {tab === "savings" && <SavingsView />}
          {tab === "history" && <HistoryView />}
          {tab === "transactions" && <TransactionsView />}
          {tab === "cards" && <CardsView />}
          {tab === "telegram" && <TelegramAiView />}
          {tab === "settings" && <SettingsView />}
        </main>
      </div>

      {/* DRAWER "MÁS" EN MOBILE */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            className="w-full space-y-2 rounded-t-2xl border-t border-[#e2dfd6] bg-white px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] dark:border-[#1f2735] dark:bg-[#11161f]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-[#dcd8ce] dark:bg-[#2a3446]" />
            <div className="mb-1 flex items-center justify-between">
              <span className="text-xs font-bold text-[#747b88] dark:text-[#9ca3af]">
                Más herramientas
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="rounded-lg p-1 text-[#747b88]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {[navItems[2], ...secondaryMobileNav].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                    active
                      ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                      : "bg-[#faf9f6] text-[#111318] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label === "Análisis"
                    ? "Análisis y Gráficos"
                    : item.label === "Ahorros"
                      ? "Ahorros y Metas"
                      : item.label}
                </button>
              );
            })}
            <div className="space-y-2 border-t border-[#e2dfd6] pt-2 dark:border-[#1f2735]">
              {hasSharedWorkspace && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setAporteModalOpen(true);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl bg-indigo-50 px-3.5 py-3 text-sm font-semibold text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
                >
                  <ArrowRightLeft className="h-4 w-4" />
                  Aportar al Fondo Común
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  setArqueoModalOpen(true);
                }}
                className="flex w-full items-center gap-3 rounded-xl bg-emerald-50 px-3.5 py-3 text-sm font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
              >
                <Banknote className="h-4 w-4" />
                Arqueo de Efectivo
              </button>

              {state.mode === "supabase" && !hasSharedWorkspace && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMoreOpen(false);
                    setTab("settings");
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-3 text-sm font-semibold text-indigo-900 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-200"
                >
                  <Home className="h-4 w-4" />
                  Crear / unirse a Fondo Común
                </button>
              )}

              {state.mode === "supabase" && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3.5 py-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                      {state.currentUser.nombre}
                    </p>
                    <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {state.currentUser.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => signOutAccount()}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#11161f] dark:text-rose-300"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Salir
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BOTTOM NAVIGATION MOBILE (BOTÓN CENTRAL + ELEVADO) */}
      <nav className="fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 items-end border-t border-[#e2dfd6] bg-white/95 px-1 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden dark:border-[#1f2735] dark:bg-[#11161f]/95">
        {mobileBarLeft.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight ${
                active
                  ? "text-[#111318] dark:text-[#f3f4f6]"
                  : "text-[#747b88] dark:text-[#6b7280]"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  active ? "text-emerald-600 dark:text-emerald-400" : ""
                }`}
              />
              <span className="max-w-full truncate">
                {item.label === "Movimientos" ? "Movim." : item.label}
              </span>
            </button>
          );
        })}

        <div className="flex flex-col items-center justify-end pb-0.5">
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              openQuickTxModal();
            }}
            aria-label="Registrar nuevo movimiento"
            className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-[#111318] text-white shadow-lg ring-4 ring-[#f5f4f0] transition active:scale-95 dark:bg-emerald-500 dark:text-[#0a0d12] dark:ring-[#0a0d12]"
          >
            <Plus className="h-6 w-6" />
          </button>
          <span className="mt-0.5 text-[10px] font-semibold text-[#111318] dark:text-[#f3f4f6]">
            Nuevo
          </span>
        </div>

        {mobileBarRight.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setMobileMoreOpen(false);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight ${
                active
                  ? "text-[#111318] dark:text-[#f3f4f6]"
                  : "text-[#747b88] dark:text-[#6b7280]"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${
                  active ? "text-emerald-600 dark:text-emerald-400" : ""
                }`}
              />
              <span className="max-w-full truncate">{item.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMoreOpen(!mobileMoreOpen)}
          className={`flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight ${
            isMoreTabActive || mobileMoreOpen
              ? "text-[#111318] dark:text-[#f3f4f6]"
              : "text-[#747b88] dark:text-[#6b7280]"
          }`}
        >
          <Menu
            className={`h-4 w-4 ${
              isMoreTabActive ? "text-emerald-600 dark:text-emerald-400" : ""
            }`}
          />
          <span>Más</span>
        </button>
      </nav>

      {/* MODALES */}
      <QuickTransactionModal
        open={quickTxModalOpen}
        onClose={closeQuickTxModal}
        initialPreset={quickTxPreset}
      />
      <SharedContributionModal
        open={aporteModalOpen}
        onClose={() => setAporteModalOpen(false)}
      />
      <CashArqueoModal
        open={arqueoModalOpen}
        onClose={() => setArqueoModalOpen(false)}
      />
      <StatementReconcilerModal />
    </div>
  );
}
