import { NextResponse } from "next/server";
import {
  DEFAULT_FALLBACK_RATES,
  fetchDolarApiRates,
  getLatestRatesMap,
} from "@/lib/finance/exchange-rate";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";

export async function GET() {
  try {
    const liveRates = await fetchDolarApiRates();

    const admin = createAdminClient();
    if (admin && liveRates.length > 0) {
      await admin
        .from("exchange_rates")
        .upsert(liveRates, { onConflict: "fecha,tipo" });
    } else if (liveRates.length > 0) {
      try {
        const sb = await createServerSupabaseClient();
        const {
          data: { user },
        } = (await sb?.auth.getUser()) ?? { data: { user: null } };
        if (sb && user) {
          await sb.rpc("upsert_daily_exchange_rates", {
            p_rates: liveRates,
          });
        }
      } catch {
        // Ignorar errores de persistencia si la sesión no tiene 2FA aún o está en demo
      }
    }

    const ratesMap =
      liveRates.length > 0
        ? getLatestRatesMap(liveRates, getTodayIso())
        : DEFAULT_FALLBACK_RATES;

    return NextResponse.json({
      ok: true,
      source: liveRates.length > 0 ? "dolarapi" : "fallback",
      fecha: getTodayIso(),
      rates: ratesMap,
      items: liveRates,
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      source: "fallback",
      fecha: getTodayIso(),
      rates: DEFAULT_FALLBACK_RATES,
      error: error instanceof Error ? error.message : "Error consultando DolarApi",
    });
  }
}
