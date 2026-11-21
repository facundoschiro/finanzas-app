import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import { applyKeywordRules } from "@/lib/finance/budget";
import type {
  Currency,
  KeywordRule,
  PaymentMethod,
  TransactionType,
} from "@/types/finance";

export type TelegramParsedIntent =
  | {
      kind: "COMMAND_VINCULAR";
      inviteCode: string;
    }
  | {
      kind: "COMMAND_APORTE";
      monto: number;
      moneda: Currency;
      descripcion: string;
    }
  | {
      kind: "COMMAND_ARQUEO";
      montoReal: number;
    }
  | {
      kind: "COMMAND_HELP";
    }
  | {
      kind: "TRANSACTION";
      tipo: TransactionType;
      monto: number;
      moneda: Currency;
      descripcion: string;
      es_fijo: boolean;
      es_necesario: boolean;
      metodo_pago: PaymentMethod;
      category_id: string | null;
      cantidad_cuotas?: number;
      usedAi?: boolean;
    }
  | {
      kind: "UNKNOWN";
      reason: string;
    };

function parseFlexibleNumber(raw: string): number {
  const cleaned = raw.replace(/\$/g, "").trim();
  // Maneja formatos argentinos tipo "15.000", "15.000,50", "15000.50", "15k", "15lucas"
  const kMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)\s*(k|mil|lucas?)$/i);
  if (kMatch) {
    const base = Number(kMatch[1].replace(",", "."));
    return Number.isFinite(base) ? base * 1000 : NaN;
  }

  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, "").replace(",", "."));
  }

  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(",", "."));
  }

  return Number(cleaned.replace(/,/g, ""));
}

export function parseTelegramMessageText(params: {
  text: string;
  workspaceId: string;
  rules: KeywordRule[];
}): TelegramParsedIntent {
  const raw = params.text.trim();
  if (!raw) {
    return { kind: "UNKNOWN", reason: "Mensaje vacío" };
  }

  if (raw.startsWith("/start") || raw.startsWith("/ayuda") || raw.startsWith("/help")) {
    return { kind: "COMMAND_HELP" };
  }

  const vincularMatch = raw.match(/^\/vincular(?:@\w+)?\s+([a-zA-Z0-9_-]+)$/i);
  if (vincularMatch) {
    return { kind: "COMMAND_VINCULAR", inviteCode: vincularMatch[1].toUpperCase() };
  }

  const aporteMatch = raw.match(/^\/aporte(?:@\w+)?\s+(usd\s+)?([\d.,]+(?:\s*(?:k|mil|lucas?))?)(?:\s+(.+))?$/i);
  if (aporteMatch) {
    const moneda: Currency = aporteMatch[1] ? "USD" : "ARS";
    const monto = parseFlexibleNumber(aporteMatch[2]);
    if (Number.isFinite(monto) && monto > 0) {
      return {
        kind: "COMMAND_APORTE",
        monto,
        moneda,
        descripcion: aporteMatch[3]?.trim() || "Aporte al Fondo Común",
      };
    }
  }

  const arqueoMatch = raw.match(/^\/arqueo(?:@\w+)?\s+([\d.,]+(?:\s*(?:k|mil|lucas?))?)$/i);
  if (arqueoMatch) {
    const montoReal = parseFlexibleNumber(arqueoMatch[1]);
    if (Number.isFinite(montoReal) && montoReal >= 0) {
      return { kind: "COMMAND_ARQUEO", montoReal };
    }
  }

  // Parseo flexible de transacciones:
  // Ejemplos:
  // "15000 carniceria"
  // "8500 cafe variable evitable"
  // "usd 200 ahorro"
  // "+ 2500000 sueldo"
  // "240000 zapatillas 3 cuotas"
  let remaining = raw;
  let tipo: TransactionType = "EGRESO";
  let moneda: Currency = "ARS";
  let explicitFijo: boolean | undefined;
  let explicitNecesario: boolean | undefined;
  let metodo_pago: PaymentMethod = "TRANSFERENCIA";
  let cantidad_cuotas: number | undefined;

  if (remaining.startsWith("+")) {
    tipo = "INGRESO";
    remaining = remaining.slice(1).trim();
  }

  if (/\b(ahorro|ahorre|inverti|inversion|cedear|plazo fijo)\b/i.test(remaining)) {
    tipo = "AHORRO";
  } else if (/\b(sueldo|ingreso|cobre|cobro|honorarios)\b/i.test(remaining)) {
    tipo = "INGRESO";
  }

  if (/\b(usd|u\$s|dolar|dolares)\b/i.test(remaining)) {
    moneda = "USD";
    remaining = remaining.replace(/\b(usd|u\$s|dolar|dolares)\b/gi, "").trim();
  }

  const cuotasMatch = remaining.match(/\b(\d{1,2})\s*cuotas?\b/i);
  if (cuotasMatch) {
    cantidad_cuotas = Math.min(36, Math.max(1, Number(cuotasMatch[1])));
    metodo_pago = "CREDITO";
    remaining = remaining.replace(cuotasMatch[0], "").trim();
  }

  if (/\b(efectivo|cash|billete)\b/i.test(remaining)) {
    metodo_pago = "EFECTIVO";
    remaining = remaining.replace(/\b(efectivo|cash|billete)\b/gi, "").trim();
  } else if (/\b(mp|mercadopago|mercado pago)\b/i.test(remaining)) {
    metodo_pago = "MERCADO_PAGO";
  } else if (/\b(debito)\b/i.test(remaining)) {
    metodo_pago = "DEBITO";
  } else if (/\b(tarjeta|credito)\b/i.test(remaining)) {
    metodo_pago = "CREDITO";
  }

  if (/\bfijo\b/i.test(remaining)) {
    explicitFijo = true;
    remaining = remaining.replace(/\bfijo\b/gi, "").trim();
  } else if (/\bvariable\b/i.test(remaining)) {
    explicitFijo = false;
    remaining = remaining.replace(/\bvariable\b/gi, "").trim();
  }

  if (/\bevitable\b/i.test(remaining)) {
    explicitNecesario = false;
    remaining = remaining.replace(/\bevitable\b/gi, "").trim();
  } else if (/\bnecesario\b/i.test(remaining)) {
    explicitNecesario = true;
    remaining = remaining.replace(/\bnecesario\b/gi, "").trim();
  }

  // Buscar el número principal en el texto
  const numberMatch = remaining.match(/(?:^|\s)\$?(\d+(?:[.,]\d+)*(?:\s*(?:k|mil|lucas?))?)(?=\s|$)/i);
  if (!numberMatch) {
    return {
      kind: "UNKNOWN",
      reason:
        "No encontré el monto. Probá con formato: `15000 carniceria`, `+ 2500000 sueldo`, `usd 200 ahorro`, `/aporte 100000` o `/arqueo 12500`.",
    };
  }

  const monto = parseFlexibleNumber(numberMatch[1]);
  if (!Number.isFinite(monto) || monto <= 0) {
    return { kind: "UNKNOWN", reason: "El monto debe ser mayor a 0." };
  }

  const descripcion = remaining
    .replace(numberMatch[0], " ")
    .replace(/\s+/g, " ")
    .trim() || (tipo === "INGRESO" ? "Ingreso" : tipo === "AHORRO" ? "Ahorro" : "Gasto rápido");

  const ruleMatch = applyKeywordRules(descripcion, params.rules, params.workspaceId);

  return {
    kind: "TRANSACTION",
    tipo,
    monto,
    moneda,
    descripcion: descripcion.charAt(0).toUpperCase() + descripcion.slice(1),
    es_fijo: explicitFijo ?? ruleMatch?.es_fijo ?? (tipo !== "EGRESO"),
    es_necesario: explicitNecesario ?? ruleMatch?.es_necesario ?? true,
    metodo_pago,
    category_id: ruleMatch?.category_id ?? null,
    cantidad_cuotas,
    usedAi: false,
  };
}

