import { NextResponse, type NextRequest } from "next/server";
import { fetchDolarApiRates } from "@/lib/finance/exchange-rate";
import {
  readCachedCedearRatios,
  syncOfficialCedearRatios,
} from "@/lib/investments/cedear-ratios-sync";
import { runOpportunityAlertsCheckForUser } from "@/lib/investments/opportunity-alerts";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { sendTelegramMessage } from "@/lib/telegram/api";
import { addMonthsToPeriod, getCurrentPeriod, getTodayIso } from "@/lib/utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (isSupabaseConfigured()) {
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({
      ok: true,
      mode: "demo-unconfigured",
      message: "Supabase Service Role no configurado aún; cron omitido sin errores.",
    });
  }

  const report = {
    exchangeRatesUpdated: 0,
    dueAlertsSent: 0,
    recurringCloned: 0,
    investmentAlertsSent: 0,
    cedearRatiosSynced: 0,
    cedearRatiosStatus: "skipped" as "skipped" | "synced" | "cached" | "error",
  };

  // 1. Todos los días: actualizar cotizaciones desde DolarApi (y mantener vivo Supabase Free)
  try {
    const liveRates = await fetchDolarApiRates();
    if (liveRates.length > 0) {
      const { error } = await admin
        .from("exchange_rates")
        .upsert(liveRates, { onConflict: "fecha,tipo" });
      if (!error) {
        report.exchangeRatesUpdated = liveRates.length;
      }
    }
  } catch (err) {
    console.error("Cron exchange-rates error:", err);
  }

  const now = new Date();
  const todayDay = now.getDate();
  const currentPeriod = getCurrentPeriod(now);

  // 2. Alertas de vencimiento de tarjetas (48hs antes)
  try {
    const { data: cards } = await admin
      .from("credit_cards")
      .select("id, nombre, workspace_id, owner_user_id, dia_vencimiento_habitual");

    if (cards && cards.length > 0) {
      const in2Days = new Date(now);
      in2Days.setDate(now.getDate() + 2);
      const targetDueDay = in2Days.getDate();

      const dueCards = cards.filter(
        (c) => c.dia_vencimiento_habitual === targetDueDay
      );

      for (const card of dueCards) {
        const { data: plans } = await admin
          .from("installment_plans")
          .select("id")
          .eq("card_id", card.id);

        if (!plans || plans.length === 0) continue;

        const { data: pendingInstallments } = await admin
          .from("installments")
          .select("monto_cuota")
          .in(
            "plan_id",
            plans.map((p) => p.id)
          )
          .eq("periodo_resumen", currentPeriod)
          .eq("estado", "PENDIENTE");

        if (!pendingInstallments || pendingInstallments.length === 0) continue;

        const totalDue = pendingInstallments.reduce(
          (acc, i) => acc + Number(i.monto_cuota),
          0
        );

        const { data: ws } = await admin
          .from("workspaces")
          .select("tipo, telegram_chat_id")
          .eq("id", card.workspace_id)
          .single();

        let targetChatId = ws?.telegram_chat_id;
        if (!targetChatId) {
          const { data: owner } = await admin
            .from("profiles")
            .select("telegram_chat_id")
            .eq("id", card.owner_user_id)
            .single();
          targetChatId = owner?.telegram_chat_id ?? null;
        }

        if (targetChatId) {
          await sendTelegramMessage({
            chatId: targetChatId,
            text: `⏰ *Recordatorio de Vencimiento (48hs)*\nTu tarjeta *${card.nombre}* vence el día *${card.dia_vencimiento_habitual}*.\nResumen ${currentPeriod}: *$${Math.round(totalDue).toLocaleString("es-AR")}* (${pendingInstallments.length} cuota/s pendiente/s).`,
          });
          report.dueAlertsSent += 1;
        }
      }
    }
  } catch (err) {
    console.error("Cron card due alerts error:", err);
  }

  // 3. Día 1 de cada mes: clonar gastos fijos del mes anterior en estado PENDIENTE
  if (todayDay === 1) {
    try {
      const prevPeriod = addMonthsToPeriod(currentPeriod, -1);
      const prevStart = `${prevPeriod}-01`;
      const currentStart = `${currentPeriod}-01`;
      const todayIso = getTodayIso(now);

      const { data: prevFixed } = await admin
        .from("transactions")
        .select("*")
        .eq("tipo", "EGRESO")
        .eq("es_fijo", true)
        .gte("fecha", prevStart)
        .lt("fecha", currentStart);

      if (prevFixed && prevFixed.length > 0) {
        const { data: existingCurrent } = await admin
          .from("transactions")
          .select("workspace_id, descripcion")
          .gte("fecha", currentStart);

        const existingKeys = new Set(
          (existingCurrent ?? []).map(
            (e) => `${e.workspace_id}::${e.descripcion.toLowerCase()}`
          )
        );

        const toInsert = prevFixed
          .filter(
            (tx) =>
              !existingKeys.has(
                `${tx.workspace_id}::${String(tx.descripcion).toLowerCase()}`
              )
          )
          .map((tx) => ({
            workspace_id: tx.workspace_id,
            created_by_user_id: tx.created_by_user_id,
            paid_by_user_id: tx.paid_by_user_id,
            tipo: "EGRESO",
            descripcion: tx.descripcion,
            monto: tx.monto,
            moneda: tx.moneda,
            fx_rate_snapshot: tx.fx_rate_snapshot,
            es_fijo: true,
            es_necesario: tx.es_necesario,
            category_id: tx.category_id,
            metodo_pago: tx.metodo_pago,
            fecha: todayIso,
            estado: "PENDIENTE",
            origen_fondos: tx.origen_fondos,
            modo_reintegro: tx.modo_reintegro,
            estado_reintegro:
              tx.origen_fondos === "BOLSILLO_PERSONAL" ? "PENDIENTE" : "NO_APLICA",
          }));

        if (toInsert.length > 0) {
          const { error } = await admin.from("transactions").insert(toInsert);
          if (!error) {
            report.recurringCloned = toInsert.length;
          }
        }
      }
    } catch (err) {
      console.error("Cron recurring clone error:", err);
    }
  }

  // 4. Alertas inteligentes de oportunidades de inversión (aislado para no afectar Finanzas)
  try {
    let invUsersQuery = await admin
      .from("inv_user_settings")
      .select("user_id, telegram_alerts_enabled");

    if (invUsersQuery.error) {
      // Si aún no se aplicó migración 0011, reintentar solo con user_id sin romper
      invUsersQuery = await admin
        .from("inv_user_settings")
        .select("user_id") as unknown as typeof invUsersQuery;
    }

    const userIds = Array.from(
      new Set(
        (invUsersQuery.data ?? [])
          .filter(
            (row: Record<string, unknown>) =>
              row.telegram_alerts_enabled !== false &&
              typeof row.user_id === "string"
          )
          .map((row: Record<string, unknown>) => String(row.user_id))
      )
    );

    for (const userId of userIds) {
      const checkRes = await runOpportunityAlertsCheckForUser({
        supabase: admin,
        userId,
      });
      if (checkRes.sentToTelegram) {
        report.investmentAlertsSent++;
      }
    }
  } catch (err) {
    console.error("Cron investment alerts error:", err);
  }

  // 5. Todos los lunes (o si el caché venció): sincronizar ratios oficiales de CEDEARs (BYMA + CVSA)
  try {
    const isMonday = now.getUTCDay() === 1;
    const cachedRatios = await readCachedCedearRatios(admin);
    if (isMonday || !cachedRatios.isFresh) {
      const syncRes = await syncOfficialCedearRatios({
        forceRefresh: isMonday,
        adminClient: admin,
      });
      if (syncRes.ok) {
        report.cedearRatiosSynced = syncRes.snapshot.totalTickers;
        report.cedearRatiosStatus = syncRes.fromCache ? "cached" : "synced";
      } else {
        report.cedearRatiosStatus = "error";
      }
    } else {
      report.cedearRatiosStatus = "cached";
    }
  } catch (err) {
    report.cedearRatiosStatus = "error";
    console.error("Cron cedear ratios sync error:", err);
  }

  return NextResponse.json({
    ok: true,
    date: getTodayIso(now),
    report,
  });
}
