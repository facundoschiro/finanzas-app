import React from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { FinanceProvider } from "@/context/finance-context";
import { buildCleanStateSnapshot } from "@/lib/demo-data";
import { fetchDolarApiRates } from "@/lib/finance/exchange-rate";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { loadInitialFinanceData } from "@/lib/supabase/data-loader";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const hydrated = await loadInitialFinanceData();

  if (isSupabaseConfigured() && !hydrated) {
    redirect("/login");
  }

  let initialData =
    hydrated && hydrated.mode === "supabase"
      ? {
          ...hydrated,
          currentUser: hydrated.currentUser!,
        }
      : buildCleanStateSnapshot();

  if (initialData.exchangeRates.length === 0) {
    try {
      const liveRates = await fetchDolarApiRates();
      if (liveRates.length > 0) {
        initialData = {
          ...initialData,
          exchangeRates: liveRates,
        };
      }
    } catch {
      // Client auto-fetch will retry if SSR fetch fails
    }
  }

  return (
    <FinanceProvider initialData={initialData}>
      <AppShell />
    </FinanceProvider>
  );
}
