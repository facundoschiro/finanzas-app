import {
  DEFAULT_FALLBACK_RATES,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { FEATURED_CEDEARS_BY_TICKER } from "@/lib/investments/destacados-data";
import { evaluateFeaturedValuationLive } from "@/lib/investments/destacados-engine";
import { fetchLiveTickerPrices } from "@/lib/investments/fundamentals-provider";
import { calculatePortfolioSummary } from "@/lib/investments/portfolio-engine";
import { loadInvestmentsDataForUser } from "@/lib/supabase/investments-loader";
import { sendTelegramMessage } from "@/lib/telegram/api";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  InvestmentAsset,
  InvestmentTransaction,
  LiveTickerPrice,
  PortfolioSummary,
  SavedValuation,
} from "@/types/investments";

export interface EvaluatedOpportunityAlert {
  alertKey: string;
  ticker: string;
  source: "DESTACADO" | "FAIR_VALUE";
  statusSnapshot: string;
  priceUsd: number;
  headline: string;
  detail: string;
  isActionable: boolean;
  changedSinceLast: boolean;
}

export interface OpportunityCheckReport {
  evaluatedCount: number;
  actionableCount: number;
  newTransitionsCount: number;
  sentToTelegram: boolean;
  telegramDisabledByUser?: boolean;
  skippedNoChatId?: boolean;
  alerts: EvaluatedOpportunityAlert[];
}

interface AlertStateRow {
  alert_key: string;
  status_snapshot: string;
  last_price_usd: number | null;
}

function round(n: number, d = 2): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}

/**
 * Función pura que evalúa watchlist de Destacados + Valuaciones Fair Value contra precios vivos
 * y compara contra el estado anterior (`inv_alert_state`) para emitir solo novedades accionables.
 */
