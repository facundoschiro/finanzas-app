import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";
import type { ParsedPdfStatementResult } from "@/lib/finance/pdf-statement-parser";

const AiStatementEntrySchema = z.object({
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  descripcion: z.string().min(1),
  monto: z.number().positive(),
  moneda: z.enum(["ARS", "USD"]).default("ARS"),
  tipo: z.enum(["INGRESO", "EGRESO"]).default("EGRESO"),
  entryKind: z
    .enum([
      "MOVEMENT",
      "TAX_FEE",
      "TAX_CREDIT",
      "SELF_TRANSFER",
      "CARD_PAYMENT",
      "YIELD",
      "TOLL",
    ])
    .default("MOVEMENT"),
  cuotaActual: z.number().int().positive().optional(),
  cantidadCuotas: z.number().int().positive().optional(),
});

const AiStatementResponseSchema = z.object({
  formatLabel: z.string().default("Resumen PDF interpretado con IA"),
  statementPeriod: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  closingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  declaredTotalArs: z.number().nullable().optional(),
  declaredTotalUsd: z.number().nullable().optional(),
  entries: z.array(AiStatementEntrySchema).default([]),
});

/**
 * Capa 3: Fallback opcional usando Gemini 2.5 Flash (Free Tier) cuando se sube un PDF
 * de un banco sin detector nativo y GEMINI_API_KEY está configurada en el entorno.
 */
export async function parsePdfWithGeminiFallback(
  rawPdfText: string,
  fallbackPeriod: string
): Promise<ParsedPdfStatementResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const trimmed = rawPdfText.trim().slice(0, 24000);
  if (trimmed.length < 40) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      generationConfig: {
        responseMimeType: "application/json",
      },
    });

    const prompt = `Sos un extractor contable de resúmenes bancarios y de tarjetas de crédito argentinos.
Convertí el texto del resumen en un JSON estricto con esta estructura:
{
  "formatLabel": "Nombre corto del banco/resumen detectado",
  "statementPeriod": "YYYY-MM o null",
  "closingDate": "YYYY-MM-DD o null",
  "dueDate": "YYYY-MM-DD o null",
  "declaredTotalArs": number | null,
  "declaredTotalUsd": number | null,
  "entries": [
    {
      "fecha": "YYYY-MM-DD (si falta el año usá ${fallbackPeriod.slice(0, 4)})",
      "descripcion": "Comercio o concepto limpio",
      "monto": number positivo,
      "moneda": "ARS" | "USD",
      "tipo": "INGRESO" | "EGRESO",
      "entryKind": "MOVEMENT" | "TAX_FEE" | "TAX_CREDIT" | "SELF_TRANSFER" | "CARD_PAYMENT" | "YIELD" | "TOLL",
      "cuotaActual": number opcional,
      "cantidadCuotas": number opcional
    }
  ]
}
Reglas:
- Pagos anteriores del resumen ("Su pago") van como CARD_PAYMENT.
- Impuestos, sellos, IVA, percepciones RG van como TAX_FEE (y devoluciones/créditos RG como TAX_CREDIT con tipo INGRESO).
- No incluyas líneas de Subtotal ni Total ni Saldo acumulado como movimientos.

Texto del resumen:
${trimmed}`;

    const result = await model.generateContent(prompt);
    const text = result.response.text();
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const validated = AiStatementResponseSchema.parse(JSON.parse(jsonMatch[0]));
    if (validated.entries.length === 0) return null;

    const isAccount = /cuenta|movimientos|caja de ahorro/i.test(
      validated.formatLabel
    );

    return {
      format: "AI_PDF",
      formatLabel: validated.formatLabel,
      accountHolder: null,
      statementPeriod: validated.statementPeriod ?? fallbackPeriod,
      closingDate: validated.closingDate ?? null,
      dueDate: validated.dueDate ?? null,
      nextClosingDate: null,
      nextDueDate: null,
      declaredTotalArs: validated.declaredTotalArs ?? null,
      declaredTotalUsd: validated.declaredTotalUsd ?? null,
      entries: validated.entries.map((e) => ({
        ...e,
        metodo_pago: isAccount ? "TRANSFERENCIA" : "CREDITO",
      })),
    };
  } catch {
    return null;
  }
}
