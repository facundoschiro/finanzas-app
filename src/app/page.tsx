import React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { FinanceProvider } from "@/context/finance-context";
import { buildCleanStateSnapshot } from "@/lib/demo-data";
import { loadInitialFinanceData } from "@/lib/supabase/data-loader";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const hydrated = await loadInitialFinanceData();

  const initialData =
    hydrated && hydrated.workspaces.length > 0 && hydrated.currentUser
      ? {
          ...hydrated,
          currentUser: hydrated.currentUser,
        }
      : buildCleanStateSnapshot();

  return (
    <FinanceProvider initialData={initialData}>
      <AppShell />
    </FinanceProvider>
  );
}