export function evaluateOpportunityTransitions(params: {
  featuredWatchlist: string[];
  valuations: SavedValuation[];
  summary: PortfolioSummary;
  livePricesByTicker: Record<string, LiveTickerPrice>;
  previousStateByKey: Map<string, AlertStateRow>;
  cclRate: number;
}): EvaluatedOpportunityAlert[] {
  const out: EvaluatedOpportunityAlert[] = [];

  // 1. Destacados en watchlist personal
  const uniqueFeatured = Array.from(
    new Set(params.featuredWatchlist.map((t) => t.trim().toUpperCase()).filter(Boolean))
  );

  for (const ticker of uniqueFeatured) {
    const item = FEATURED_CEDEARS_BY_TICKER[ticker];
    if (!item) continue;
    const liveQuote = params.livePricesByTicker[item.tickerUsa.toUpperCase()] ?? null;
    const ev = evaluateFeaturedValuationLive({
      item,
      liveQuote,
      portfolioSummary: params.summary,
      cclRate: params.cclRate,
    });

    const isBuyZone = ev.entryStatus === "EN_ZONA_COMPRA";
    const isNear = ev.entryStatus === "INMINENTE";
    const statusSnapshot = isBuyZone
      ? `EN_ZONA_T${ev.activeTrancheNumber ?? 1}`
      : isNear
        ? "INMINENTE"
        : ev.entryStatus;

    const alertKey = `DESTACADO:${item.tickerUsa}`;
    const prev = params.previousStateByKey.get(alertKey);
    const changed = prev?.status_snapshot !== statusSnapshot;

    const ppcNote =
      ev.portfolioFit.inPortfolio && ev.portfolioFit.averagesDownPpc
        ? ` · Baja tu PPC (tenés ${ev.portfolioFit.currentWeightPct.toFixed(1)}% de cartera)`
        : "";
    const cedearNote = ev.cedearPriceArs
      ? ` (~$${Math.round(ev.cedearPriceArs).toLocaleString("es-AR")} ARS CEDEAR)`
      : "";

    out.push({
      alertKey,
      ticker: item.tickerUsa,
      source: "DESTACADO",
      statusSnapshot,
      priceUsd: round(ev.effectivePriceUsd, 2),
      headline: isBuyZone
        ? `${item.tickerUsa} en ZONA DE COMPRA (Tramo T${ev.activeTrancheNumber ?? 1})`
        : `${item.tickerUsa} (${ev.entryStatus})`,
      detail: `USD ${ev.effectivePriceUsd.toFixed(2)}${cedearNote} · MoS RGG ${ev.liveMoSRggPct.toFixed(1)}%${ppcNote}`,
      isActionable: isBuyZone,
      changedSinceLast: isBuyZone && changed,
    });
  }

  // 2. Valuaciones Fair Value (favoritas, en COMPRAR o en cartera)
  const portfolioUsaTickers = new Set(
    params.summary.positions
      .flatMap((p) => [p.asset.ticker, p.asset.ticker_usa])
      .filter(Boolean)
      .map((t) => String(t).toUpperCase())
  );

  for (const val of params.valuations) {
    if (val.estado_tesis === "DESCARTADA") continue;
    const ticker = val.ticker.toUpperCase();
    const inPortfolio = portfolioUsaTickers.has(ticker);
    if (!val.es_favorito && val.estado_tesis !== "COMPRAR" && !inPortfolio) {
      continue;
    }

    const live = params.livePricesByTicker[ticker];
    const priceUsd =
      live && live.price > 0 ? live.price : val.precio_actual_usd;
    if (!(priceUsd > 0) || !(val.fair_value_usd > 0)) continue;

    const liveMoSPct = ((val.fair_value_usd - priceUsd) / val.fair_value_usd) * 100;
    const targetMosPct =
      typeof val.inputs_json?.targetMarginOfSafetyPct === "number"
        ? val.inputs_json.targetMarginOfSafetyPct
        : 20;

    let statusSnapshot = "NEUTRAL";
    let isActionable = false;
    let headline = `${ticker} en radar`;

    if (liveMoSPct >= targetMosPct) {
      statusSnapshot = `FV_BUY_MOS_${Math.floor(liveMoSPct / 5) * 5}`;
      isActionable = true;
      headline = `${ticker} cruzó tu Margen de Seguridad (${liveMoSPct.toFixed(1)}%)`;
    } else if (inPortfolio && liveMoSPct <= -20) {
      statusSnapshot = "FV_OVERVALUED_EXIT";
      isActionable = true;
      headline = `${ticker} en zona de sobrevaloración (${liveMoSPct.toFixed(1)}% MoS)`;
    }

    const alertKey = `FAIR_VALUE:${ticker}`;
    const prev = params.previousStateByKey.get(alertKey);
    const changed = isActionable && prev?.status_snapshot !== statusSnapshot;

    out.push({
      alertKey,
      ticker,
      source: "FAIR_VALUE",
      statusSnapshot,
      priceUsd: round(priceUsd, 2),
      headline,
      detail: `Precio USD ${priceUsd.toFixed(2)} vs Fair Value USD ${val.fair_value_usd.toFixed(2)} (MoS ${liveMoSPct.toFixed(1)}%)`,
      isActionable,
      changedSinceLast: changed,
    });
  }

  return out;
}

