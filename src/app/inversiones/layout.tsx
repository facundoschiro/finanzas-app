import React from "react";
import { redirect } from "next/navigation";
import { InvestmentsShell } from "@/components/investments/investments-shell";
import { InvestmentsProvider } from "@/context/investments-context";
import { fetchDolarApiRates } from "@/lib/finance/exchange-rate";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  buildEmptyInvestmentsSnapshot,
  loadInitialInvestmentsData,
} from "@/lib/supabase/investments-loader";

export const dynamic = "force-dynamic";

export default async function InvestmentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hydrated = await loadInitialInvestmentsData();

  if (isSupabaseConfigured() && !hydrated) {
    redirect("/login?next=/inversiones");
  }

  let initialData = hydrated ?? buildEmptyInvestmentsSnapshot();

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
      // Client auto-fetch reintenta en segundo plano
    }
  }

  return (
    <InvestmentsProvider initialData={initialData}>
      <InvestmentsShell>{children}</InvestmentsShell>
    </InvestmentsProvider>
  );
}
