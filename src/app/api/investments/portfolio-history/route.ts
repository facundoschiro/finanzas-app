import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { resolvePortfolioHistory } from "@/lib/investments/portfolio-history";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getTodayIso } from "@/lib/utils";
import type { InvestmentAsset } from "@/types/investments";

const AssetSchema = z.object({
  id: z.string().min(1),
  user_id: z.string().default(""),
  ticker: z.string().min(1),
  ticker_usd: z.string().nullable().default(null),
  ticker_usa: z.string().nullable().default(null),
  fci_slug: z.string().nullable().default(null),
  nombre: z.string().default(""),
  asset_class: z.enum([
    "CEDEAR",
    "ETF",
    "ACCION_AR",
    "ACCION_US",
    "ON",
    "BONO",
    "FCI",
    "CRIPTO",
    "OTRO",
  ]),
  valuation_profile: z
    .enum(["OPERATIVA", "BANCO", "ETF", "RENTA_FIJA", "CRIPTO"])
    .default("OPERATIVA"),
  moneda_cotizacion: z.enum(["ARS", "USD"]).default("ARS"),
  ratio_cedear: z.number().nullable().default(null),
  quote_unit_divisor: z.number().positive().default(1),
  sector: z.string().nullable().default(null),
  en_watchlist: z.boolean().default(false),
  precio_manual_ars: z.number().nullable().default(null),
  precio_manual_usd: z.number().nullable().default(null),
  updated_at: z.string().optional(),
});

const HistoryRequestSchema = z.object({
  assets: z.array(AssetSchema).max(80).default([]),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  referenceDollar: z.enum(["CCL", "MEP"]).default("CCL"),
  forceRefresh: z.boolean().optional(),
});

async function authorizeRequest() {
  if (!isSupabaseConfigured()) {
    return { ok: true as const };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false as const, status: 401, error: "Sesión inválida" };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, status: 401, error: "No autenticado" };
  }

  const hasVerifiedFactor = (user.factors ?? []).some(
    (factor) => factor.status === "verified"
  );
  const { data: aalData } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (
    isMfaChallengeRequired({
      currentLevel: aalData?.currentLevel,
      nextLevel: aalData?.nextLevel,
      hasVerifiedFactor,
    })
  ) {
    return { ok: false as const, status: 403, error: "Se requiere 2FA" };
  }

  return { ok: true as const };
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRequest();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = HistoryRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Parámetros inválidos para histórico de portfolio." },
      { status: 400 }
    );
  }

  const payload = await resolvePortfolioHistory({
    assets: parsed.data.assets as InvestmentAsset[],
    startDate: parsed.data.startDate ?? getTodayIso(),
    referenceDollar: parsed.data.referenceDollar,
    forceRefresh: Boolean(parsed.data.forceRefresh),
  });

  return NextResponse.json({
    ok: true,
    ...payload,
  });
}