function escapeMd(text: string): string {
  return text.replace(/([_*`\[])/g, "\\$1");
}

function formatTelegramAlertMessage(items: EvaluatedOpportunityAlert[]): string {
  const lines: string[] = [
    `📈 *Radar de Inversiones — Oportunidades detectadas*`,
    "",
  ];
  for (const item of items.slice(0, 12)) {
    lines.push(`• *${escapeMd(item.headline)}*`);
    lines.push(`  ${escapeMd(item.detail)}`);
  }
  lines.push("");
  lines.push(`_Revisá los detalles en /inversiones/destacados y /inversiones/fair-value._`);
  return lines.join("\n");
}

/**
 * Ejecuta el chequeo completo de alertas de inversión para un usuario autenticado o desde el cron.
 */
export async function runOpportunityAlertsCheckForUser(params: {
  supabase: SupabaseClient;
  userId: string;
  preferredChatId?: string | null;
  forceResendActionable?: boolean;
}): Promise<OpportunityCheckReport> {
  const [hydrated, prevStateRes] = await Promise.all([
    loadInvestmentsDataForUser(params.supabase, params.userId, {
      skipQuoteResolution: true,
    }),
    params.supabase
      .from("inv_alert_state")
      .select("alert_key, status_snapshot, last_price_usd")
      .eq("user_id", params.userId),
  ]);

  const latestRatesMap =
    hydrated.exchangeRates.length > 0
      ? getLatestRatesMap(hydrated.exchangeRates)
      : DEFAULT_FALLBACK_RATES;

  if (hydrated.settings.telegram_alerts_enabled === false) {
    return {
      evaluatedCount: 0,
      actionableCount: 0,
      newTransitionsCount: 0,
      sentToTelegram: false,
      telegramDisabledByUser: true,
      alerts: [],
    };
  }

  const featuredWatchlist = hydrated.settings.featured_watchlist ?? [];
  const valTickers = hydrated.valuations
    .filter((v: SavedValuation) => v.estado_tesis !== "DESCARTADA")
    .map((v: SavedValuation) => v.ticker.toUpperCase());

  const tickersToFetch = Array.from(
    new Set([
      ...featuredWatchlist.map((t: string) => FEATURED_CEDEARS_BY_TICKER[t]?.tickerUsa ?? t),
      ...valTickers,
    ])
  ).slice(0, 50);

  if (tickersToFetch.length === 0) {
    return {
      evaluatedCount: 0,
      actionableCount: 0,
      newTransitionsCount: 0,
      sentToTelegram: false,
      alerts: [],
    };
  }

  const livePricesByTicker = await fetchLiveTickerPrices({
    tickers: tickersToFetch,
    forceRefresh: true,
  });

  const summary = calculatePortfolioSummary({
    assets: hydrated.assets as InvestmentAsset[],
    transactions: hydrated.transactions as InvestmentTransaction[],
    quotesByAssetId: hydrated.initialQuotes,
    ratesMap: latestRatesMap,
    referenceDollar: hydrated.settings.dolar_referencia,
  });

  const previousStateByKey = new Map<string, AlertStateRow>();
  if (!prevStateRes.error && Array.isArray(prevStateRes.data)) {
    for (const r of prevStateRes.data) {
      previousStateByKey.set(String(r.alert_key), {
        alert_key: String(r.alert_key),
        status_snapshot: String(r.status_snapshot),
        last_price_usd:
          r.last_price_usd !== null && r.last_price_usd !== undefined
            ? Number(r.last_price_usd)
            : null,
      });
    }
  }

  const evaluated = evaluateOpportunityTransitions({
    featuredWatchlist,
    valuations: hydrated.valuations,
    summary,
    livePricesByTicker,
    previousStateByKey,
    cclRate: latestRatesMap.CCL,
  });

  const toNotify = params.forceResendActionable
    ? evaluated.filter((a) => a.isActionable)
    : evaluated.filter((a) => a.changedSinceLast);

  // Buscar telegram_chat_id del usuario (perfil o workspace activo)
  let chatId = params.preferredChatId ?? null;
  if (!chatId) {
    const { data: profile } = await params.supabase
      .from("profiles")
      .select("telegram_chat_id")
      .eq("id", params.userId)
      .maybeSingle();
    chatId = profile?.telegram_chat_id ? String(profile.telegram_chat_id) : null;
  }

  if (!chatId) {
    const { data: ws } = await params.supabase
      .from("workspaces")
      .select("telegram_chat_id")
      .or(`owner_id.eq.${params.userId},partner_id.eq.${params.userId}`)
      .not("telegram_chat_id", "is", null)
      .limit(1)
      .maybeSingle();
    chatId = ws?.telegram_chat_id ? String(ws.telegram_chat_id) : null;
  }

  let sentToTelegram = false;
  if (toNotify.length > 0 && chatId) {
    const res = await sendTelegramMessage({
      chatId,
      text: formatTelegramAlertMessage(toNotify),
    });
    sentToTelegram = Boolean(res);
  }

  // Persistir estado actualizado cuando exista la tabla inv_alert_state
  if (!prevStateRes.error && evaluated.length > 0) {
    const upsertRows = evaluated
      .filter((a) => a.isActionable || previousStateByKey.has(a.alertKey))
      .map((a) => ({
        user_id: params.userId,
        alert_key: a.alertKey,
        status_snapshot: a.statusSnapshot,
        last_price_usd: a.priceUsd,
        notified_at: new Date().toISOString(),
      }));
    if (upsertRows.length > 0) {
      await params.supabase
        .from("inv_alert_state")
        .upsert(upsertRows, { onConflict: "user_id,alert_key" });
    }
  }

  return {
    evaluatedCount: evaluated.length,
    actionableCount: evaluated.filter((a) => a.isActionable).length,
    newTransitionsCount: toNotify.length,
    sentToTelegram,
    skippedNoChatId: toNotify.length > 0 && !chatId,
    alerts: evaluated,
  };
}
