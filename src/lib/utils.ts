import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Currency } from "@/types/finance";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatMoney(
  amount: number,
  currency: Currency = "ARS",
  compact = false
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  if (currency === "USD") {
    const absAmount = Math.abs(safeAmount);
    const formatted = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: compact ? 0 : 2,
      notation: compact && absAmount >= 10000 ? "compact" : "standard",
    }).format(absAmount);
    return `${safeAmount < 0 ? "-" : ""}U$S\u00A0${formatted}`;
  }
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
    notation: compact && Math.abs(safeAmount) >= 1000000 ? "compact" : "standard",
  }).format(safeAmount);
}

export function getCurrentPeriod(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function getTodayIso(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatDateDisplay(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const match = String(isoDate).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(isoDate);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function parseDateDisplayToIso(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let day: number;
  let month: number;
  let year: number;

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    day = Number(slashMatch[1]);
    month = Number(slashMatch[2]);
    year = Number(slashMatch[3]);
  } else if (/^\d{8}$/.test(trimmed)) {
    day = Number(trimmed.slice(0, 2));
    month = Number(trimmed.slice(2, 4));
    year = Number(trimmed.slice(4, 8));
  } else {
    return null;
  }

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }

  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function addMonthsToPeriod(period: string, months: number): string {
  const [yStr, mStr] = period.split("-");
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = new Date(y, m + months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatPeriodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  const months = [
    "Ene",
    "Feb",
    "Mar",
    "Abr",
    "May",
    "Jun",
    "Jul",
    "Ago",
    "Sep",
    "Oct",
    "Nov",
    "Dic",
  ];
  return `${months[month - 1]} ${String(year).slice(-2)}`;
}

export function formatPeriodLong(period: string): string {
  const [year, month] = period.split("-").map(Number);
  if (!year || !month) return period;
  const months = [
    "Enero",
    "Febrero",
    "Marzo",
    "Abril",
    "Mayo",
    "Junio",
    "Julio",
    "Agosto",
    "Septiembre",
    "Octubre",
    "Noviembre",
    "Diciembre",
  ];
  return `${months[month - 1]} ${year}`;
}

export function convertAmount(
  amount: number,
  fromCurrency: Currency,
  toCurrency: Currency,
  fxRate: number
): number {
  const safeRate = fxRate > 0 ? fxRate : 1;
  if (fromCurrency === toCurrency) return amount;
  if (fromCurrency === "USD" && toCurrency === "ARS") {
    return amount * safeRate;
  }
  return amount / safeRate;
}

export function getEffectiveTransactionPeriod(tx: {
  fecha: string;
  periodo_presupuestario?: string | null;
}): string {
  if (tx.periodo_presupuestario && /^\d{4}-\d{2}$/.test(tx.periodo_presupuestario)) {
    return tx.periodo_presupuestario;
  }
  return tx.fecha.slice(0, 7);
}

export function formatDualMoney(
  amount: number,
  moneda: Currency,
  fxRate: number
): { primary: string; secondary: string } {
  const primary = formatMoney(amount, moneda);
  const targetCurrency: Currency = moneda === "USD" ? "ARS" : "USD";
  const converted = convertAmount(amount, moneda, targetCurrency, fxRate);
  const secondary = `≈ ${formatMoney(converted, targetCurrency)}`;
  return { primary, secondary };
}
