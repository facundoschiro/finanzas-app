import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { fetchLiveTickerPrices } from "@/lib/investments/fundamentals-provider";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const ValuationPricesRequestSchema = z.object({
  tickers: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(20)
        .regex(/^[A-Za-z0-9.\-^]+$/)
    )
    .min(1)
    .max(60),
  forceRefresh: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { ok: false, error: "Sesión inválida" },
        { status: 401 }
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { ok: false, error: "No autenticado" },
        { status: 401 }
      );
    }

    const hasVerifiedFactor = (user.factors ?? []).some(
      (f) => f.status === "verified"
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
      return NextResponse.json(
        { ok: false, error: "Se requiere 2FA" },
        { status: 403 }
      );
    }
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload inválido" },
      { status: 400 }
    );
  }

  const parsed = ValuationPricesRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Lista de tickers inválida." },
      { status: 400 }
    );
  }

  const prices = await fetchLiveTickerPrices({
    tickers: parsed.data.tickers,
    forceRefresh: Boolean(parsed.data.forceRefresh),
  });

  return NextResponse.json({
    ok: true,
    prices,
    fetchedAt: new Date().toISOString(),
  });
}
