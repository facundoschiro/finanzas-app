import type { AdvisorFeaturedValuation } from "@/types/investments";
import { FEATURED_CEDEARS_GROUP_1 } from "./destacados/group-1";
import { FEATURED_CEDEARS_GROUP_2 } from "./destacados/group-2";
import { FEATURED_CEDEARS_GROUP_3 } from "./destacados/group-3";
import { FEATURED_CEDEARS_GROUP_4 } from "./destacados/group-4";
import { FEATURED_CEDEARS_GROUP_5 } from "./destacados/group-5";
import { FEATURED_CEDEARS_GROUP_6 } from "./destacados/group-6";
import { FEATURED_CEDEARS_GROUP_7 } from "./destacados/group-7";

const ALL_GROUPS_FEATURED: AdvisorFeaturedValuation[] = [
  ...FEATURED_CEDEARS_GROUP_1,
  ...FEATURED_CEDEARS_GROUP_2,
  ...FEATURED_CEDEARS_GROUP_3,
  ...FEATURED_CEDEARS_GROUP_4,
  ...FEATURED_CEDEARS_GROUP_5,
  ...FEATURED_CEDEARS_GROUP_6,
  ...FEATURED_CEDEARS_GROUP_7,
];

/**
 * Catálogo curado de los 49 informes modernos (2026) de CEDEARs Destacados — Asesoría Financiera RGG.
 */
export const FEATURED_CEDEARS_RGG: AdvisorFeaturedValuation[] = [
  ...ALL_GROUPS_FEATURED,
].sort((a, b) => a.tickerUsa.localeCompare(b.tickerUsa));

export const FEATURED_USA_TICKERS: string[] = FEATURED_CEDEARS_RGG.map(
  (item) => item.tickerUsa
);

export const FEATURED_CEDEARS_BY_TICKER: Record<string, AdvisorFeaturedValuation> =
  Object.fromEntries(
    FEATURED_CEDEARS_RGG.map((item) => [item.tickerUsa.toUpperCase(), item])
  );
