"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { TrendingUp, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

export function ModuleSwitcher({
  variant = "sidebar",
  className,
}: {
  variant?: "sidebar" | "compact";
  className?: string;
}) {
  const pathname = usePathname();
  const isInvestments = pathname?.startsWith("/inversiones") ?? false;

  if (variant === "compact") {
    return (
      <nav
        aria-label="Cambiar de módulo"
        className={cn(
          "inline-flex shrink-0 items-center rounded-xl border border-[#e2dfd6] bg-[#eceae3]/80 p-0.5 dark:border-[#1f2735] dark:bg-[#11161f]",
          className
        )}
      >
        <Link
          href="/"
          className={cn(
            "flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition",
            !isInvestments
              ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
          )}
        >
          <Wallet className="h-3 w-3 shrink-0" />
          <span>Finanzas</span>
        </Link>
        <Link
          href="/inversiones"
          className={cn(
            "flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition",
            isInvestments
              ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
              : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
          )}
        >
          <TrendingUp
            className={cn(
              "h-3 w-3 shrink-0",
              isInvestments ? "text-indigo-600 dark:text-indigo-400" : ""
            )}
          />
          <span>Inversiones</span>
        </Link>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Cambiar de módulo"
      className={cn(
        "mt-3 grid grid-cols-2 rounded-xl border border-[#e2dfd6] bg-[#eceae3]/75 p-0.5 dark:border-[#1f2735] dark:bg-[#171d29]",
        className
      )}
    >
      <Link
        href="/"
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
          !isInvestments
            ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
            : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
        )}
      >
        <Wallet
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            !isInvestments ? "text-emerald-600 dark:text-emerald-400" : ""
          )}
        />
        <span>Finanzas</span>
      </Link>
      <Link
        href="/inversiones"
        className={cn(
          "flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
          isInvestments
            ? "border border-[#e2dfd6] bg-white text-[#111318] shadow-2xs dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
            : "text-[#49505b] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
        )}
      >
        <TrendingUp
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            isInvestments ? "text-indigo-600 dark:text-indigo-400" : ""
          )}
        />
        <span>Inversiones</span>
      </Link>
    </nav>
  );
}
