import { NextResponse, type NextRequest } from "next/server";
import {
  buildCashReconciliationAdjustment,
  calculateCashWalletBalance,
  calculateUnifiedBudget,
} from "@/lib/finance/budget";
import { getLatestExchangeRate } from "@/lib/finance/exchange-rate";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  answerTelegramCallback,
  downloadTelegramFileBase64,
  editTelegramMessageText,
  sendTelegramMessage,
} from "@/lib/telegram/api";
import {
  parseTelegramMessageText,
  parseWithGeminiMultimodal,
} from "@/lib/telegram/parser";
import { formatMoney, getCurrentPeriod, getTodayIso } from "@/lib/utils";
import type {
  CreditCard,
  ExchangeRate,
  Installment,
  InstallmentPlan,
  KeywordRule,
  Transaction,
  Workspace,
} from "@/types/finance";

interface TelegramUpdate {
  message?: {
    message_id: number;
    from?: { id: number; first_name?: string };
    chat: { id: number; type: "private" | "group" | "supergroup" | "channel" };
    text?: string;
    caption?: string;
    voice?: { file_id: string; mime_type?: string };
    photo?: Array<{ file_id: string }>;
    document?: { file_id: string; mime_type?: string; file_name?: string };
  };
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
    message?: {
      message_id: number;
      chat: { id: number };
      text?: string;
    };
  };
}

