import React from "react";
import { FeaturedCedearsView } from "@/components/investments/featured-cedears-view";
import { FEATURED_CEDEARS_BY_TICKER } from "@/lib/investments/destacados-data";

interface DestacadosPageProps {
  searchParams?: Promise<{
    compare?: string;
    ticker?: string;
  }>;
}

export default async function InversionesDestacadosPage({
  searchParams,
}: DestacadosPageProps) {
  const resolved = (await searchParams) ?? {};

  const initialCompareTickers = (resolved.compare ?? "")
    .split(",")
    .map((t) => t.trim().toUpperCase())
    .filter((t, idx, arr) => t.length > 0 && Boolean(FEATURED_CEDEARS_BY_TICKER[t]) && arr.indexOf(t) === idx)
    .slice(0, 4);

  const rawTicker = (resolved.ticker ?? "").trim().toUpperCase();
  const initialDetailTicker =
    rawTicker && FEATURED_CEDEARS_BY_TICKER[rawTicker] ? rawTicker : undefined;

  return (
    <FeaturedCedearsView
      initialCompareTickers={initialCompareTickers}
      initialDetailTicker={initialDetailTicker}
    />
  );
}
