"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Calendar, X } from "lucide-react";
import { cn, formatDateDisplay, parseDateDisplayToIso } from "@/lib/utils";

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-[#e2dfd6] bg-white shadow-[0_1px_2px_rgba(17,19,24,0.03)] dark:border-[#1f2735] dark:bg-[#11161f] dark:shadow-none",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("px-5 pt-5 pb-2", className)}>{children}</div>;
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("px-5 pb-5", className)}>{children}</div>;
}

export function Badge({
  variant = "default",
  className,
  children,
}: {
  variant?: "default" | "success" | "warning" | "danger" | "info" | "indigo";
  className?: string;
  children: React.ReactNode;
}) {
  const styles: Record<string, string> = {
    default:
      "bg-[#eceae3] text-[#49505b] border-[#e2dfd6] dark:bg-[#171d29] dark:text-[#9ca3af] dark:border-[#2a3446]",
    success:
      "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70",
    warning:
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/70",
    danger:
      "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70",
    info:
      "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/70",
    indigo:
      "bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/70",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function ExpenseClassificationBadge({
  esFijo,
  esNecesario,
  compact = false,
}: {
  esFijo: boolean;
  esNecesario: boolean;
  compact?: boolean;
}) {
  return (
    <Badge
      variant={esNecesario ? "info" : "warning"}
      className={cn(
        "shrink-0 font-semibold",
        compact ? "px-2 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]"
      )}
    >
      {esFijo ? "Fijo" : "Variable"} · {esNecesario ? "Necesario" : "Evitable"}
    </Badge>
  );
}

export function ConfirmDeleteModal({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Eliminar",
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  description: string;
  confirmLabel?: string;
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidthClass="sm:max-w-md"
      preventClose={loading}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900 dark:border-rose-800/70 dark:bg-rose-950/35 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <p className="leading-relaxed">{description}</p>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            className="rounded-xl border border-[#e2dfd6] bg-white px-4 py-2 text-xs font-semibold text-[#49505b] transition hover:bg-[#faf9f6] disabled:opacity-50 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1f2735]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void onConfirm()}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
          >
            {loading ? "Eliminando..." : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ExpenseClassificationPill({
  esFijo,
  esNecesario,
  onToggleFijo,
  onToggleNecesario,
  compact = false,
}: {
  esFijo: boolean;
  esNecesario: boolean;
  onToggleFijo: () => void;
  onToggleNecesario: () => void;
  compact?: boolean;
}) {
  const padClass = compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]";

  return (
    <span className="inline-flex shrink-0 items-center overflow-hidden rounded-full border border-[#e2dfd6] dark:border-[#2a3446]">
      <button
        type="button"
        onClick={onToggleFijo}
        title="Cambiar entre Fijo y Variable"
        aria-label={`Clasificación de frecuencia: ${esFijo ? "Fijo" : "Variable"}. Tocá para cambiar a ${esFijo ? "Variable" : "Fijo"}.`}
        className={cn(
          "cursor-pointer border-r border-[#e2dfd6] font-semibold transition dark:border-[#2a3446]",
          padClass,
          esFijo
            ? "bg-[#111318]/8 text-[#111318] hover:bg-[#111318]/15 dark:bg-white/12 dark:text-[#f3f4f6] dark:hover:bg-white/20"
            : "bg-[#f5f4f0] text-[#5c6370] hover:bg-[#e7e5dd] dark:bg-[#171d29] dark:text-[#9ca3af] dark:hover:bg-[#222a3a]"
        )}
      >
        {esFijo ? "Fijo" : "Variable"}
      </button>
      <button
        type="button"
        onClick={onToggleNecesario}
        title="Cambiar entre Necesario y Evitable"
        aria-label={`Clasificación de prioridad: ${esNecesario ? "Necesario" : "Evitable"}. Tocá para cambiar a ${esNecesario ? "Evitable" : "Necesario"}.`}
        className={cn(
          "cursor-pointer font-semibold transition",
          padClass,
          esNecesario
            ? "bg-sky-100/80 text-sky-900 hover:bg-sky-200/80 dark:bg-sky-950/80 dark:text-sky-300 dark:hover:bg-sky-900/80"
            : "bg-amber-100/90 text-amber-950 hover:bg-amber-200/80 dark:bg-amber-950/80 dark:text-amber-300 dark:hover:bg-amber-900/80"
        )}
      >
        {esNecesario ? "Necesario" : "Evitable"}
      </button>
    </span>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = "sm:max-w-lg",
  preventClose = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  preventClose?: boolean;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open || preventClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, preventClose, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#0a0d12]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (!preventClose && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          "max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-[#e2dfd6] bg-white px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-2xl sm:p-6 dark:border-[#1f2735] dark:bg-[#11161f]",
          maxWidthClass
        )}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-[#dcd8ce] sm:hidden dark:bg-[#2a3446]" />
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#e2dfd6] pb-3 dark:border-[#1f2735]">
          <div>
            <h3 className="text-lg font-bold tracking-tight text-[#111318] dark:text-[#f3f4f6]">
              {title}
            </h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[#747b88] dark:text-[#9ca3af]">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={preventClose}
            onClick={() => {
              if (!preventClose) onClose();
            }}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-[#747b88] transition hover:bg-[#eceae3] hover:text-[#111318] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#9ca3af] dark:hover:bg-[#171d29] dark:hover:text-[#f3f4f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  max,
  colorClass = "bg-emerald-500",
}: {
  value: number;
  max: number;
  colorClass?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-[#eceae3] dark:bg-[#1f2735]">
      <div
        className={cn("h-full rounded-full transition-all duration-300", colorClass)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

/**
 * Date input that always displays and accepts Argentine `dd/mm/aaaa` format
 * regardless of browser/OS locale, while emitting ISO `YYYY-MM-DD` strings.
 */
export function DateInput({
  value,
  onChange,
  className,
  placeholder = "dd/mm/aaaa",
  ariaLabel,
  disabled = false,
  required = false,
}: {
  value: string;
  onChange: (isoDate: string) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  required?: boolean;
}) {
  const nativeRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(() => formatDateDisplay(value));
  const [focused, setFocused] = useState(false);
  const prevValueRef = useRef(value);

  useEffect(() => {
    const valueChanged = prevValueRef.current !== value;
    prevValueRef.current = value;

    if (!focused) {
      setText(formatDateDisplay(value));
      return;
    }

    if (valueChanged && parseDateDisplayToIso(text) !== (value || null)) {
      setText(formatDateDisplay(value));
    }
  }, [value, focused, text]);

  const handleOpenPicker = () => {
    const el = nativeRef.current;
    if (!el || disabled) return;
    try {
      if (typeof el.showPicker === "function") {
        el.showPicker();
        return;
      }
    } catch {
      // Fallback below for browsers restricting showPicker
    }
    el.focus();
    el.click();
  };

  return (
    <div className="relative flex items-center">
      <input
        type="text"
        inputMode="numeric"
        maxLength={10}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(formatDateDisplay(value));
        }}
        onChange={(e) => {
          const cleaned = e.target.value.replace(/[^\d/]/g, "").slice(0, 10);
          setText(cleaned);

          if (!cleaned.trim()) {
            if (!required) onChange("");
            return;
          }

          const parsed = parseDateDisplayToIso(cleaned);
          if (parsed) {
            onChange(parsed);
          }
        }}
        className={cn(className, "pr-9")}
      />

      <input
        ref={nativeRef}
        type="date"
        value={value}
        tabIndex={-1}
        aria-hidden="true"
        disabled={disabled}
        onChange={(e) => {
          const nextIso = e.target.value;
          setText(formatDateDisplay(nextIso));
          onChange(nextIso);
        }}
        className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />

      <button
        type="button"
        disabled={disabled}
        onClick={handleOpenPicker}
        aria-label={ariaLabel ? `Abrir calendario de ${ariaLabel}` : "Abrir calendario"}
        className="absolute right-2 flex h-6 w-6 items-center justify-center rounded-md text-[#747b88] transition hover:bg-[#eceae3] hover:text-[#111318] disabled:opacity-40 dark:text-[#9ca3af] dark:hover:bg-[#222a3a] dark:hover:text-[#f3f4f6]"
      >
        <Calendar className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
