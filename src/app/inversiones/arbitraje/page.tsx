import React from "react";
import { ArbitrageView } from "@/components/investments/arbitrage-view";

interface ArbitragePageProps {
  searchParams?: Promise<{ ticker?: string }>;
}

export default async function ArbitragePage({ searchParams }: ArbitragePageProps) {
  const resolved = (await searchParams) ?? {};
  const initialTicker = resolved.ticker?.trim().toUpperCase() || undefined;
  return <ArbitrageView initialTicker={initialTicker} />;
}