const geminiOutputSchema = z.object({
  tipo: z.enum(["INGRESO", "EGRESO", "AHORRO"]).default("EGRESO"),
  monto: z.number().positive(),
  moneda: z.enum(["ARS", "USD"]).default("ARS"),
  descripcion: z.string().min(1),
  es_fijo: z.boolean().default(false),
  es_necesario: z.boolean().default(true),
  metodo_pago: z
    .enum(["EFECTIVO", "DEBITO", "TRANSFERENCIA", "MERCADO_PAGO", "CREDITO", "OTRO"])
    .default("TRANSFERENCIA"),
  cantidad_cuotas: z.number().int().min(1).max(36).optional(),
});

export async function parseWithGeminiMultimodal(params: {
  textPrompt?: string;
  mediaBase64?: string;
  mimeType?: string;
  workspaceId: string;
  rules: KeywordRule[];
}): Promise<TelegramParsedIntent | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [
      {
        text: `Sos un extractor financiero para Argentina. Analizá el mensaje, audio, ticket o comprobante de pago (Mercado Pago / Banco) y devolvé ÚNICAMENTE un JSON válido sin markdown con esta forma:
{
  "tipo": "INGRESO" | "EGRESO" | "AHORRO",
  "monto": number,
  "moneda": "ARS" | "USD",
  "descripcion": "nombre corto del comercio o concepto",
  "es_fijo": boolean,
  "es_necesario": boolean,
  "metodo_pago": "EFECTIVO" | "DEBITO" | "TRANSFERENCIA" | "MERCADO_PAGO" | "CREDITO" | "OTRO",
  "cantidad_cuotas": number (opcional, solo si menciona cuotas con tarjeta)
}
Texto adicional del usuario: ${params.textPrompt ?? "(sin texto)"}`,
      },
    ];

    if (params.mediaBase64 && params.mimeType) {
      parts.push({
        inlineData: {
          data: params.mediaBase64,
          mimeType: params.mimeType,
        },
      });
    }

    const result = await model.generateContent(parts);
    const rawText = result.response.text().trim();
    const jsonText = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = geminiOutputSchema.parse(JSON.parse(jsonText));

    const ruleMatch = applyKeywordRules(
      parsed.descripcion,
      params.rules,
      params.workspaceId
    );

    return {
      kind: "TRANSACTION",
      tipo: parsed.tipo,
      monto: parsed.monto,
      moneda: parsed.moneda,
      descripcion: parsed.descripcion,
      es_fijo: ruleMatch?.es_fijo ?? parsed.es_fijo,
      es_necesario: ruleMatch?.es_necesario ?? parsed.es_necesario,
      metodo_pago: parsed.metodo_pago,
      category_id: ruleMatch?.category_id ?? null,
      cantidad_cuotas: parsed.cantidad_cuotas,
      usedAi: true,
    };
  } catch {
    return null;
  }
}
