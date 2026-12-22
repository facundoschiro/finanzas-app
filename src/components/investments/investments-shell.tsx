"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertCircle,
  ArrowLeftRight,
  Award,
  Briefcase,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Landmark,
  LogOut,
  Menu,
  Moon,
  PieChart,
  Plus,
  RefreshCw,
  Scale,
  Settings,
  Sun,
  Target,
  X,
} from "lucide-react";
import { AssetDetailModal } from "@/components/investments/asset-detail-modal";
import { BrokerImportModal } from "@/components/investments/broker-import-modal";
import { OperationModal } from "@/components/investments/operation-modal";
import { ModuleSwitcher } from "@/components/layout/module-switcher";
import { useInvestments } from "@/context/investments-context";
import { cn } from "@/lib/utils";

function formatRelativeMinutes(iso: string | null, nowMs: number): string {
  if (!iso || nowMs === 0) return "Sin actualizar";
  const diffMin = Math.max(
    0,
    Math.floor((nowMs - new Date(iso).getTime()) / 60000)
  );
  if (diffMin === 0) return "Actualizado recién";
  if (diffMin === 1) return "Act. hace 1 min";
  if (diffMin < 60) return `Act. hace ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  return `Act. hace ${diffHours} h`;
}

export function InvestmentsShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const {
    mode,
    currentUser,
    settings,
    latestRatesMap,
    displayCurrency,
    setDisplayCurrency,
    theme,
    toggleTheme,
    quotesLoading,
    lastQuotesUpdatedAt,
    ratesLoading,
    refreshQuotes,
    refreshLiveRates,
    operationModalOpen: _opOpen,
    openOperationModal,
    openBrokerImportModal,
    toast,
    clearToast,
    signOutAccount,
  } = useInvestments();

  const [nowMs, setNowMs] = useState(0);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, [lastQuotesUpdatedAt]);

  useEffect(() => {
    setMobileMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMoreOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMoreOpen]);

  const isDestacados = pathname?.startsWith("/inversiones/destacados") ?? false;
  const isFairValue = pathname?.startsWith("/inversiones/fair-value") ?? false;
  const isArbitrage = pathname?.startsWith("/inversiones/arbitraje") ?? false;
  const isFixedIncome = pathname?.startsWith("/inversiones/renta-fija") ?? false;
  const isRebalance = pathname?.startsWith("/inversiones/rebalanceo") ?? false;
  const isTax = pathname?.startsWith("/inversiones/impuestos") ?? false;
  const isRetirement = pathname?.startsWith("/inversiones/retiro") ?? false;
  const isSettings = pathname?.startsWith("/inversiones/ajustes") ?? false;
  const isPortfolio =
    !isDestacados &&
    !isFairValue &&
    !isArbitrage &&
    !isFixedIncome &&
    !isRebalance &&
    !isTax &&
    !isRetirement &&
    !isSettings;

  const pageTitle = isDestacados
    ? "CEDEARs Destacados"
    : isFairValue
      ? "Fair Value y Calidad"
      : isArbitrage
        ? "Arbitraje ARS vs. D"
        : isFixedIncome
          ? "Renta Fija & Cobros"
          : isRebalance
            ? "Rebalanceo & Smart DCA"
            : isTax
              ? "Reporte Impositivo 31/12"
              : isRetirement
                ? "Retiro e Interés Compuesto"
                : isSettings
                  ? "Ajustes de Inversiones"
                  : "Portfolio";
  const freshnessText = quotesLoading
    ? "Actualizando precios..."
    : formatRelativeMinutes(lastQuotesUpdatedAt, nowMs);

  const isMoreTabActive =
    isFixedIncome ||
    isRebalance ||
    isArbitrage ||
    isRetirement ||
    isTax ||
    isSettings;

  const mobileMoreNavItems = [
    {
      href: "/inversiones/renta-fija",
      label: "Renta Fija & Cobros",
      icon: Coins,
      active: isFixedIncome,
    },
    {
      href: "/inversiones/rebalanceo",
      label: "Rebalanceo & Smart DCA",
      icon: PieChart,
      active: isRebalance,
    },
    {
      href: "/inversiones/arbitraje",
      label: "Arbitraje ARS vs. D",
      icon: ArrowLeftRight,
      active: isArbitrage,
    },
    {
      href: "/inversiones/retiro",
      label: "Retiro e Interés Compuesto",
      icon: Target,
      active: isRetirement,
    },
    {
      href: "/inversiones/impuestos",
      label: "Reporte Impositivo",
      icon: Landmark,
      active: isTax,
    },
    {
      href: "/inversiones/ajustes",
      label: "Ajustes",
      icon: Settings,
      active: isSettings,
    },
  ];

  const navItems = [
    { href: "/inversiones", label: "Portfolio", icon: Briefcase, active: isPortfolio },
    {
      href: "/inversiones/renta-fija",
      label: "Renta Fija & Cobros",
      icon: Coins,
      active: isFixedIncome,
    },
    {
      href: "/inversiones/rebalanceo",
      label: "Rebalanceo & DCA",
      icon: PieChart,
      active: isRebalance,
    },
    {
      href: "/inversiones/destacados",
      label: "Destacados",
      icon: Award,
      active: isDestacados,
    },
    {
      href: "/inversiones/fair-value",
      label: "Fair Value",
      icon: Scale,
      active: isFairValue,
    },
    {
      href: "/inversiones/arbitraje",
      label: "Arbitraje",
      icon: ArrowLeftRight,
      active: isArbitrage,
    },
    {
      href: "/inversiones/retiro",
      label: "Retiro",
      icon: Target,
      active: isRetirement,
    },
    {
      href: "/inversiones/impuestos",
      label: "Impuestos",
      icon: Landmark,
      active: isTax,
    },
    {
      href: "/inversiones/ajustes",
      label: "Ajustes",
      icon: Settings,
      active: isSettings,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f5f4f0] pb-[calc(5.25rem+env(safe-area-inset-bottom))] text-[#111318] lg:flex lg:pb-0 dark:bg-[#0a0d12] dark:text-[#f3f4f6]">
      {/* SIDEBAR DESKTOP */}
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#e2dfd6] lg:bg-white dark:lg:border-[#1f2735] dark:lg:bg-[#11161f]">
        <div className="shrink-0 border-b border-[#e2dfd6] px-5 py-4 dark:border-[#1f2735]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#1f2735]/10 bg-[#111318] text-xs font-bold tracking-tight text-indigo-400 dark:border-indigo-500/20 dark:bg-[#171d29]">
              BF
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                Bitácora Financiera
              </h1>
              <p className="flex items-center gap-1.5 truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                <span
                  className={`inline-block h-1.5 w-1.5 rounded-full ${
                    mode === "demo" ? "bg-sky-500" : "bg-indigo-500"
                  }`}
                />
                {mode === "demo"
                  ? "Inversiones · Modo local"
                  : "Inversiones personales"}
              </p>
            </div>
          </div>
          <ModuleSwitcher variant="sidebar" />
        </div>

        <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition",
                  item.active
                    ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                    : "text-[#49505b] hover:bg-[#f5f4f0] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* DÓLARES DE REFERENCIA Y PERFIL */}
        <div className="shrink-0 space-y-2.5 border-t border-[#e2dfd6] p-4 dark:border-[#1f2735]">
          <div className="rounded-xl border border-[#e2dfd6] bg-[#f5f4f0]/75 p-3 dark:border-[#1f2735] dark:bg-[#171d29]">
            <div className="flex items-center justify-between text-xs font-medium text-[#747b88] dark:text-[#9ca3af]">
              <span>Dólar {settings.dolar_referencia} (ref.)</span>
              <button
                type="button"
                onClick={() => refreshLiveRates(true)}
                className="text-indigo-700 transition hover:text-indigo-900 dark:text-indigo-400 dark:hover:text-indigo-300"
                title="Actualizar cotización desde DolarApi"
                aria-label="Actualizar cotización dólar"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${ratesLoading ? "animate-spin" : ""}`}
                />
              </button>
            </div>
            <p className="font-mono-num mt-1 text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              ${latestRatesMap[settings.dolar_referencia].toLocaleString("es-AR")}
            </p>
            <p className="font-mono-num mt-0.5 text-[11px] text-[#747b88] dark:text-[#9ca3af]">
              {settings.dolar_referencia === "CCL" ? "MEP" : "CCL"} $
              {latestRatesMap[
                settings.dolar_referencia === "CCL" ? "MEP" : "CCL"
              ].toLocaleString("es-AR")}{" "}
              · Cripto ${latestRatesMap.CRIPTO.toLocaleString("es-AR")}
            </p>
          </div>

          {mode === "supabase" && currentUser && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0]/75 px-3 py-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {currentUser.nombre}
                </p>
                <p className="truncate text-[10px] text-[#747b88] dark:text-[#9ca3af]">
                  {currentUser.email}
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
        <header className="sticky top-0 z-30 border-b border-[#e2dfd6] bg-[#f5f4f0]/95 px-3.5 py-2.5 backdrop-blur-md lg:px-6 lg:py-3 dark:border-[#1f2735] dark:bg-[#0a0d12]/95">
          {/* HEADER DESKTOP */}
          <div className="hidden lg:flex lg:items-center lg:justify-between lg:gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-base font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
                {pageTitle}
              </h2>
              <span className="rounded-full border border-[#e2dfd6] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#747b88] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#9ca3af]">
                {freshnessText}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex rounded-xl border border-[#e2dfd6] bg-white p-0.5 text-xs font-semibold dark:border-[#1f2735] dark:bg-[#11161f]">
                {(["USD", "ARS"] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setDisplayCurrency(cur)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 transition",
                      displayCurrency === cur
                        ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                        : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
                    )}
                  >
                    {cur === "USD" ? "U$S" : "ARS"}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => refreshQuotes(true)}
                disabled={quotesLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] transition hover:bg-[#eceae3]/60 hover:text-[#111318] disabled:opacity-50 dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#d1d5db] dark:hover:bg-[#171d29]"
                title="Actualizar cotizaciones de mercado"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${quotesLoading ? "animate-spin" : ""}`}
                />
                Actualizar
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={
                  theme === "dark"
                    ? "Cambiar a modo claro"
                    : "Cambiar a modo oscuro"
                }
                className="flex items-center justify-center rounded-xl border border-[#e2dfd6] bg-white p-2 text-[#49505b] transition hover:bg-[#eceae3]/60 hover:text-[#111318] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#d1d5db] dark:hover:bg-[#171d29]"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-indigo-600" />
                )}
              </button>

              <button
                type="button"
                onClick={openBrokerImportModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] transition hover:bg-[#eceae3]/60 dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#f3f4f6] dark:hover:bg-[#171d29]"
                title="Importar operaciones desde CSV, Excel o PDF de tu broker"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                Importar
              </button>

              <button
                type="button"
                onClick={() => openOperationModal()}
                className="flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] dark:bg-indigo-500 dark:text-white dark:hover:bg-indigo-400"
              >
                <Plus className="h-4 w-4" /> Operación
              </button>
            </div>
          </div>

          {/* HEADER MOBILE COMPACTO */}
          <div className="flex flex-col gap-2 lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <ModuleSwitcher variant="compact" />

              <div className="flex items-center gap-1.5">
                <div className="flex shrink-0 rounded-xl border border-[#e2dfd6] bg-white p-0.5 text-[11px] font-semibold dark:border-[#1f2735] dark:bg-[#11161f]">
                  {(["USD", "ARS"] as const).map((cur) => (
                    <button
                      key={cur}
                      type="button"
                      onClick={() => setDisplayCurrency(cur)}
                      className={cn(
                        "rounded-lg px-2 py-1 transition",
                        displayCurrency === cur
                          ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                          : "text-[#747b88] dark:text-[#9ca3af]"
                      )}
                    >
                      {cur === "USD" ? "U$S" : "ARS"}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Cambiar tema"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#e2dfd6] bg-white text-[#49505b] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#d1d5db]"
                >
                  {theme === "dark" ? (
                    <Sun className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Moon className="h-4 w-4 text-indigo-600" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => refreshLiveRates(true)}
                title="Actualizar cotización CCL y MEP"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 font-semibold text-[#111318] active:bg-[#faf9f6] dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#f3f4f6] dark:active:bg-[#171d29]"
              >
                <span className="text-[#747b88] dark:text-[#9ca3af]">CCL</span>
                <span className="font-mono-num">
                  ${latestRatesMap.CCL.toLocaleString("es-AR")}
                </span>
                <span className="text-[#747b88] dark:text-[#9ca3af]">· MEP</span>
                <span className="font-mono-num">
                  ${latestRatesMap.MEP.toLocaleString("es-AR")}
                </span>
                {ratesLoading && (
                  <RefreshCw className="h-3 w-3 shrink-0 animate-spin text-indigo-600 dark:text-indigo-400" />
                )}
              </button>

              <button
                type="button"
                onClick={() => refreshQuotes(true)}
                disabled={quotesLoading}
                className="inline-flex min-w-0 items-center gap-1 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 font-medium text-[#49505b] active:bg-[#faf9f6] disabled:opacity-60 dark:border-[#1f2735] dark:bg-[#11161f] dark:text-[#9ca3af] dark:active:bg-[#171d29]"
              >
                <span className="truncate">{freshnessText}</span>
                <RefreshCw
                  className={`h-3 w-3 shrink-0 text-indigo-600 dark:text-indigo-400 ${
                    quotesLoading ? "animate-spin" : ""
                  }`}
                />
              </button>
            </div>
          </div>
        </header>

        {/* TOAST */}
        {toast && (
          <div
            className={cn(
              "mx-3.5 mt-3 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold lg:mx-6 lg:px-4",
              toast.kind === "error"
                ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-200"
                : "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200"
            )}
          >
            <span className="flex items-center gap-2">
              {toast.kind === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>{toast.message}</span>
            </span>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Cerrar aviso"
              className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 p-3.5 lg:space-y-6 lg:p-6">
          {children}
        </main>
      </div>

      {/* DRAWER "MÁS" EN MOBILE */}
      {mobileMoreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMoreOpen(false)}
        >
          <div
            id="investments-mobile-more-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Más herramientas"
            className="max-h-[82dvh] w-full space-y-2 overflow-y-auto rounded-t-2xl border-t border-[#e2dfd6] bg-white px-4 pt-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] dark:border-[#1f2735] dark:bg-[#11161f]"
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
                aria-label="Cerrar menú"
                className="rounded-lg p-1 text-[#747b88]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {mobileMoreNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMoreOpen(false)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition",
                    item.active
                      ? "bg-[#111318] text-white dark:bg-[#eceae3] dark:text-[#0a0d12]"
                      : "bg-[#faf9f6] text-[#111318] dark:bg-[#171d29] dark:text-[#f3f4f6]"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
            <div className="space-y-2 border-t border-[#e2dfd6] pt-2 dark:border-[#1f2735]">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  openBrokerImportModal();
                }}
                className="flex w-full items-center gap-3 rounded-xl bg-indigo-50 px-3.5 py-3 text-sm font-semibold text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200"
              >
                <FileSpreadsheet className="h-4 w-4 shrink-0" />
                Importar operaciones de broker
              </button>

              {mode === "supabase" && currentUser && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-3.5 py-2.5 dark:border-[#1f2735] dark:bg-[#171d29]">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#111318] dark:text-[#f3f4f6]">
                      {currentUser.nombre}
                    </p>
                    <p className="truncate text-[11px] text-[#747b88] dark:text-[#9ca3af]">
                      {currentUser.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMoreOpen(false);
                      signOutAccount();
                    }}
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

      {/* BOTTOM NAVIGATION MOBILE (5 ACCESOS CON BOTÓN CENTRAL ELEVADO) */}
      <nav className="fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 items-end border-t border-[#e2dfd6] bg-white/95 px-1 pt-1.5 pb-[calc(0.45rem+env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden dark:border-[#1f2735] dark:bg-[#11161f]/95">
        <Link
          href="/inversiones"
          onClick={() => setMobileMoreOpen(false)}
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight",
            isPortfolio
              ? "text-[#111318] dark:text-[#f3f4f6]"
              : "text-[#747b88] dark:text-[#6b7280]"
          )}
        >
          <Briefcase
            className={cn(
              "h-4 w-4",
              isPortfolio ? "text-indigo-600 dark:text-indigo-400" : ""
            )}
          />
          <span className="max-w-full truncate">Portfolio</span>
        </Link>

        <Link
          href="/inversiones/destacados"
          onClick={() => setMobileMoreOpen(false)}
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight",
            isDestacados
              ? "text-[#111318] dark:text-[#f3f4f6]"
              : "text-[#747b88] dark:text-[#6b7280]"
          )}
        >
          <Award
            className={cn(
              "h-4 w-4",
              isDestacados ? "text-indigo-600 dark:text-indigo-400" : ""
            )}
          />
          <span className="max-w-full truncate">Destacados</span>
        </Link>

        <div className="flex flex-col items-center justify-end pb-0.5">
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              openOperationModal();
            }}
            aria-label="Cargar nueva operación"
            className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-[#111318] text-white shadow-lg ring-4 ring-[#f5f4f0] transition active:scale-95 dark:bg-indigo-500 dark:text-white dark:ring-[#0a0d12]"
          >
            <Plus className="h-6 w-6" />
          </button>
          <span className="mt-0.5 text-[10px] font-semibold text-[#111318] dark:text-[#f3f4f6]">
            Operar
          </span>
        </div>

        <Link
          href="/inversiones/fair-value"
          onClick={() => setMobileMoreOpen(false)}
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight",
            isFairValue
              ? "text-[#111318] dark:text-[#f3f4f6]"
              : "text-[#747b88] dark:text-[#6b7280]"
          )}
        >
          <Scale
            className={cn(
              "h-4 w-4",
              isFairValue ? "text-indigo-600 dark:text-indigo-400" : ""
            )}
          />
          <span className="max-w-full truncate">Fair Value</span>
        </Link>

        <button
          type="button"
          onClick={() => setMobileMoreOpen((prev) => !prev)}
          aria-expanded={mobileMoreOpen}
          aria-controls="investments-mobile-more-drawer"
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] font-semibold tracking-tight",
            isMoreTabActive || mobileMoreOpen
              ? "text-[#111318] dark:text-[#f3f4f6]"
              : "text-[#747b88] dark:text-[#6b7280]"
          )}
        >
          <Menu
            className={cn(
              "h-4 w-4",
              isMoreTabActive ? "text-indigo-600 dark:text-indigo-400" : ""
            )}
          />
          <span>Más</span>
        </button>
      </nav>

      <OperationModal />
      <AssetDetailModal />
      <BrokerImportModal />
    </div>
  );
}