export async function POST(request: NextRequest) {
  const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const incomingSecret = request.headers.get("x-telegram-bot-api-secret-token");
  if (isSupabaseConfigured()) {
    if (!expectedSecret || incomingSecret !== expectedSecret) {
      return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
    }
  } else if (expectedSecret && incomingSecret !== expectedSecret) {
    return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({
      ok: true,
      message: "Supabase Service Role no configurado; webhook en modo pasivo.",
    });
  }

  const update = (await request.json()) as TelegramUpdate;

  // =========================================================================
  // 1. MANEJO DE INLINE KEYBOARD CALLBACKS
  // =========================================================================
  if (update.callback_query) {
    const cq = update.callback_query;
    const data = cq.data ?? "";
    const [action, txId] = data.split(":");
    const chatId = cq.message?.chat.id;
    const messageId = cq.message?.message_id;

    if (!txId || !chatId || !messageId) {
      await answerTelegramCallback({ callbackQueryId: cq.id, text: "Acción inválida" });
      return NextResponse.json({ ok: true });
    }

    if (action === "toggle_evitable") {
      const { data: tx } = await admin
        .from("transactions")
        .select("id, descripcion, monto, moneda, es_necesario")
        .eq("id", txId)
        .single();

      if (tx) {
        const nextNecesario = !tx.es_necesario;
        await admin
          .from("transactions")
          .update({ es_necesario: nextNecesario })
          .eq("id", txId);

        const label = nextNecesario ? "Necesario" : "Evitable";
        await answerTelegramCallback({
          callbackQueryId: cq.id,
          text: `Cambiado a ${label}`,
        });
        await editTelegramMessageText({
          chatId,
          messageId,
          text: `✅ *Actualizado (${label})*\n${tx.descripcion}: *${formatMoney(Number(tx.monto), tx.moneda)}*`,
          inlineKeyboard: [
            [
              {
                text: nextNecesario ? "🔄 Cambiar a Evitable" : "🔄 Cambiar a Necesario",
                callback_data: `toggle_evitable:${txId}`,
              },
              { text: "🗑️ Deshacer", callback_data: `delete_tx:${txId}` },
            ],
          ],
        });
      }
    } else if (action === "set_card") {
      await admin
        .from("transactions")
        .update({ metodo_pago: "CREDITO" })
        .eq("id", txId);

      await answerTelegramCallback({
        callbackQueryId: cq.id,
        text: "Marcado como Tarjeta de Crédito",
      });
    } else if (action === "delete_tx") {
      await admin.from("transactions").delete().eq("id", txId);
      await admin.from("transactions").delete().eq("linked_transaction_id", txId);

      await answerTelegramCallback({
        callbackQueryId: cq.id,
        text: "Movimiento eliminado",
      });
      await editTelegramMessageText({
        chatId,
        messageId,
        text: "🗑️ *Movimiento deshecho y eliminado.*",
      });
    }

    return NextResponse.json({ ok: true });
  }

  // =========================================================================
  // 2. MENSAJES ENTRANTES (TEXTO, COMANDOS O MULTIMEDIA)
  // =========================================================================
  const msg = update.message;
  if (!msg) {
    return NextResponse.json({ ok: true });
  }

  const chatIdStr = String(msg.chat.id);
  const fromIdStr = String(msg.from?.id ?? msg.chat.id);
  const isGroup = msg.chat.type === "group" || msg.chat.type === "supergroup";
  const incomingText = (msg.text ?? msg.caption ?? "").trim();

  // Resolver remitente en profiles
  const { data: senderProfile } = await admin
    .from("profiles")
    .select("id, nombre, telegram_chat_id")
    .eq("telegram_chat_id", fromIdStr)
    .maybeSingle();

  // Comando especial /vincular en grupos
  if (isGroup && incomingText.toLowerCase().startsWith("/vincular")) {
    const code = incomingText.split(/\s+/)[1]?.trim().toUpperCase();
    if (!code) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        text: "Usá `/vincular CODIGO_INVITACION` para asociar este grupo al Fondo Común.",
      });
      return NextResponse.json({ ok: true });
    }

    const { data: targetWs } = await admin
      .from("workspaces")
      .select("id, nombre")
      .eq("tipo", "SHARED")
      .eq("invite_code", code)
      .maybeSingle();

    if (!targetWs) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        text: "❌ Código de invitación no encontrado o no corresponde a un espacio compartido.",
      });
      return NextResponse.json({ ok: true });
    }

    await admin
      .from("workspaces")
      .update({ telegram_chat_id: chatIdStr })
      .eq("id", targetWs.id);

    await sendTelegramMessage({
      chatId: chatIdStr,
      text: `🔗 *¡Grupo vinculado!*\nTodos los gastos enviados acá irán directo a *${targetWs.nombre}*.`,
    });
    return NextResponse.json({ ok: true });
  }

  if (!senderProfile) {
    await sendTelegramMessage({
      chatId: chatIdStr,
      text: `👋 Tu ID de Telegram es \`${fromIdStr}\`.\nPegalo en *Configuración -> Perfil* dentro de la app para empezar a registrar movimientos desde acá.`,
    });
    return NextResponse.json({ ok: true });
  }

  // Enrutamiento de Workspace: chat privado -> PERSONAL, grupo -> SHARED
  let workspace: Workspace | null = null;
  if (isGroup) {
    const { data: sharedWs } = await admin
      .from("workspaces")
      .select("*")
      .eq("telegram_chat_id", chatIdStr)
      .eq("tipo", "SHARED")
      .maybeSingle();
    workspace = (sharedWs as Workspace | null) ?? null;
  } else {
    const { data: memberships } = await admin
      .from("workspace_members")
      .select("workspace_id, workspaces(*)")
      .eq("user_id", senderProfile.id);

    const personalEntry = memberships?.find((m) => {
      const ws = Array.isArray(m.workspaces) ? m.workspaces[0] : m.workspaces;
      return (ws as Workspace | undefined)?.tipo === "PERSONAL";
    });
    if (personalEntry) {
      const ws = Array.isArray(personalEntry.workspaces)
        ? personalEntry.workspaces[0]
        : personalEntry.workspaces;
      workspace = (ws as Workspace) ?? null;
    }
  }

  if (!workspace) {
    await sendTelegramMessage({
      chatId: chatIdStr,
      text: isGroup
        ? "Este grupo todavía no está vinculado a un espacio compartido. Usá `/vincular CODIGO`."
        : "No encontré tu espacio personal. Ingresá primero a la app web para completar tu perfil.",
    });
    return NextResponse.json({ ok: true });
  }

  const { data: rulesData } = await admin
    .from("keyword_rules")
    .select("*")
    .eq("workspace_id", workspace.id);
  const rules = (rulesData ?? []) as KeywordRule[];

  // Intentar parseo multimodal con Gemini si hay audio/foto/PDF
  let intent = null;
  const mediaFileId =
    msg.voice?.file_id ??
    msg.photo?.[msg.photo.length - 1]?.file_id ??
    msg.document?.file_id;
  const mediaMime =
    msg.voice?.mime_type ??
    (msg.photo ? "image/jpeg" : msg.document?.mime_type);

  if (mediaFileId && mediaMime && process.env.GEMINI_API_KEY) {
    const downloaded = await downloadTelegramFileBase64(mediaFileId);
    if (downloaded) {
      intent = await parseWithGeminiMultimodal({
        textPrompt: incomingText,
        mediaBase64: downloaded.base64,
        mimeType: mediaMime,
        workspaceId: workspace.id,
        rules,
      });
    }
  }

  if (!intent) {
    intent = parseTelegramMessageText({
      text: incomingText,
      workspaceId: workspace.id,
      rules,
    });
  }

  if (intent.kind === "COMMAND_HELP") {
    await sendTelegramMessage({
      chatId: chatIdStr,
      text: `🤖 *Comandos rápidos:*\n• \`15000 carniceria\` — Registra un egreso\n• \`8500 cafe variable evitable\` — Clasificación explícita\n• \`usd 200 ahorro\` — Separa ahorro/inversión\n• \`+ 2500000 sueldo\` — Registra un ingreso\n• \`/aporte 150000\` — Aporta al Fondo Común (personal → casa)\n• \`/arqueo 12500\` — Ajusta tu billetera de efectivo\n• O mandame un *audio*, *foto de ticket* o *comprobante de Mercado Pago*!`,
    });
    return NextResponse.json({ ok: true });
  }

  if (intent.kind === "UNKNOWN") {
    await sendTelegramMessage({
      chatId: chatIdStr,
      text: `🤔 ${intent.reason}`,
    });
    return NextResponse.json({ ok: true });
  }

  const today = getTodayIso();
  const currentPeriod = getCurrentPeriod();
  const { data: ratesData } = await admin
    .from("exchange_rates")
    .select("*")
    .order("fecha", { ascending: false })
    .limit(30);
  const fxRate = getLatestExchangeRate(
    (ratesData ?? []) as ExchangeRate[],
    workspace.tipo_dolar_referencia,
    today
  );

  // =========================================================================
  // COMANDO /aporte
  // =========================================================================
  if (intent.kind === "COMMAND_APORTE") {
    const { data: memberships } = await admin
      .from("workspace_members")
      .select("workspace_id, workspaces(*)")
      .eq("user_id", senderProfile.id);

    const personalWs = memberships
      ?.map((m) => (Array.isArray(m.workspaces) ? m.workspaces[0] : m.workspaces) as Workspace)
      .find((w) => w?.tipo === "PERSONAL");
    const sharedWs = memberships
      ?.map((m) => (Array.isArray(m.workspaces) ? m.workspaces[0] : m.workspaces) as Workspace)
      .find((w) => w?.tipo === "SHARED");

    if (!personalWs || !sharedWs) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        text: "Necesitás tener un espacio Personal y un espacio Compartido para registrar aportes.",
      });
      return NextResponse.json({ ok: true });
    }

    const { data: personalTx } = await admin
      .from("transactions")
      .insert({
        workspace_id: personalWs.id,
        created_by_user_id: senderProfile.id,
        paid_by_user_id: senderProfile.id,
        tipo: "EGRESO",
        descripcion: `${intent.descripcion} (${sharedWs.nombre})`,
        monto: intent.monto,
        moneda: intent.moneda,
        fx_rate_snapshot: fxRate,
        es_fijo: true,
        es_necesario: true,
        metodo_pago: "TRANSFERENCIA",
        fecha: today,
        estado: "CONFIRMADO",
        origen_fondos: null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      })
      .select()
      .single();

    const { data: sharedTx } = await admin
      .from("transactions")
      .insert({
        workspace_id: sharedWs.id,
        created_by_user_id: senderProfile.id,
        paid_by_user_id: senderProfile.id,
        tipo: "INGRESO",
        descripcion: `Aporte de ${senderProfile.nombre}`,
        monto: intent.monto,
        moneda: intent.moneda,
        fx_rate_snapshot: fxRate,
        es_fijo: true,
        es_necesario: true,
        metodo_pago: "TRANSFERENCIA",
        fecha: today,
        estado: "CONFIRMADO",
        origen_fondos: "POZO_COMUN",
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
        linked_transaction_id: personalTx?.id ?? null,
      })
      .select()
      .single();

    if (personalTx && sharedTx) {
      await admin
        .from("transactions")
        .update({ linked_transaction_id: sharedTx.id })
        .eq("id", personalTx.id);
    }

    await sendTelegramMessage({
      chatId: chatIdStr,
      text: `🏠 *Aporte al Fondo Común registrado*\nMonto: *${formatMoney(intent.monto, intent.moneda)}*\nSe descontó de *${personalWs.nombre}* y se sumó al pozo de *${sharedWs.nombre}*.`,
    });
    return NextResponse.json({ ok: true });
  }

  // =========================================================================
  // COMANDO /arqueo
  // =========================================================================
  if (intent.kind === "COMMAND_ARQUEO") {
    const { data: wsTxs } = await admin
      .from("transactions")
      .select("*")
      .eq("workspace_id", workspace.id);
    const cashWallet = calculateCashWalletBalance(
      (wsTxs ?? []) as Transaction[],
      workspace.id
    );
    const adjustment = buildCashReconciliationAdjustment({
      theoreticalArs: cashWallet.saldoTeoricoArs,
      actualPhysicalArs: intent.montoReal,
    });

    if (!adjustment.needsAdjustment) {
      await sendTelegramMessage({
        chatId: chatIdStr,
        text: `💵 Tu billetera de efectivo ya está cuadrada en *${formatMoney(intent.montoReal, "ARS")}*.`,
      });
      return NextResponse.json({ ok: true });
    }

    const { data: adjTx } = await admin
      .from("transactions")
      .insert({
        workspace_id: workspace.id,
        created_by_user_id: senderProfile.id,
        paid_by_user_id: senderProfile.id,
        tipo: adjustment.tipo,
        descripcion: adjustment.descripcion,
        monto: adjustment.monto,
        moneda: "ARS",
        fx_rate_snapshot: fxRate,
        es_fijo: false,
        es_necesario: false,
        metodo_pago: "EFECTIVO",
        fecha: today,
        estado: "CONFIRMADO",
        origen_fondos: isGroup ? "BOLSILLO_PERSONAL" : null,
        modo_reintegro: "NO_APLICA",
        estado_reintegro: "NO_APLICA",
      })
      .select("id")
      .single();

    await sendTelegramMessage({
      chatId: chatIdStr,
      text: `💵 *Arqueo de Efectivo aplicado*\nTeórico: ${formatMoney(cashWallet.saldoTeoricoArs, "ARS")} → Físico: *${formatMoney(intent.montoReal, "ARS")}*\nSe registró ajuste (${adjustment.tipo}): *${formatMoney(adjustment.monto, "ARS")}*`,
      inlineKeyboard: adjTx
        ? [[{ text: "🗑️ Deshacer", callback_data: `delete_tx:${adjTx.id}` }]]
        : undefined,
    });
    return NextResponse.json({ ok: true });
  }

  // =========================================================================
  // TRANSACCIÓN ESTÁNDAR (TEXTO O GEMINI MULTIMODAL)
  // =========================================================================
  if (intent.kind !== "TRANSACTION") {
    return NextResponse.json({ ok: true });
  }

  const isShared = workspace.tipo === "SHARED";
  const { data: createdTx, error: insertError } = await admin
    .from("transactions")
    .insert({
      workspace_id: workspace.id,
      created_by_user_id: senderProfile.id,
      paid_by_user_id: senderProfile.id,
      tipo: intent.tipo,
      descripcion: intent.descripcion,
      monto: intent.monto,
      moneda: intent.moneda,
      fx_rate_snapshot: fxRate,
      es_fijo: intent.es_fijo,
      es_necesario: intent.es_necesario,
      category_id: intent.category_id,
      metodo_pago: intent.metodo_pago,
      fecha: today,
      estado: "CONFIRMADO",
      origen_fondos: isShared && intent.tipo === "EGRESO" ? "BOLSILLO_PERSONAL" : null,
      modo_reintegro: isShared && intent.tipo === "EGRESO" ? "DESDE_POZO" : "NO_APLICA",
      estado_reintegro: isShared && intent.tipo === "EGRESO" ? "PENDIENTE" : "NO_APLICA",
    })
    .select("id")
    .single();

  if (insertError || !createdTx) {
    await sendTelegramMessage({
      chatId: chatIdStr,
      text: "❌ No se pudo guardar el movimiento en Supabase.",
    });
    return NextResponse.json({ ok: false }, { status: 500 });
  }

  // Calcular saldo restante del mes + alerta en tiempo real del 80% en evitables
  const [{ data: monthTxs }, { data: plansData }, { data: instData }, { data: cardsData }] =
    await Promise.all([
      admin.from("transactions").select("*").eq("workspace_id", workspace.id),
      admin.from("installment_plans").select("*").eq("workspace_id", workspace.id),
      admin.from("installments").select("*").eq("periodo_resumen", currentPeriod),
      admin.from("credit_cards").select("*").eq("workspace_id", workspace.id),
    ]);

  const budget = calculateUnifiedBudget({
    workspace,
    transactions: (monthTxs ?? []) as Transaction[],
    plans: (plansData ?? []) as InstallmentPlan[],
    installments: (instData ?? []) as Installment[],
    cards: (cardsData ?? []) as CreditCard[],
    period: currentPeriod,
    displayCurrency: workspace.moneda_principal,
    currentFxRate: fxRate,
  });

  const cuadranteLabel =
    intent.tipo === "INGRESO"
      ? "Ingreso"
      : intent.tipo === "AHORRO"
        ? "Ahorro / Inversión"
        : `${intent.es_fijo ? "Fijo" : "Variable"} · ${intent.es_necesario ? "Necesario" : "Evitable"}`;

  let replyText = `✅ *Cargado en ${workspace.nombre}*${intent.usedAi ? " ✨(IA)" : ""}\n• ${intent.descripcion}: *${formatMoney(intent.monto, intent.moneda)}*\n• Clasificación: ${cuadranteLabel}\n• Disponible del mes: *${formatMoney(budget.saldoDisponibleParaGastar, workspace.moneda_principal)}*`;

  if (intent.tipo === "EGRESO" && !intent.es_necesario && budget.alertaEvitables80) {
    const pctUsed =
      budget.evitablesTope > 0
        ? Math.round((budget.evitablesGastado / budget.evitablesTope) * 100)
        : 100;
    replyText += `\n\n⚠️ *Alerta:* Ya consumiste el *${pctUsed}%* de tu tope mensual de gastos evitables.`;
  }

  await sendTelegramMessage({
    chatId: chatIdStr,
    text: replyText,
    inlineKeyboard:
      intent.tipo === "EGRESO"
        ? [
            [
              {
                text: intent.es_necesario
                  ? "🔄 Cambiar a Evitable"
                  : "🔄 Cambiar a Necesario",
                callback_data: `toggle_evitable:${createdTx.id}`,
              },
              {
                text: "💳 Fue con Tarjeta",
                callback_data: `set_card:${createdTx.id}`,
              },
            ],
            [{ text: "🗑️ Deshacer", callback_data: `delete_tx:${createdTx.id}` }],
          ]
        : [[{ text: "🗑️ Deshacer", callback_data: `delete_tx:${createdTx.id}` }]],
  });

  return NextResponse.json({ ok: true });
}
